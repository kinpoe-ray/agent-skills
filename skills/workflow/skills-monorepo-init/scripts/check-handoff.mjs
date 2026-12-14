import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';

const hash = data => createHash('sha256').update(data).digest('hex');
function identity(file) {
  const info = fs.lstatSync(file, {bigint:true});
  return `${info.dev}:${info.ino}:${info.birthtimeNs}`;
}

const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const fail = message => { throw new Error(message); };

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

function physical(file) {
  let parent = file;
  while (!fs.existsSync(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
  return path.join(fs.realpathSync.native(parent), path.relative(parent, file));
}

const protectedDirs = ['.claude', '.codex', '.agents'].map(name => path.join(os.homedir(), name))
  .concat(process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME, process.env.AGENTS_HOME)
  .filter(dir => dir && path.isAbsolute(dir) && !/^[/\\]{2}/.test(dir))
  .flatMap(dir => [path.resolve(dir), physical(dir)]);

function checkDirectory(dir, { vacant = false } = {}) {
  const info = stat(dir);
  if (vacant) {
    if (info) fail('The requested skills path is already occupied.');
  } else if (!info?.isDirectory() || fs.realpathSync(dir) !== dir) fail('Choose an existing directory without links.');
  const actual = localPath(physical(dir));
  if (protectedDirs.some(config => inside(config, dir) || inside(config, actual))) {
    fail('Protected agent configuration directory.');
  }
  return actual;
}

function repositoryIdentity(dir) {
  if (!stat(path.join(dir, 'config'))?.isDirectory() || !stat(path.join(dir, 'scripts'))?.isDirectory()) fail('Unrecognized skills repository.');
  const files = ['config/skills-manifest.json', 'README.md', 'scripts/skill-governance.mjs'].map(marker => {
    const file = path.join(dir, marker), info = stat(file);
    if (!info?.isFile() || info.size > 1024 * 1024) fail(`Review repository marker: ${marker}`);
    return fs.readFileSync(file);
  });
  const manifest = JSON.parse(files[0].toString('utf8').trimStart());
  if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.skills)) fail('Unrecognized skills repository.');
  return hash(JSON.stringify([identity(dir), ...files.map(hash)]));
}

function check(root, text) {
  const data = JSON.parse(text);
  const writtenKeys = text.replace(/"(?:[^"\\]|\\.)*"/g, '').match(/:/g)?.length;
  if (!data || typeof data !== 'object' || Array.isArray(data) || writtenKeys !== 7 ||
      Object.keys(data).length !== writtenKeys ||
      data.schemaVersion !== 1 || data.from !== 'home-repo-init' || data.to !== 'skills-monorepo-init' ||
      data.deploymentApproved !== false || !['new', 'existing-remote', 'existing-local'].includes(data.mode) ||
      data.workspaceRoot !== root || typeof data.skillsRepoRoot !== 'string') fail('Invalid skills handoff.');
  const name = path.basename(data.skillsRepoRoot);
  if (!/^[\p{L}\p{N}_][\p{L}\p{M}\p{N}_. ()·-]*$/u.test(name) ||
      /^(docs|_inbox|node_modules|vendor|config|home|tools|scripts|agents\.md|claude\.md|readme\.md)$/i.test(name) ||
      data.skillsRepoRoot !== localPath(path.join(root, name))) fail('Expected a direct skills directory under the workspace.');
  const home = fs.realpathSync.native(os.homedir());
  if (root === path.parse(root).root || checkDirectory(root) === home) fail('Choose a project workspace.');
  const repo = data.skillsRepoRoot;
  const local = data.mode === 'existing-local';
  const actual = checkDirectory(repo, { vacant: !local });
  if (local && (actual === home || !fs.readdirSync(root).includes(name))) fail('Unrecognized skills repository.');
  return {schemaVersion: 1, from: 'home-repo-init', to: 'skills-monorepo-init', workspaceRoot: root,
    skillsRepoRoot: repo, mode: data.mode, deploymentApproved: false};
}

try {
  const [flag, input, expect, id, ...extra] = process.argv.slice(2);
  if (flag !== '--root' || !input || expect !== '--expect' || !/^[0-9a-f]{24}$/.test(id) || extra.length) {
    fail('Usage: node check-handoff.mjs --root <absolute-workspace> --expect <original-handoff-id>');
  }
  const handoff = check(localPath(input), fs.readFileSync(0, 'utf8'));
  const marker = handoff.mode === 'existing-local' ? repositoryIdentity(handoff.skillsRepoRoot) : null;
  const current = hash(JSON.stringify([handoff, identity(handoff.workspaceRoot), marker])).slice(0, 24);
  if (current !== id) fail('Changed handoff or destination. Request a fresh preview.');
  console.log(JSON.stringify(handoff, null, 2));
} catch (error) {
  console.error(error instanceof SyntaxError ? 'Invalid JSON in handoff or manifest.' : error.message);
  process.exitCode = 1;
}
