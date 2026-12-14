import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import { parseArgs } from 'node:util';

const templates = fileURLToPath(new URL('../assets/template/', import.meta.url));
const dirs = ['.', 'docs', 'docs/agents', 'docs/tools', 'docs/guides', 'docs/workflows', 'docs/standards', '_inbox'];
// An adopted workspace needs the forward route, not every optional backlink in our starter.
const documents = {
  'docs/README.md': ['agents/workspace.md', 'standards/routing.md'],
  'docs/standards/routing.md': [],
  'docs/agents/workspace.md': ['../standards/routing.md'],
  'AGENTS.md': ['docs/agents/workspace.md'],
};
const hash = data => createHash('sha256').update(data).digest('hex');
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const fail = message => { throw new Error(message); };
const maxBytes = 1024 * 1024;

function inside(dir, file) {
  const rel = path.relative(dir, file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function localPath(input) {
  const file = process.platform === 'win32' ? input?.replaceAll('/', '\\') : input;
  if (!file || !path.isAbsolute(file) || /^[/\\]{2}/.test(file) || file !== path.resolve(file)) {
    fail('Choose a canonical absolute local path.');
  }
  const parts = file.slice(path.parse(file).root.length).split(path.sep);
  if (parts.some(part => /[<>:"|?*\\\p{Cc}\p{Cf}\p{Cs}]|[. ]$/u.test(part) ||
      /^(con|prn|aux|nul|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³]) *(\.|$)/i.test(part) ||
      /^\.(git|claude|codex|agents|cursor|config)$/i.test(part))) fail('Unsafe or reserved path.');
  return file;
}

// Resolve aliases and short Windows names even when the last few directories do not exist yet.
function physical(file) {
  let parent = file;
  while (!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
  return path.join(fs.realpathSync.native(parent), path.relative(parent, file));
}

const protectedDirs = ['.claude', '.codex', '.agents'].map(name => path.join(os.homedir(), name))
  .concat(process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME, process.env.AGENTS_HOME)
  .filter(dir => dir && path.isAbsolute(dir) && !/^[/\\]{2}/.test(dir))
  .flatMap(dir => [path.resolve(dir), physical(dir)]);

function protectedPath(file, actual) {
  return protectedDirs.some(dir => inside(dir, file) || inside(dir, actual));
}

function workspace(input) {
  const root = localPath(input?.replace(process.platform === 'win32' ? /[/\\]$/ : /\/$/, ''));
  if (root === path.parse(root).root || fs.realpathSync(path.dirname(root)) !== path.dirname(root) || stat(root)?.isSymbolicLink()) {
    fail('Choose a workspace directory without links, not a filesystem root.');
  }
  const actual = physical(root);
  if (!path.relative(fs.realpathSync.native(os.homedir()), actual) || protectedPath(root, actual)) {
    fail('Choose a workspace, not the account home or an agent configuration directory.');
  }
  return root;
}

function identity(file) {
  const info = typeof file === 'number' ? fs.fstatSync(file, { bigint: true })
    : fs.lstatSync(file, { bigint: true, throwIfNoEntry: false });
  return info && `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

function skillsRepo(dir) {
  if (!stat(dir)?.isDirectory() || !stat(path.join(dir, 'config'))?.isDirectory()) return 'none';
  const file = path.join(dir, 'config', 'skills-manifest.json');
  const info = stat(file);
  if (!info) return 'none';
  if (!info.isFile() || info.size > maxBytes || !stat(path.join(dir, 'README.md'))?.isFile() ||
      !stat(path.join(dir, 'scripts'))?.isDirectory() || !stat(path.join(dir, 'scripts', 'skill-governance.mjs'))?.isFile()) return 'partial';
  try {
    const manifest = JSON.parse(fs.readFileSync(file, 'utf8').trimStart());
    return manifest?.schemaVersion === 1 && Array.isArray(manifest.skills) ? 'candidate' : 'partial';
  } catch { return 'partial'; }
}

function discover(root, selected) {
  const candidates = [], partial = [];
  const actual = physical(root);
  if (stat(root)) {
    if (skillsRepo(root) !== 'none') fail('This looks like a skills repository. Choose the parent workspace instead.');
    for (const child of fs.readdirSync(root, { withFileTypes: true })) {
      const name = child.name;
      if (!child.isDirectory() || name.startsWith('.') || ['docs','node_modules','_inbox','vendor'].includes(name.toLowerCase())) continue;
      if (protectedPath(path.join(root, name), path.join(actual, name))) continue;
      const state = skillsRepo(path.join(root, name));
      if (state === 'candidate') candidates.push(name);
      if (state === 'partial') partial.push(name);
    }
  }
  if (selected !== undefined && !candidates.includes(selected)) fail('Select an exact, recognized local skills directory name from the preview.');
  return { candidates: candidates.sort(), partial: partial.sort(), defaultOccupied: !!stat(path.join(root, 'skills')), selected };
}

function repositoryIdentity(root, name) {
  const repo = path.join(root, name);
  checkDirectory(repo);
  const markers = ['config/skills-manifest.json', 'README.md', 'scripts/skill-governance.mjs'];
  const bytes = markers.map(marker => {
    const file = path.join(repo, marker);
    const info = stat(file);
    if (!info?.isFile() || info.size > maxBytes) fail(`Review repository marker: ${marker}`);
    return hash(fs.readFileSync(file));
  });
  return hash(JSON.stringify([identity(repo), ...bytes]));
}

function checkDirectory(dir, { vacant = false } = {}) {
  const info = stat(dir);
  if (vacant) {
    if (info) fail('The requested skills path is already occupied.');
  } else if (!info?.isDirectory() || fs.realpathSync(dir) !== dir) fail('Choose an existing directory without links.');
  const actual = localPath(physical(dir));
  if (protectedPath(dir, actual)) fail('Protected agent configuration directory.');
  return actual;
}

function skillsHandoff({root, skills}, name, mode) {
  if (!['new', 'existing-remote', 'existing-local'].includes(mode) || !name ||
      !/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_. ()·-]*$/u.test(name) ||
      /^(docs|_inbox|node_modules|vendor|config|home|tools|scripts|agents\.md|claude\.md|readme\.md)$/i.test(name)) {
    fail('Choose a handoff mode and an explicit, safe skills directory name.');
  }
  const skillsRepoRoot = localPath(path.join(root, name));
  const local = mode === 'existing-local';
  const actual = checkDirectory(skillsRepoRoot, { vacant: !local });
  if (local && (!skills.candidates.includes(name) || actual === fs.realpathSync.native(os.homedir()))) {
    fail('Choose a recognized local skills repository.');
  }
  return { schemaVersion: 1, from: 'home-repo-init', to: 'skills-monorepo-init', workspaceRoot: root,
    skillsRepoRoot, mode, deploymentApproved: false };
}

function writePreview(destination, root, html) {
  const file = localPath(destination);
  if (path.extname(file).toLowerCase() !== '.html') fail('Choose a new .html file.');
  const parent = checkDirectory(path.dirname(file));
  if (inside(physical(root), path.join(parent, path.basename(file)))) fail('Save the HTML report outside the workspace.');
  fs.writeFileSync(file, html, {flag: 'wx', mode: 0o600});
}

function skillsGuide(url, lang) {
  return lang === 'zh'
    ? `# 技能管理\n\n先读[技能仓说明](${url})。技能源码、设备配置和部署由该仓库独立管理。初始化工作区不等于授权安装或发布技能。\n`
    : `# Skills management\n\nRead the [skills repository guide](${url}) first. It owns skill sources, device setup and deployment. Workspace setup does not authorize installing or publishing skills.\n`;
}

function checkDir(dir, root) {
  const info = stat(dir);
  if (!info) return false;
  if (!info.isDirectory() || info.isSymbolicLink()) fail(`Expected a real directory, not a link or file: ${dir}`);
  if (dir !== root && stat(path.join(dir, '.git'))) fail(`Protected nested repository: ${dir}`);
  return true;
}

const claudeImport = /^@(?:\.\/)?AGENTS\.md[ \t]*$/m;

function* visibleBlocks(text) {
  let comment = false, fence;
  let block = [];
  for (let line of text.split(/\r\n?|\n/)) {
    if (fence) {
      if (line.trim().startsWith(fence) && /^(`+|~+)$/.test(line.trim())) fence = undefined;
      continue;
    }
    if (comment) line = '<!--' + line;
    line = line.replace(/<!--.*?(-->|$)/g, (_, end) => {
      comment = !end;
      return ' ';
    });
    fence = line.match(/^\s*(`{3,}|~{3,})/)?.[1];
    const skip = fence || !line.trim() || /^(?: {4}|\t)/.test(line);
    const standalone = /^ {0,3}(?:#{1,6}\s|\|)/.test(line);
    if (skip || standalone || /^ {0,3}(?:[-*+]|\d+[.)])\s/.test(line)) {
      if (block.length) yield block.join('\n');
      block = [];
    }
    if (skip) continue;
    line = line.replace(/~~.*?~~/g, ' ').replaceAll('\\', '/');
    if (!line.trim()) continue;
    if (standalone) yield line;
    else {
      block.push(line);
      if (claudeImport.test(line)) {
        yield block.join('\n');
        block = [];
      }
    }
  }
  if (block.length) yield block.join('\n');
}

const reference = /(!?)\[([^\[\]]*)\]\(([^()]*)\)|`([^`]+)`|([^\s`\[\]()"'|，。、：]+)/g;
const inactiveEnglish = /\?|\b(?:not|no|never|cannot|avoid|skip|ignore|without|deprecated|disabled|obsolete|examples?|maybe|perhaps|possibly|optional|unsure)\b|n['’]t\b/i;
const inactiveChinese = /？|不[要应得可许必用再需读看允准能该查]|不建议|禁止|严禁|勿|别[读看用再]|无[需须]|忽略|跳过|停用|废弃|示例|也许|或许/;

function markdownDestination(link) {
  const file = link.split('#', 1)[0];
  // Decoding a link must not introduce separators or a new dot segment.
  if (/%(?:2f|5c)/i.test(file)) return;
  try {
    const parts = file.split('/');
    const decoded = parts.map(decodeURIComponent);
    if (decoded.some((part, i) => (part === '.' || part === '..') && part !== parts[i])) return;
    return decoded.join('/');
  } catch { return; }
}

// Only cancel a detour through a directory on the required route itself.
function equivalentReference(value, aliases) {
  if (aliases.has(value)) return aliases.get(value);
  if (!value.includes('/.') || value.startsWith('@') || path.isAbsolute(value)) return;
  const normalized = path.posix.normalize(value);
  if (!aliases.has(normalized)) return;
  const route = normalized.split('/');
  let depth = 0;
  for (const part of value.split('/')) {
    if (depth === route.length) return;
    if (part === '.') continue;
    if (part === '..' && depth && route[depth - 1] !== '..') depth--;
    else if (route[depth++] !== part) return;
  }
  return aliases.get(normalized);
}

function instructionPointers(text, file, required, handoff, guide, alternatives) {
  const aliases = new Map();
  for (const pointer of [...required, handoff, guide, ...alternatives].filter(Boolean)) {
    const local = decodeURIComponent(pointer);
    aliases.set(local, pointer);
    if (pointer === '@AGENTS.md') aliases.set('@./AGENTS.md', pointer);
    else {
      aliases.set(`./${local}`, pointer);
      aliases.set(path.resolve(path.dirname(file), local).replaceAll('\\', '/'), pointer);
    }
  }
  const active = new Set(), blocked = new Set();
  let nonempty = false;
  for (const block of visibleBlocks(text)) {
    nonempty = true;
    for (const sentence of block.split(/[。！；]|[.!;](?=\s|$)|(?<=[?？])(?=\s)/)) {
      const matches = [];
      const prose = sentence.replace(reference, (token, image, label, link, code, word) => {
        if (image) return '';
        const value = link !== undefined ? markdownDestination(link) : code ?? word.replace(/,$/, '');
        if (!value) return label ?? token;
        const pointer = guide && !link && value === 'docs/workflows/skills.md'
          ? guide : equivalentReference(value, aliases);
        if (pointer) matches.push({ pointer, link });
        return label ?? (pointer ? '' : token);
      });
      const inactive = inactiveEnglish.test(prose) || inactiveChinese.test(prose);
      for (const { pointer, link } of matches) {
        if (inactive) blocked.add(pointer);
        else if (pointer === '@AGENTS.md') {
          if (claudeImport.test(block)) active.add(pointer);
        } else if (pointer !== handoff || link) active.add(pointer);
      }
    }
  }
  const missing = required.filter(pointer => !active.has(pointer) || blocked.has(pointer));
  if (!nonempty) missing.push('nonempty instructions');
  if (blocked.has(handoff)) missing.push(handoff);
  if (blocked.has(guide)) missing.push(guide);
  for (const other of alternatives) {
    if (active.has(other)) missing.push(`Conflicting skills repository: ${other}`);
  }
  return { missing, linked: active.has(handoff) && !blocked.has(handoff),
    viaGuide: active.has(guide) && !blocked.has(guide) };
}

function makePlan(root, lang, claude, selected) {
  const items = [];
  const contents = new Map();
  const actual = physical(root);
  const owners = new Map([[path.dirname(root), identity(path.dirname(root))]]);
  function target(name) {
    const file = path.join(root, name);
    if (protectedPath(file, path.join(actual, name))) fail(`Protected agent configuration directory: ${name}`);
    return file;
  }
  for (const name of dirs) {
    const dir = target(name);
    const exists = checkDir(dir, root);
    if (exists) owners.set(dir, identity(dir));
    items.push({ path: name, action: exists ? 'keep' : 'mkdir' });
  }
  const override = 'AGENTS.override.md';
  if (stat(target(override))) items.push({ path: override, action: 'review', missing: ['Codex override'] });
  const skills = discover(root, selected);
  const repository = selected && repositoryIdentity(root, selected);
  const guide = 'docs/workflows/skills.md';
  const routes = new Map([
    ['docs/README.md', 'workflows/skills.md'],
    ['docs/agents/workspace.md', '../workflows/skills.md'],
  ]);
  const repoLink = (file, name) => {
    const dir = encodeURIComponent(name).replaceAll('(', '%28').replaceAll(')', '%29');
    return `${file === 'docs/README.md' ? '..' : '../..'}/${dir}/README.md`;
  };
  const direct = new Set(), viaGuide = new Set();
  function document(name, text, required) {
    const file = target(name), info = stat(file);
    if (!info) {
      contents.set(name, text);
      items.push({ path: name, action: 'create', hash: hash(text) });
      return;
    }
    if (!info.isFile() || info.size > maxBytes) fail(`Expected a regular document of at most 1 MiB: ${name}`);
    const data = fs.readFileSync(file);
    const route = selected && routes.get(name);
    const alternatives = selected && (route || name === guide)
      ? skills.candidates.filter(other => other !== selected).map(other => repoLink(name, other)) : [];
    const pointers = instructionPointers(data.toString('utf8'), file, required,
      route && repoLink(name, selected), route, alternatives);
    if (pointers.linked) direct.add(name);
    if (pointers.viaGuide) viaGuide.add(name);
    const { missing } = pointers;
    items.push({ path: name, action: missing.length ? 'review' : 'keep', hash: hash(data), missing });
  }
  for (const [name, required] of Object.entries(documents)) {
    let text = fs.readFileSync(path.join(templates, lang, name), 'utf8');
    if (name === 'docs/agents/workspace.md' && direct.has('docs/README.md')) {
      text = text.replace('`docs/workflows/skills.md`', '[docs/README.md](../README.md)');
    }
    document(name, text, required);
  }
  if (selected) {
    const existing = direct.values().next().value;
    skills.entry = existing || guide;
    const rules = items.find(item => item.path === 'docs/agents/workspace.md');
    if (!existing && !viaGuide.size && rules.action !== 'create') {
      rules.action = 'review';
      rules.missing.push(routes.get(rules.path));
    }
    if (!existing || stat(target(guide))) {
      const url = repoLink(guide, selected);
      document(guide, skillsGuide(url, lang), [url]);
    } else {
      for (const item of items.filter(item => viaGuide.has(item.path))) {
        item.action = 'review';
        item.missing.push(routes.get(item.path));
      }
    }
  }
  if (claude !== 'skip') {
    const file = target('CLAUDE.md'), info = stat(file);
    if (!info && claude === 'link') items.push({ path: 'CLAUDE.md', action: 'link', target: 'AGENTS.md' });
    else if (info?.isSymbolicLink()) {
      const target = fs.readlinkSync(file);
      const source = path.join(root, 'AGENTS.md');
      if (target.split(/[\\/]/).includes('..') || path.relative(source, path.resolve(root, target)) !== '' ||
          !stat(source)?.isFile() || path.relative(source, fs.realpathSync(file)) !== '') {
        fail('CLAUDE.md is dangling or links elsewhere. Review the existing instructions.');
      }
      items.push({ path: 'CLAUDE.md', action: 'keep', target });
    } else document('CLAUDE.md', '@AGENTS.md\n', ['@AGENTS.md']);
  }
  const plan = { root, lang, claude, skills, items };
  const id = hash(JSON.stringify([plan, [...owners], repository])).slice(0, 24);
  return { plan, id, contents, owners, repository };
}

function apply(root, before, inspect) {
  const owners = new Map(before.owners);
  const created = [];
  function checkParents(file) {
    for (let dir = path.dirname(file); ; dir = path.dirname(dir)) {
      if (!owners.has(dir) || identity(dir) !== owners.get(dir)) fail(`Directory changed: ${dir}`);
      if (dir === path.dirname(root)) break;
      if (!checkDir(dir, root)) fail(`Directory changed: ${dir}`);
    }
  }
  function unchanged({file, owner, item}) {
    checkParents(file);
    if (!owner || owner !== identity(file)) fail(`Replaced: ${file}`);
    if (item.hash && hash(fs.readFileSync(file)) !== item.hash) fail(`Edited: ${file}`);
    if (item.target && fs.readlinkSync(file) !== item.target) fail(`Retargeted: ${file}`);
  }
  try {
    for (const item of before.plan.items) {
      if (item.action === 'keep') continue;
      const file = path.join(root, item.path);
      checkParents(file);
      if (item.action === 'create') {
        // A descriptor identifies the file we opened, even if another writer replaces its name.
        const bytes = Buffer.from(before.contents.get(item.path));
        const temp = path.join(path.dirname(file), `.home-repo-${randomUUID()}.tmp`);
        const fd = fs.openSync(temp, 'wx', 0o600);
        let owner;
        try {
          try {
            owner = identity(fd);
            fs.writeFileSync(fd, bytes);
          } finally { fs.closeSync(fd); }
          unchanged({file:temp, owner, item});
          fs.linkSync(temp, file);
          created.push({file, owner, item});
        } finally {
          let removed = false;
          try {
            checkParents(temp);
            if (owner && owner === identity(temp) && bytes.subarray(0,stat(temp).size).equals(fs.readFileSync(temp))) {
              fs.unlinkSync(temp);
              removed = true;
            }
          } finally {
            if (!removed) console.error('Inspect partial changes:', temp);
          }
        }
        continue;
      }
      if (item.action === 'mkdir') fs.mkdirSync(file);
      else if (item.action === 'link') fs.symlinkSync(item.target, file, 'file');
      else fail('Manual review required.');
      const entry = {file, item};
      created.push(entry);
      entry.owner = identity(file);
      if (!entry.owner) fail(`Missing after creation: ${file}`);
      if (item.action === 'mkdir') owners.set(file, entry.owner);
    }
    for (const entry of created) unchanged(entry);
    const after = inspect();
    if (before.repository !== after.repository || after.plan.items.length !== before.plan.items.length) fail('Plan dependencies changed.');
    for (const [i, item] of after.plan.items.entries()) {
      const expected = before.plan.items[i];
      if (item.path !== expected.path || item.action !== 'keep' || expected.hash !== item.hash || expected.target !== item.target) fail(`Read-back mismatch: ${item.path}`);
    }
    return after;
  } catch (error) {
    for (const entry of created.reverse()) {
      try {
        unchanged(entry);
        if (entry.item.path === 'AGENTS.md' && stat(path.join(root,'CLAUDE.md'))?.isSymbolicLink()) {
          fail(`Kept target of remaining CLAUDE.md link: ${entry.file}`);
        }
        if (entry.item.action === 'mkdir') fs.rmdirSync(entry.file);
        else fs.unlinkSync(entry.file);
      } catch (err) { console.error('Inspect partial changes:', err.message); }
    }
    throw error;
  }
}

async function readInspectionRoot(lang) {
  const { stdin, stderr } = process;
  if (stdin.isTTY) stderr.write(lang === 'zh'
    ? '请粘贴工作区的绝对路径，然后按回车键。\n'
    : 'Paste the absolute workspace path and press Enter.\n');
  const decoder = new TextDecoder('utf-8', { fatal:true });
  let input = '';
  for await (const chunk of stdin) {
    input += decoder.decode(chunk, { stream:true });
    if (stdin.isTTY && /[\r\n]/.test(input)) break;
  }
  input += decoder.decode();
  const line = input.replace(stdin.isTTY ? /(?:\r\n?|\n)$/ : /\r?\n$/, '');
  if (!line || /[\r\n\p{Zl}\p{Zp}]/u.test(line)) fail(lang === 'zh'
    ? '请只输入一行工作区绝对路径。' : 'Enter one absolute workspace path on a single line.');
  return line.startsWith('"') && line.endsWith('"') ? line.slice(1, -1) : line;
}

function renderInspection({ root, lang, items }) {
  const t = (zh, en) => lang === 'zh' ? zh : en;
  const actions = {
    mkdir: t('拟新建目录', 'Would create directory'), create: t('拟新建文件', 'Would create file'),
    link: t('拟新建链接', 'Would create link'), keep: t('保留', 'Keep'), review: t('需复核', 'Review')
  };
  const lines = [t('只读检查，未做任何改动。', 'Read-only inspection. Nothing was changed.'),
    `${t('工作区', 'Workspace')}  ${root}`];
  if (items.every(item => item.action === 'keep')) {
    lines.push(t('所查目录和指令已就绪，无需改动。', 'The checked directories and instructions are in place. No changes needed.'));
  } else if (items.some(item => item.action === 'review')) {
    lines.push(t('请先复核现有指令，再决定是否新增项目。', 'Review the existing instructions before making any additions.'));
  }
  lines.push('');
  for (const item of items) {
    const target = item.target ? ` ${t('指向', 'points to')} ${path.resolve(root, item.target)}` : '';
    lines.push(`${actions[item.action]}  ${path.join(root, item.path)}${target}`);
    for (const reason of item.missing ?? []) {
      if (reason === 'Codex override') lines.push(t('  Codex 可能优先读取此文件，请与 AGENTS.md 核对。', '  Codex may read this file first. Compare it with AGENTS.md.'));
      else if (reason === 'nonempty instructions') lines.push(t('  未找到可见正文。', '  No visible instructions found.'));
      else lines.push(`  ${t('未确认有效引用', 'No clear reference to')} ${reason}`);
    }
  }
  return lines.join('\n');
}

async function main() {
  const string = { type:'string', multiple:true }, flag = { type:'boolean', multiple:true };
  const { values } = parseArgs({ options: {
    root: string, lang: string, claude: string, 'skills-dir': string, handoff: string, html: string,
    apply: string, verify: flag, inspect: flag, help: flag
  }});
  for (const [key, args] of Object.entries(values)) {
    if (args.length !== 1) fail(`Repeated option --${key}.`);
    values[key] = args[0];
  }
  if (values.inspect && Object.keys(values).some(key => !['inspect', 'lang', 'claude'].includes(key))) {
    fail('--inspect accepts only --lang and --claude.');
  }
  if (values.help) return console.log(`node home-repo.mjs --inspect [--lang zh|en] [--claude link|import|skip]
  Read one absolute workspace path from standard input for a read-only inspection.
node home-repo.mjs --root <absolute-directory> [--lang en|zh] [--claude link|import|skip]
  [--skills-dir <child-name>] [--apply <preview-id> | --verify | --html <absolute-new-report.html>]
  Or preview a ready workspace with --handoff new|existing-remote|existing-local --skills-dir <child-name> [--html <absolute-new-report.html>]`);
  const { lang = values.inspect ? 'zh' : 'en', claude = 'link', verify, handoff, html, 'skills-dir': name } = values;
  const preview = !verify && values.apply === undefined;
  if (!['zh','en'].includes(lang) || !['link','import','skip'].includes(claude) || (verify && values.apply !== undefined) ||
      (!preview && (handoff !== undefined || html !== undefined))) fail('Invalid option combination. See --help.');
  const root = workspace(values.inspect ? await readInspectionRoot(lang) : values.root);
  if (handoff !== undefined) checkDirectory(root);
  const inspect = () => makePlan(root, lang, claude, handoff === undefined ? name : undefined);
  const before = inspect();
  if (values.inspect) return console.log(renderInspection(before.plan));
  const review = before.plan.items.some(item => item.action === 'review');
  const changes = before.plan.items.filter(item => !['keep', 'review'].includes(item.action));
  let result = before;
  if (values.apply !== undefined) {
    if (before.id !== values.apply) fail('Stale or mismatched preview. Review a new plan before applying.');
    if (review) fail('Review existing instructions first. No files changed.');
    result = apply(root, before, inspect);
  }
  const ready = result.plan.items.every(item => item.action === 'keep');
  const report = { mode: verify ? 'verify' : values.apply ? 'applied' : 'preview', ...result.plan, ready };
  if (preview && !review && changes.length) report.previewId = before.id;
  if (values.apply) report.created = changes.map(item => item.path);
  if (handoff !== undefined) {
    if (!ready) fail('Finish workspace setup before handing off to skills-monorepo-init.');
    report.handoff = skillsHandoff(result.plan, name, handoff);
    const marker = handoff === 'existing-local' ? repositoryIdentity(root, name) : null;
    report.handoffId = hash(JSON.stringify([report.handoff, identity(root), marker])).slice(0, 24);
  }
  if (html !== undefined) {
    const { renderPreview } = await import('./preview.mjs');
    writePreview(html, root, renderPreview(report, result.contents));
  }
  console.log(JSON.stringify(report, null, 2));
  if (verify && !ready) process.exitCode = 1;
}

try { await main(); } catch (error) { console.error(error.message); process.exitCode = 1; }
