import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { home, loadConfig, localLayout, setup } from './config.mjs';
import { doctor, options, runDoctor } from './doctor.mjs';
import { accessBlocked, extract, fetchNote, noteId, parseNote } from './note.mjs';
import { findLocal, saveLocal } from './markdown.mjs';
import { findNotion, saveNotion } from './notion.mjs';
import { authorConflict, inventory, parseJSON, profileId, readManifest, selectNotes } from './manifest.mjs';
import { failureText, readLinks } from './links.mjs';
import { profileReader, readProfile, terminalAccount } from './xhs-cli.mjs';
import { prepareProfileRuntime, PROFILE_PROVIDER } from './profile-runtime.mjs';

const sessionWarning = '即使只读，使用登录会话自动访问也可能导致账号受限或封号。建议只用本人不常用的账号（小号或非主力号），避免使用主账号，风险仍然存在。--user 指目标作者，无法选择登录账号。请先在本机确认所用会话。';
const providerMigration = 'xhs-cli 已停止支持。请将 --provider xhs-cli 替换为 --max-pages 1，仅保留首页范围。增加页数需重新确认。';
const offlineOptions = '可用 --file 离线导入清单，或用 --links 匿名核对分享链接。';

function lock() {
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  const file = path.join(home, 'save.lock');
  try {
    fs.writeFileSync(file, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error(`已有任务正在保存。若上次进程意外退出，请核对 PID 后清理 ${file}`);
  }
  return () => fs.unlinkSync(file);
}

function importFile(file, user) {
  return readManifest(parseJSON(fs.readFileSync(file === '-' ? 0 : file, 'utf8')), user);
}

async function profile(args) {
  const { values, tokens } = parseArgs({ args, tokens: true, options: {
    ...options, user: { type: 'string' }, file: { type: 'string' }, links: { type: 'string' }, out: { type: 'string' },
    provider: { type: 'string' }, 'max-pages': { type: 'string' }, 'allow-session': { type: 'boolean' },
    'prepare-profile': { type: 'boolean' }
  } });
  const names = tokens.filter(t => t.kind === 'option').map(t => t.name);
  if (new Set(names).size !== names.length) throw new Error('盘点参数不能重复，请确认唯一的来源、作者和范围');
  if (values.provider === 'xhs-cli') throw new Error(providerMigration);
  if (values.provider !== undefined && values.provider !== PROFILE_PROVIDER) {
    throw new Error(`主页盘点仅支持默认工具 ${PROFILE_PROVIDER}`);
  }
  const hasInput = values.file !== undefined || values.links !== undefined;
  if (values['prepare-profile']) {
    if (names.length !== 1) {
      throw new Error('--prepare-profile 只准备主页盘点环境，请单独运行，不要与清单、作者或会话参数混用');
    }
    const runtime = prepareProfileRuntime();
    console.log(`主页盘点环境已准备：${runtime.source} · Python ${runtime.pythonVersion}。未登录或访问主页。`);
    return;
  }
  if (hasInput && (values.provider !== undefined || values['allow-session'] || values['max-pages'] !== undefined)) {
    throw new Error('文件和分享链接不能与主页会话参数混用');
  }
  if ((values.target && values.target !== 'local') || values.database) throw new Error('盘点只支持本地核对');
  if (values.out && fs.existsSync(values.out)) throw new Error('输出文件已存在，请另选新文件');
  const user = values.user === undefined ? undefined : profileId(values.user);
  const profileRequested = !hasInput && user !== undefined;
  let lookup;
  if (values.target || values.dir) {
    const config = { ...loadConfig({ ...values, target: 'local' }), completePreview: true };
    localLayout(config); // Fail before requesting any links if the comparison target is invalid.
    lookup = key => findLocal(config, key);
  }
  let result;
  if (values.file && values.links === undefined) {
    result = importFile(values.file, user);
  } else if (values.links && values.file === undefined) {
    const read = await readLinks(fs.readFileSync(values.links === '-' ? 0 : values.links, 'utf8'), user);
    // Failed and unread links are reported on their own; counting them as duplicates would hide them.
    result = { ...readManifest({ notes: read.notes }, user), found: read.count, failures: read.failures, unread: read.unread,
      repeats: read.count - read.notes.length - read.failures.length - read.unread, reason: 'link_selection' };
  } else if (!hasInput && user) {
    console.error(sessionWarning);
    if (!values['allow-session']) {
      throw new Error(`未发起请求。主页盘点需单独授权 --allow-session。${offlineOptions}`);
    }
    const limit = Number(values['max-pages'] ?? 10);
    result = await readProfile(user, limit, profileReader(user));
  } else {
    throw new Error(`请选择 --file、--links 或 --user 配合 --allow-session。${offlineOptions}`);
  }
  const report = inventory(result, lookup);
  const json = JSON.stringify(report, null, 2) + '\n';
  if (values.out) {
    fs.writeFileSync(values.out, json, { flag: 'wx', mode: 0o600 });
    console.log(`清单 ${report.count} 条，重复 ${report.duplicates} 条（${report.stop_reason}）：${values.out}`);
    if (result.found) console.log(`识别 ${result.found} 条分享链接，去重后 ${result.found - result.repeats} 条，其中 ${result.failures.length} 条失败${result.unread ? `，${result.unread} 条未读` : ''}`);
    const counts = report.archive_counts;
    if (counts) console.log(`本地新增 ${counts.new}，已有 ${counts.existing}，仅预览 ${counts.preview}，作者冲突 ${counts.conflict}`);
  } else process.stdout.write(json);
  for (const failure of result.failures ?? []) {
    console.error(`第 ${failure.index} 条 ${failure.url} 未纳入清单：${failureText[failure.reason] ?? failure.reason}`);
  }
  if (result.unread) console.error(`其余 ${result.unread} 条链接未继续读取`);
  if (result.failures?.some(f => ['login_required', 'verification_required', 'access_limited'].includes(f.reason))) {
    console.error('本批已停止。red-cli 不会自动登录或使用已有账号。可用 --file 离线导入清单。');
  }
  if (profileRequested && !report.complete) {
    if (report.stop_reason === 'environment_error') console.error('请先运行 node red-cli doctor --profile --offline 检查组件。');
    if (report.stop_reason === 'session_required') console.error('本机会话缺失、已变更或过期。需要时请本人在本机终端运行 node red-cli login。');
    if (['verification_required', 'access_limited'].includes(report.stop_reason)) console.error('遇到验证或访问限制，已停止。请勿重试或换号。');
    console.error(`主页盘点中止或未到末页（${report.stop_reason}）。已保留本次结果，不能据此判断历史发布总量。${offlineOptions}`);
    process.exitCode = 1;
  } else if (result.failures?.length || result.unread || !report.count) process.exitCode = 1;
}

async function batch(config, urls, html, manifest) {
  const destinations = {
    local: { find: findLocal, save: saveLocal },
    notion: { find: findNotion, save: saveNotion }
  };
  const targets = config.target === 'both' ? Object.keys(destinations) : [config.target];
  const totals = Object.fromEntries(targets.map(target => [target, { saved: 0, completed: 0, existing: 0, failed: 0, unprocessed: 0 }]));
  const seen = new Set();
  const entries = manifest
    ? [...manifest.entries()].map(([id, { link }]) => ({ id, url: link }))
    : urls.map(url => ({ id: noteId(url), url }));
  let requested = false;
  async function requestNote(url, id) {
    if (html !== undefined) return parseNote(manifest ? `https://www.xiaohongshu.com/explore/${id}` : url, html);
    if (requested) await delay(2000);
    requested = true;
    return fetchNote(url);
  }
  function stopBatch(error, index, currentTarget) {
    if (!accessBlocked(error)) return false;
    const remaining = entries.length - index - 1;
    for (const target of targets) totals[target].unprocessed += remaining;
    // A short-link failure before the target loop has already been counted for both.
    if (currentTarget === 'local' && totals.notion) totals.notion.unprocessed++;
    console.error(`本批已停止，后续 ${remaining} 条未处理。不会自动登录或切换账号。`);
    return true;
  }
  items: for (const [index, entry] of entries.entries()) {
    const { url } = entry;
    if (seen.has(entry.id)) continue;
    const prefix = `[${index + 1}/${entries.length}]`;
    // Full links and manifest rows can resume from either destination even if the source went offline.
    let { id } = entry;
    let pending;
    function readNote() {
      pending ??= requestNote(url, id);
      return pending;
    }
    if (!id) {
      try {
        id = (await readNote()).id;
      } catch (error) {
        for (const target of targets) totals[target].failed++;
        console.error(prefix, url.origin + url.pathname, '读取失败', error.message);
        process.exitCode = 1;
        if (stopBatch(error, index)) break;
        continue;
      }
    }
    if (seen.has(id)) continue;
    seen.add(id);
    for (const target of targets) {
      try {
        const destination = destinations[target];
        const found = await destination.find(config, id);
        if (manifest && target === 'local' && authorConflict(found, manifest.get(id)?.expected)) {
          // Local comes first for dual saves: stop before contacting Notion for this item.
          for (const name of targets) totals[name].failed++;
          console.error(prefix, id, '本地原预览或笔记的作者 ID 无法确认或与清单不符，已暂停该条保存');
          process.exitCode = 1;
          break;
        }
        if (found && !found.preview) {
          totals[target].existing++;
          console.log(prefix, target, 'existing', found.location);
          continue;
        }
        const note = await readNote();
        if (manifest) {
          if (!note.verifiedId || note.id !== id) throw new Error('网页未确认清单中的笔记 ID');
          if (!note.authorId || note.authorId !== manifest.get(id)?.expected) throw new Error('网页作者 ID 缺失或与清单不符');
        }
        if (note.preview && config.completePreview) throw new Error('仍只有网页预览，请提供完整分享链接或网页');
        if (note.preview) console.warn(prefix, id, target, '仅获得网页预览，取得完整内容后用 --complete-preview 补全');
        const result = await destination.save(config, note, found);
        totals[target][result.status]++;
        console.log(prefix, target, result.status, result.location);
      } catch (error) {
        totals[target].failed++;
        console.error(prefix, id, target, '失败', error.message);
        process.exitCode = 1;
        if (stopBatch(error, index, target)) break items;
      }
    }
  }
  console.log(`识别 ${seen.size} 个不同笔记 ID`);
  for (const [name, counts] of Object.entries(totals)) {
    const completed = config.completePreview ? `，补全 ${counts.completed}` : '';
    const skipped = counts.unprocessed ? `，未处理 ${counts.unprocessed}` : '';
    console.log(`${name} 新增 ${counts.saved}${completed}，已有 ${counts.existing}，失败 ${counts.failed}${skipped}`);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'app' || command === 'skill') {
    const { runCreator } = await import('./creator.mjs');
    return runCreator(command, args);
  }
  if (command === 'official') {
    const { runOfficial } = await import('./official.mjs');
    return runOfficial(args);
  }
  if (command === 'setup') {
    const { values } = parseArgs({ args, options });
    if (!values.target) throw new Error('请用 --target local|notion|both 选择默认保存位置');
    const config = loadConfig(values);
    setup(config);
    await doctor(config, true);
    return;
  }
  if (command === 'login' || command === 'account') {
    if (command === 'account' && (args.length !== 1 || args[0] !== '--allow-session')) {
      throw new Error('核对本机账号会访问账号资料，需单独运行 node red-cli account --allow-session');
    }
    const legacy = command === 'login' && args.length === 1 && args[0] === '--use-saved';
    if (command === 'login' && args.length && !legacy) throw new Error('扫码登录请单独运行 node red-cli login');
    console.error(sessionWarning);
    if (command === 'login') console.error('验证成功后将以本地文件保存会话，替换之前由 red-cli 保存的会话。');
    if (legacy) console.error('仅导入旧工具保存的会话并联网核对，不读取浏览器。');
    return terminalAccount(legacy ? '--use-saved' : `--${command}`);
  }
  if (command === 'profile') return profile(args);
  if (command === 'doctor') return runDoctor(args);
  if (command !== 'save') {
    console.log(`red-cli · KPR 小红书盘点与归档（无需安装：在技能目录执行 node red-cli <命令>）
red-cli app --help    创作者 Beta：构建、查询、上传、预览和送审
red-cli skill --help  创作者 Beta：标签和交互发布（正式环境）
red-cli official list [--json]  只列本机官方组件
red-cli official check [--offline | --creator] [--baseline <上次检查.json>] [--json]  检查更新，--creator 另读 Ego 已登录的后台
red-cli setup --target local|notion|both [--dir <目录>] [--database <数据库链接或ID>]
red-cli profile --file <JSON或-> [--user <作者ID或主页>] [--out <新文件>] [--target local] [--dir <目录>]
red-cli profile --links <分享文案文件或-> [--user <作者ID或主页>] [--out <新文件>] [--target local] [--dir <目录>]
red-cli profile --user <作者ID或主页> --allow-session [--max-pages 1..100] [--out <新清单.json>] [--target local]
  默认最多 10 页。只盘点，不授权保存。
red-cli doctor --profile --offline  检查可选组件，不读取账号
red-cli profile --prepare-profile  仅下载并准备独立组件，不登录
red-cli login  本机终端扫码登录，保存本地会话
red-cli login --use-saved  明确导入旧工具会话并联网核对
red-cli account --allow-session  本机终端联网核对账号
  ${sessionWarning}
red-cli save [--file <文案文件> | <分享文案>] [--dry-run] [--complete-preview] [--html <网页文件>] [--target local|notion|both] [--dir <目录>]
red-cli save --manifest <JSON或-> [--user <作者ID或主页>] (--id <笔记ID> ... | --all) [--links <原始分享文案文件>] [同上保存参数]
red-cli doctor [--offline] [--target local|notion|both] [--dir <目录>]
本地参数  --notes <相对目录> --attachments <相对目录> --filename "{date} {title}" --category <分类>`);
    if (command && command !== '--help') process.exitCode = 1;
    return;
  }
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: {
      ...options, file: { type: 'string' }, html: { type: 'string' },
      manifest: { type: 'string' }, links: { type: 'string' }, id: { type: 'string', multiple: true }, all: { type: 'boolean' }, user: { type: 'string' },
      'dry-run': { type: 'boolean' }, 'complete-preview': { type: 'boolean' }
    }
  });
  let urls, manifest;
  if (values.manifest !== undefined) {
    if (values.file !== undefined || positionals.length) throw new Error('清单不能与文案混用');
    if ((values.all && values.id) || (!values['dry-run'] && !values.all && !values.id)) {
      throw new Error('请明确选择 --id（可重复）或 --all');
    }
    const data = importFile(values.manifest, values.user === undefined ? undefined : profileId(values.user));
    manifest = selectNotes(data, values.id, values['dry-run']);
    // An exported manifest must never persist query tokens. Reattach only selected
    // full links with a matching ID from the original private input, in memory.
    if (values.links !== undefined) {
      if (values.html !== undefined || (values.manifest === '-' && values.links === '-')) {
        throw new Error('补充分享链接不能和网页导入混用，也不能重复读取标准输入');
      }
      const source = fs.readFileSync(values.links === '-' ? 0 : values.links, 'utf8');
      for (const url of extract(source).urls) {
        const record = manifest.get(noteId(url));
        if (record && url.searchParams.has('xsec_token')) record.link = url;
      }
    }
    urls = [...manifest.values()].map(note => note.link);
    console.log(`清单去重后 ${data.records.size} 条，选中 ${urls.length} 条`);
  } else {
    if (values.id || values.all || values.user !== undefined || values.links !== undefined) throw new Error('--id、--all、--links 和 --user 需要 --manifest');
    if (values.file && positionals.length) throw new Error('请选择文案文件或链接参数其中一种输入');
    if (!values.file && !positionals.length && process.stdin.isTTY) throw new Error('请传入链接、标准输入或 --file');
    const text = positionals.length ? positionals.join('\n') : fs.readFileSync(values.file || 0, 'utf8');
    const links = extract(text);
    urls = links.urls;
    console.log(`识别 ${links.count} 条链接，初步去重后 ${urls.length} 条`);
  }
  if (values['dry-run']) {
    if (manifest) {
      for (const [id, { link }] of manifest.entries()) {
        console.log(link.origin + link.pathname, noteId(link) ? '' : `（清单短链，预期笔记 ${id}）`);
      }
    } else {
      for (const url of urls) console.log(url.origin + url.pathname, noteId(url) ? '' : '（短链，离线无法判断是否为笔记；保存时展开）');
    }
    return;
  }
  const config = loadConfig(values);
  config.completePreview = values['complete-preview'];
  if (values.html !== undefined && (urls.length !== 1 || (!manifest && !noteId(urls[0])))) throw new Error('网页导入需要一条完整笔记链接');
  const html = values.html === undefined ? undefined : fs.readFileSync(values.html, 'utf8');
  const release = lock();
  try {
    await batch(config, urls, html, manifest);
  } finally {
    release();
  }
}

try {
  await main();
} catch (error) {
  // parseArgs errors can echo an entire pasted URL or unexpected argument.
  console.error(error.code?.startsWith('ERR_PARSE_ARGS_') ? '命令参数无效，请用 --help 查看用法' : error.message);
  process.exitCode = 1;
}
