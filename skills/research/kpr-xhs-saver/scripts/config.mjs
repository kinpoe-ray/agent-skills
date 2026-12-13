import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { randomUUID } from 'node:crypto';

const skill = path.resolve(import.meta.dirname, '..');
const repo = path.resolve(skill, '../../..');
const base = process.platform === 'win32' ? process.env.APPDATA : process.env.XDG_CONFIG_HOME;
export const home = path.resolve(process.env.KPR_XHS_HOME || path.join(base || path.join(os.homedir(), '.config'), 'kpr-xhs-saver'));
const settings = path.join(home, 'config.json');
export const envFile = path.join(home, '.env');

function readEnv(file) {
  if (!fs.existsSync(file)) return {};
  return parseEnv(fs.readFileSync(file, 'utf8'));
}

function legacyConfig() {
  // Only the managed source tree knows the old repository layout.
  const managed = skill === path.join(repo, 'skills', 'research', 'kpr-xhs-saver')
    && fs.existsSync(path.join(repo, 'config', 'skills-manifest.json'));
  if (!managed) return {};
  const shared = readEnv(path.join(repo, '.env'));
  const legacy = process.env.REDNOTE_SAVER_DIR || shared.REDNOTE_SAVER_DIR;
  if (!legacy || !path.isAbsolute(legacy)) return {};
  const old = readEnv(path.join(legacy, '.env'));
  return old.NOTION_DATABASE_ID ? old : shared;
}

