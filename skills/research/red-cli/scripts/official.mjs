import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readCreator } from './official-creator.mjs';

const packages = ['redskillhub-upload', '@skillbuilder/minitool-cli'];
const creatorSkills = ['minitool-zip-builder', 'redapp-cli', 'redskillhub-upload'];
const gitSkills = ['minitool-cli', 'minitool-h5-builder', 'minitool-official-publish-bar'];
const treeURL = 'https://api.github.com/repos/red-minitool/minitool-public-skill/git/trees/main?recursive=1';
const stable = /^\d{1,10}\.\d{1,10}\.\d{1,10}$/;
const versionText = /^[0-9][a-zA-Z0-9.+-]{0,63}$/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = files => hash(JSON.stringify(Object.keys(files).sort().map(key => [key, files[key]])));
const labels = {
  'local-modified': '本地已变动',
  'up-to-date': '一致', 'update-available': '有新版', changed: '内容不同，需核对',
  'not-installed': '未发现安装', unknown: '未确认', 'check-failed': '检查失败', 'source-conflict': '来源冲突'
};
const usage = `red-cli official list [--json]  仅列出本机组件
red-cli official check [--offline | --creator] [--baseline <上次检查.json>] [--json]
  默认检查 npm 正式版和 GitHub main。--creator 另用 Ego 已登录的创作后台，只读比对三个 Skill。
  --offline 不联网。不会安装、升级、登录或提交作品。`;

function readPublic(url) {
  const data = execFileSync('curl', ['-q', '--proto', '=https', '--silent', '--fail', '--no-location',
    '--max-time', '15', '--max-filesize', '4194304', '--write-out', '%{http_code}', '--', url],
  { timeout: 18000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4194307 });
  if (data.subarray(-3).toString() !== '200') throw Error();
  return JSON.parse(data.subarray(0, -3));
}

function gitCatalog(read) {
  const { tree, truncated } = read(treeURL);
  if (truncated !== false || !Array.isArray(tree)) throw Error();
  const catalog = new Map();
  for (const item of tree) {
    if (!item.path.startsWith('src/') || item.type === 'tree') continue;
    const [, name, ...parts] = item.path.split('/');
    if (!parts.length || !gitSkills.includes(name)) continue;
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(name) || !['100644','100755'].includes(item.mode) ||
        item.type !== 'blob' || !/^[a-f0-9]{40}$/.test(item.sha)) throw Error();
    if (!catalog.has(name)) catalog.set(name, { files: Object.create(null) });
    catalog.get(name).files[parts.join('/')] = item.sha;
  }
  for (const [name, entry] of catalog) if (!entry.files['SKILL.md']) catalog.delete(name);
  if (!catalog.size) throw Error();
  return catalog;
}

function compareVersions(local, remote) {
  if (!local || !remote || !stable.test(local) || !stable.test(remote)) return 'changed';
  const left = local.split('.').map(Number), right = remote.split('.').map(Number);
  const index = left.findIndex((n, i) => n !== right[i]);
  return index >= 0 && left[index] < right[index] ? 'update-available' : 'changed';
}

function npmRow(name, modules, read) {
  const row = { source: 'npm', name, localVersion: null, remoteVersion: null };
  const file = path.join(modules, name, 'package.json');
  try {
    if (fs.existsSync(file)) {
      const pkg = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (pkg.name !== name || typeof pkg.version !== 'string' || !versionText.test(pkg.version)) throw Error();
      row.localVersion = pkg.version;
    }
  } catch { return { ...row, status: 'check-failed', reason: '本地 npm 包身份或版本无效' }; }
  if (read) try {
    const pkg = read('https://registry.npmjs.org/' + name.replace('/', '%2f'));
    const tags = pkg['dist-tags'];
    if (pkg.name !== name || typeof tags?.latest !== 'string' || !stable.test(tags.latest)) throw Error();
    row.remoteVersion = tags.latest;
    if (typeof tags.beta === 'string' && versionText.test(tags.beta)) row.beta = tags.beta;
  } catch { return { ...row, status: 'check-failed', reason: '无法核实 npm 正式版，请检查 curl 和网络' }; }
  const status = !row.localVersion ? 'not-installed' : !read ? 'unknown' :
    row.localVersion === row.remoteVersion ? 'up-to-date' : compareVersions(row.localVersion, row.remoteVersion);
  return { ...row, status };
}

