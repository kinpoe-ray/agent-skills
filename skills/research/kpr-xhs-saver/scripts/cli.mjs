import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { home, loadConfig, setup } from './config.mjs';
import { doctor, options } from './doctor.mjs';
import { extract, fetchNote, noteId, parseNote } from './note.mjs';
import { findLocal, saveLocal } from './markdown.mjs';
import { findNotion, saveNotion } from './notion.mjs';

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

async function batch(config, urls, html) {
  const destinations = {
    local: { find: findLocal, save: saveLocal },
    notion: { find: findNotion, save: saveNotion }
  };
  const targets = config.target === 'both' ? Object.keys(destinations) : [config.target];
  const totals = Object.fromEntries(targets.map(target => [target, { saved: 0, completed: 0, existing: 0, failed: 0 }]));
  const seen = new Set();
  for (const [index, url] of urls.entries()) {
    if (seen.has(noteId(url))) continue;
    if (index) await delay(2000);
    const prefix = `[${index + 1}/${urls.length}]`;
    // Full links can resume from either destination even if the source went offline.
    let id = noteId(url);
    let pending;
    function readNote() {
      pending ??= html === undefined ? fetchNote(url) : Promise.resolve(parseNote(url, html));
      return pending;
    }
    if (!id) {
      try {
        id = (await readNote()).id;
      } catch (error) {
        for (const target of targets) totals[target].failed++;
        console.error(prefix, url.origin + url.pathname, '读取失败', error.message);
        process.exitCode = 1;
        continue;
      }
    }
    if (seen.has(id)) continue;
    seen.add(id);
    for (const target of targets) {
      try {
        const destination = destinations[target];
        const found = await destination.find(config, id);
        if (found && !found.preview) {
          totals[target].existing++;
          console.log(prefix, target, 'existing', found.location);
          continue;
        }
        const note = await readNote();
        if (note.preview && config.completePreview) throw new Error('仍只有网页预览，请提供完整分享链接或网页');
        if (note.preview) console.warn(prefix, id, target, '仅获得网页预览，取得完整内容后用 --complete-preview 补全');
        const result = await destination.save(config, note, found);
        totals[target][result.status]++;
        console.log(prefix, target, result.status, result.location);
      } catch (error) {
        totals[target].failed++;
        console.error(prefix, id, target, '失败', error.message);
        process.exitCode = 1;
      }
    }
  }
  console.log(`识别 ${seen.size} 个不同笔记 ID`);
  for (const [name, counts] of Object.entries(totals)) {
    const completed = config.completePreview ? `，补全 ${counts.completed}` : '';
    console.log(`${name} 新增 ${counts.saved}${completed}，已有 ${counts.existing}，失败 ${counts.failed}`);
  }
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === 'setup') {
    const { values } = parseArgs({ args, options });
    if (!values.target) throw new Error('请用 --target local|notion|both 选择默认保存位置');
    const config = loadConfig(values);
    setup(config);
    await doctor(config, true);
    return;
  }
  if (command !== 'save') {
    console.log(`node scripts/cli.mjs setup --target local|notion|both [--dir <目录>] [--database <数据库链接或ID>]
node scripts/cli.mjs save [--file <文案文件> | <分享文案>] [--dry-run] [--complete-preview] [--html <网页文件>] [--target local|notion|both] [--dir <目录>]
node scripts/doctor.mjs [--offline]
本地参数  --notes <相对目录> --attachments <相对目录> --filename "{date} {title}" --category <分类>`);
    if (command && command !== '--help') process.exitCode = 1;
    return;
  }
  const { values, positionals } = parseArgs({
    args, allowPositionals: true, options: {
      ...options, file: { type: 'string' }, html: { type: 'string' },
      'dry-run': { type: 'boolean' }, 'complete-preview': { type: 'boolean' }
    }
  });
  if (values.file && positionals.length) throw new Error('请选择文案文件或链接参数其中一种输入');
  if (!values.file && !positionals.length && process.stdin.isTTY) throw new Error('请传入链接、标准输入或 --file');
  const text = positionals.length ? positionals.join('\n') : fs.readFileSync(values.file || 0, 'utf8');
  const { count, urls } = extract(text);
  console.log(`识别 ${count} 条链接，初步去重后 ${urls.length} 条`);
  if (values['dry-run']) {
    for (const url of urls) console.log(url.origin + url.pathname, noteId(url) ? '' : '（短链，保存时展开）');
    return;
  }
  const config = loadConfig(values);
  config.completePreview = values['complete-preview'];
  if (values.html && (urls.length !== 1 || !noteId(urls[0]))) throw new Error('网页导入需要一条完整笔记链接');
  const html = values.html ? fs.readFileSync(values.html, 'utf8') : undefined;
  const release = lock();
  try {
    await batch(config, urls, html);
  } finally {
    release();
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