function idFrom(value, label) {
  if (!value) return;
  const match = value.split(/[?#]/)[0].replace(/\/$/, '').match(/(?:^|[/-])([0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12})$/i);
  if (!match) throw new Error(`请检查 ${label} 的链接或 ID`);
  return match[1].replaceAll('-', '').toLowerCase();
}

function cloudConfig(layers) {
  const fields = ['CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET'];
  // Keep credentials for one cloud together, even with multiple profiles.
  const source = layers.find(layer => layer.CLOUDINARY_URL || fields.some(key => layer[key])) || {};
  const missing = fields.filter(key => !source[key]);
  if (missing.length && source.CLOUDINARY_URL) {
    try {
      const url = new URL(source.CLOUDINARY_URL);
      if (url.protocol !== 'cloudinary:' || !url.hostname || !url.username || !url.password) throw new Error();
      return { cloud: url.hostname, key: decodeURIComponent(url.username), secret: decodeURIComponent(url.password) };
    } catch {
      throw new Error('请检查 CLOUDINARY_URL 的格式');
    }
  }
  if (missing.length) throw new Error(`缺少 ${missing.join('、')}，也可填写 CLOUDINARY_URL`);
  return { cloud: source.CLOUDINARY_CLOUD_NAME, key: source.CLOUDINARY_API_KEY, secret: source.CLOUDINARY_API_SECRET };
}

export function credentials(config) {
  const { layers } = config;
  const get = key => layers.find(layer => layer[key])?.[key];
  const token = get('NOTION_API_KEY');
  const database = idFrom(config.database || get('NOTION_DATABASE_ID'), 'NOTION_DATABASE_ID');
  const source = idFrom(get('NOTION_DATA_SOURCE_ID'), 'NOTION_DATA_SOURCE_ID');
  const errors = [];
  if (!token) errors.push('缺少 NOTION_API_KEY');
  if (!database) errors.push('缺少 NOTION_DATABASE_ID');
  let cloud;
  try {
    cloud = cloudConfig(layers);
    if (!/^[\w-]+$/.test(cloud.cloud)) throw new Error('请检查 Cloud Name');
  } catch (error) {
    errors.push(error.message);
  }
  if (errors.length) throw new Error(`${errors.join('。')}。请在本机填写 ${envFile}，参见 references/notion.md`);
  return { token, database, source, ...cloud };
}

export function loadConfig(options) {
  let saved = {};
  if (fs.existsSync(settings)) {
    try {
      saved = JSON.parse(fs.readFileSync(settings, 'utf8'));
    } catch {
      throw new Error(`请检查 ${settings} 的 JSON 格式`);
    }
  }
  let target = options.target ?? saved.target;
  const layers = [];
  if (target !== 'local') {
    const isolated = Boolean(process.env.KPR_XHS_HOME);
    layers.push(process.env, readEnv(envFile));
    if (!isolated) layers.push(readEnv(path.join(skill, '.env')));
    const explicit = layers.some(layer => Object.keys(layer).some(key => /^(NOTION_API_KEY|NOTION_DATABASE_ID|CLOUDINARY_)/.test(key) && layer[key]));
    if (!isolated && !explicit) {
      const old = legacyConfig();
      layers.push(old);
      if (!target && old.NOTION_DATABASE_ID && old.NOTION_API_KEY) target = 'notion';
    }
  }
  if (target && !['local', 'notion', 'both'].includes(target)) throw new Error('目标应为 local、notion 或 both');
  if (!target) throw new Error('首次使用请选择本地文件夹 / Obsidian、Notion 或双保存。运行 node scripts/cli.mjs setup --target local|notion|both');
  if (options.dir && target === 'notion') throw new Error('指定本地目录时请选择 --target local 或 both');
  if (options.database && target === 'local') throw new Error('指定数据库时请选择 --target notion 或 both');
  const dir = options.dir ?? saved.dir;
  const local = dir === saved.dir ? { ...saved.local } : {};
  for (const key of ['notes', 'attachments', 'filename', 'category']) {
    if (options[key] !== undefined) {
      if (target === 'notion') throw new Error(`--${key} 只适用于 local 或 both`);
      local[key] = options[key];
    }
  }
  return { target, dir, local, database: idFrom(options.database ?? saved.database, '数据库'), layers };
}

// All archive paths, including paths read from a vault, stay inside the selected folder.
export function subfolder(root, relative) {
  if (!relative || path.isAbsolute(relative) || /^[\\/]|:/.test(relative)) {
    throw new Error('保存子目录需要使用库内相对路径');
  }
  let current = root;
  for (const part of relative.split(/[\\/]/)) {
    if (!part || part === '.') continue;
    if (part.startsWith('.') || /[. ]$/.test(part)) throw new Error('请使用库内普通目录，避开隐藏目录和上级路径');
    current = path.join(current, part);
    const entry = fs.lstatSync(current, { throwIfNoEntry: false });
    if (entry && !entry.isDirectory()) throw new Error(`请检查目录 ${current}，需为普通文件夹`);
  }
  return current;
}

export function localLayout({ dir, local = {} }) {
  if (!dir || !path.isAbsolute(dir)) throw new Error('请用 --dir 指定已有文件夹或 Obsidian 仓库的绝对路径');
  if (!fs.statSync(dir, { throwIfNoEntry: false })?.isDirectory()) throw new Error('本地目标应为已存在的文件夹，请检查 --dir 路径');
  const root = fs.realpathSync(dir);
  const vault = fs.lstatSync(path.join(root, '.obsidian'), { throwIfNoEntry: false })?.isDirectory();
  const clippings = vault && fs.existsSync(path.join(root, 'Clippings'));
  if (vault && !clippings && !local.notes && !fs.existsSync(path.join(root, 'XHS'))) {
    throw new Error('请根据库内存放约定用 --notes 指定剪藏目录，直接放在库根时填 "."');
  }
  const flat = Boolean(local.notes || local.attachments || local.filename || local.category || clippings);
  const notes = subfolder(root, local.notes ?? (clippings ? 'Clippings' : 'XHS'));
  let media = local.attachments;
  if (vault && flat && !media) {
    const app = path.join(root, '.obsidian', 'app.json');
    if (fs.lstatSync(app, { throwIfNoEntry: false })?.isFile()) {
      const pref = JSON.parse(fs.readFileSync(app, 'utf8').replace(/^\uFEFF/, '')).attachmentFolderPath;
      if (pref === '/') media = '.';
      else if (pref === '.' || pref?.startsWith('./')) media = `${path.relative(root, notes) || '.'}/${pref}`;
      else media = pref;
    }
    media ||= fs.existsSync(path.join(root, 'Attachments')) ? 'Attachments' : '.';
  }
  const attachments = media ? subfolder(root, media) : notes;
  for (let folder of new Set([notes, attachments])) {
    while (!fs.existsSync(folder)) folder = path.dirname(folder);
    fs.accessSync(folder, fs.constants.W_OK);
  }
  const filename = local.filename ?? '{title}';
  if (!filename.trim() || /[\\/:*?"<>|]/.test(filename) || /[{}]/.test(filename.replace(/\{(title|date|id|author)\}/g, ''))) {
    throw new Error('文件名可使用 {title}、{date}、{id}、{author}，目录通过 --notes 指定');
  }
  const category = local.category ?? (clippings && notes === path.join(root, 'Clippings') ? 'Clippings' : undefined);
  return { root, flat, notes, attachments, filename, category };
}

export function setup(config) {
  const { target, dir, database, local } = config;
  if (target !== 'notion') localLayout(config);
  fs.mkdirSync(home, { recursive: true, mode: 0o700 });
  if (target !== 'local' && !fs.existsSync(envFile)) {
    fs.writeFileSync(envFile, fs.readFileSync(path.join(skill, '.env.example')), { flag: 'wx', mode: 0o600 });
  }
  const temporary = `${settings}.${randomUUID()}`;
  fs.writeFileSync(temporary, JSON.stringify({ target, dir, database, local }, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(temporary, settings);
  console.log(`默认保存位置已记录于 ${settings}`);
}