function localSkill(dir, name, git) {
  if (!fs.existsSync(dir)) return null;
  const files = Object.create(null);
  let size = 0, count = 0, guide;
  function scan(relative) {
    for (const f of fs.readdirSync(path.join(dir, relative), { withFileTypes: true })) {
      if (f.name === '__MACOSX' || f.name === '.DS_Store' || f.name.startsWith('._')) continue;
      const key = relative + f.name;
      if (++count > 2000 || key.length > 512) throw Error();
      if (f.isDirectory()) { scan(key + '/'); continue; }
      const file = path.join(dir, key);
      if (!f.isFile() || (size += fs.statSync(file).size) > 16 * 1024 * 1024) throw Error();
      const data = fs.readFileSync(file);
      if (key === 'SKILL.md') guide = data.toString('utf8').replace(/^\uFEFF/, '').replaceAll('\r\n','\n');
      files[key] = git ? createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex') : hash(data);
    }
  }
  scan('');
  const header = guide?.match(/^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)?.[1];
  const names = [...(header?.matchAll(/^name:[ \t]*['"]?([\w-]+)['"]?[ \t]*$/gm) ?? [])];
  if (names.length !== 1 || names[0][1] !== name) throw Error();
  const version = header.match(/^[ \t]*version:[ \t]*['"]?([0-9][\w.+-]{0,63})['"]?[ \t]*$/m)?.[1] ?? null;
  const environment = guide.match(/^# +redskillhub-upload *[（(](Prod|Beta)[）)] *$/m)?.[1]?.toLowerCase();
  return { files, version, environment };
}

function skillRow(home, host, name, source, remote) {
  const git = source === 'github/main';
  const row = { name, host, source, localVersion: null, remoteVersion: remote?.version ?? null };
  let local;
  try { local = localSkill(path.join(home, host, 'skills', name), name, git); }
  catch { return { ...row, status: 'check-failed', reason: '本地身份、文件类型或大小异常' }; }
  row.installed = Boolean(local);
  if (local) {
    row.localVersion = local.version;
    row.localDigest = digest(local.files);
  }
  if (remote?.error) return { ...row, status: 'check-failed', reason: remote.error };
  if (remote) row.remoteDigest = digest(remote.files);
  if (name === 'redskillhub-upload') {
    if (local?.environment === 'beta' || remote?.environment === 'beta') {
      return { ...row, status: 'source-conflict', reason: '检测到 Beta 指南，不能当作生产版' };
    }
    if (remote && remote.environment !== 'prod') return { ...row, status: 'unknown', reason: '无法确认后台指南为 Prod' };
  }
  if (!local) return { ...row, status: 'not-installed' };
  if (!remote) return { ...row, status: 'unknown', reason: git ? '未访问 GitHub' : '未核对创作后台' };
  if (row.localDigest === row.remoteDigest) return { ...row, status: 'up-to-date' };
  const different = [...new Set([...Object.keys(local.files), ...Object.keys(remote.files)])]
    .filter(key => local.files[key] !== remote.files[key]);
  row.differences = { files: different.length, guide: different.includes('SKILL.md'),
    scripts: different.some(k => k.startsWith('scripts/')), references: different.some(k => k.startsWith('references/')) };
  return { ...row, status: compareVersions(row.localVersion, row.remoteVersion) };
}

export function officialModules(home = os.homedir(), prefix) {
  const npmRoot = prefix || process.env.RED_CHECK_PREFIX || path.join(process.env.LOCALAPPDATA || home, 'xhs-official-skills', 'npm-prefix');
  return process.platform !== 'win32' && fs.existsSync(path.join(npmRoot, 'lib/node_modules'))
    ? path.join(npmRoot, 'lib/node_modules') : path.join(npmRoot, 'node_modules');
}

export function creatorVersion() {
  return npmRow(packages[0], officialModules(), readPublic);
}

export function inspectOfficial({ home = os.homedir(), prefix, read = readPublic, creator, baseline = [] } = {}) {
  const rows = [], conflicts = [];
  const modules = officialModules(home, prefix);
  for (const name of packages) rows.push(npmRow(name, modules, read));
  let git;
  if (read) try { git = gitCatalog(read); } catch { git = new Map(); }
  for (const name of [...gitSkills, ...creatorSkills]) {
    const isCreator = creatorSkills.includes(name);
    const remote = isCreator ? creator?.get(name) : git && (git.get(name) ?? { error: 'GitHub 目录缺失或不完整，请检查 curl 和网络' });
    const copies = ['.claude', '.agents'].map(host => skillRow(home, host, name, isCreator ? 'creator' : 'github/main', remote));
    for (const copy of copies) {
      const prior = baseline.find(x => x?.name === name && x.host === copy.host && x.source === copy.source &&
        x.status === 'up-to-date' && x.localDigest && x.localDigest === x.remoteDigest && /^[a-f0-9]{64}$/.test(x.localDigest));
      if (!prior || !copy.localDigest) continue;
      copy.localChanged = prior.localDigest !== copy.localDigest;
      if (copy.remoteDigest) copy.upstreamChanged = prior.remoteDigest !== copy.remoteDigest;
      if (copy.localChanged && ['changed', 'update-available', 'unknown'].includes(copy.status)) copy.status = 'local-modified';
    }
    rows.push(...copies);
    if (copies.every(x => x.localDigest) && copies[0].localDigest !== copies[1].localDigest) {
      conflicts.push({ name, reason: '两个宿主安装的内容不同，请先核对本地修改' });
    }
    if (!isCreator || name === 'minitool-zip-builder') continue;
    const relative = name === 'redapp-cli' ? 'skills/redapp-cli' : 'skill';
    try {
      const bundled = localSkill(path.join(modules, packages[0], relative), name, false);
      if (bundled && copies.some(x => x.localDigest && x.localDigest !== digest(bundled.files))) {
        conflicts.push({ name, reason: bundled.environment === 'beta' ? '本机 npm 随包为 Beta 指南，不可覆盖创服版' : '本机 npm 随包与宿主文件不同，不可直接覆盖' });
      }
    } catch { conflicts.push({ name, reason: '本机 npm 随包无法核验，不能作为替代来源' }); }
  }
  return { checkedAt: new Date().toISOString(), mode: creator ? 'creator' : read ? 'public' : 'offline', rows, conflicts };
}

export function runOfficial(args) {
  if (!args.length || args.includes('--help')) { console.log(usage); return; }
  const [action, ...flags] = args;
  if (!['list','check'].includes(action)) throw Error(usage);
  const { values, tokens } = parseArgs({ args: flags, tokens: true, options: {
    json: { type: 'boolean' }, offline: { type: 'boolean' }, creator: { type: 'boolean' }, baseline: { type: 'string' }
  } });
  const keys = tokens.filter(t => t.kind === 'option').map(t => t.name);
  if (new Set(keys).size !== keys.length) throw Error(usage);
  let baseline;
  if (values.baseline !== undefined) {
    try {
      const stat = fs.statSync(values.baseline);
      if (!stat.isFile() || stat.size > 1024 * 1024) throw Error();
      baseline = JSON.parse(fs.readFileSync(values.baseline, 'utf8').replace(/^\uFEFF/, '')).rows;
      if (!Array.isArray(baseline) || !baseline.length || baseline.length > 256) throw Error();
    } catch { throw Error('基线无效，请指定上次 --json 输出的文件'); }
  }
  const offline = action === 'list' || values.offline;
  if (offline && values.creator) throw Error('离线清单与 --creator 不能同时使用');
  const report = inspectOfficial({ baseline, read: offline ? null : readPublic, creator: values.creator ? readCreator() : null });
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log('只读检查 · npm 仅比指定目录版本，Skill 比文件。未安装或更新组件。');
    if (!values.creator) console.log('未访问创作后台。核对三个创服 Skill 请单独使用 official check --creator。');
    const lines = new Map();
    for (const { host, ...r } of report.rows) {
      const key = JSON.stringify(r);
      if (!lines.has(key)) lines.set(key, { ...r, hosts: [] });
      if (host) lines.get(key).hosts.push(host);
    }
    for (const r of lines.values()) {
      const versions = [r.localVersion && `本地 ${r.localVersion}`, r.remoteVersion && `${r.source === 'npm' ? '正式版' : '远端'} ${r.remoteVersion}`];
      const delta = r.differences && `${r.differences.files} 个文件不同`;
      console.log([r.source, r.name, r.hosts.join('+'), labels[r.status], ...versions, delta, r.upstreamChanged && '上游与基线不同', r.reason].filter(Boolean).join(' · '));
    }
    for (const c of report.conflicts) console.log(`注意 · ${c.name} · ${c.reason}`);
  }
  if (report.rows.some(r => r.status === 'check-failed')) process.exitCode = 2;
}
