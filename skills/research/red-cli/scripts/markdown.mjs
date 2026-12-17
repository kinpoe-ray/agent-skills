import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { download } from './note.mjs';
import { loadConfig, localLayout, subfolder } from './config.mjs';

function safeName(value, limit = 48) {
  const safe = value.replace(/[<>:"/\\|?*\p{Cc}#^[\]]/gu, ' ').replace(/\s+/g, ' ').trim();
  const name = [...safe].slice(0, limit).join('').replace(/^\.+|[. ]+$/g, '') || '小红书笔记';
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? `_${name}` : name;
}

function localDate(value) {
  if (!value) return null;
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function escapeMarkdown(text) {
  return text.replace(/[\\`*_[\]<>#!|~$]/g, '\\$&').replaceAll('\n', '  \n');
}

function markdown(note, files, layout, previous) {
  const fields = layout.flat ? {
    categories: layout.category ? [`[[${layout.category}]]`] : undefined,
    tags: layout.category === 'Clippings' ? ['clippings'] : ['xhs'],
    author: note.author === '未知作者' ? [] : [`[[${safeName(note.author)}]]`],
    url: note.shareURL || note.url, created: localDate(note.saved), published: localDate(note.published),
    topics: note.tags.map(topic => `[[${safeName(topic)}]]`), note_id: note.id, source_url: note.url,
    preview_only: note.preview || undefined
  } : {
    source: 'xiaohongshu', source_url: note.url, note_id: note.id,
    author: note.author, published_at: note.published, saved_at: note.saved,
    tags: ['xhs'], topics: note.tags, preview_only: note.preview
  };
  fields.author_id = note.authorId;
  const properties = Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => {
    const date = key === 'created' || key === 'published';
    return `${key}: ${date ? value ?? '' : JSON.stringify(value)}`;
  });
  const lines = previous ? [previous, '', `## 完整原文 · ${escapeMarkdown(note.title)}`]
    : ['---', ...properties, '---', '', `# ${escapeMarkdown(note.title)}`];
  lines.push('', `[原文](${note.shareURL || note.url}) · ${escapeMarkdown(note.author)}`);
  if (note.authorURL) lines.push(`[作者主页](${note.authorURL})`);
  if (note.preview) lines.push('', '> 仅保存了网页预览，正文或媒体可能不完整。');
  // Treat captions as literal text, including embedded Markdown or HTML.
  lines.push('', escapeMarkdown(note.description), '');
  for (const file of files) {
    const link = file.split(path.sep).map(encodeURIComponent).join('/').replaceAll('(', '%28').replaceAll(')', '%29');
    const name = path.basename(file);
    lines.push(name.startsWith('video.') ? `[观看视频](${link})` : `![${name}](${link})`, '');
  }
  return lines.join('\n');
}

const frontmatter = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/;
const previewFlag = /^preview_only:[ \t]*true[ \t]*$/m;

function readHeader(file) {
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) return;
  const fd = fs.openSync(file, 'r');
  try {
    const buffer = Buffer.alloc(16384);
    const bytes = fs.readSync(fd, buffer);
    return buffer.toString('utf8', 0, bytes).match(frontmatter)?.[1];
  } finally {
    fs.closeSync(fd);
  }
}

function readID(file) {
  return readHeader(file)?.match(/^note_id:[ \t]*["']?([\w-]+)["']?[ \t]*$/m)?.[1];
}

// Missing on older notes is fine. A malformed or duplicated field is not a verified match.
function localAuthor(header) {
  const owners = header?.match(/^author_id:.*$/gm) ?? [];
  if (!owners.length) return;
  if (owners.length !== 1) return null;
  return owners[0].match(/^author_id:[ \t]*(["']?)([a-f0-9]{24})\1[ \t]*$/)?.[2] ?? null;
}

export function findLocal(config, id) {
  const layout = localLayout(config);
  function existing(location) {
    const header = readHeader(location);
    if (config.completePreview && previewFlag.test(header)) {
      const original = fs.readFileSync(location, 'utf8');
      const current = original.match(frontmatter)?.[1];
      if (header !== current || readID(location) !== id) throw new Error('预览已变更，请重新核对');
      return { location, authorId: localAuthor(current), preview: true, original };
    }
    return { location, authorId: localAuthor(header) };
  }
  if (layout.flat) {
    if (!config.clippings && fs.existsSync(layout.notes)) {
      const index = new Map();
      for (const entry of fs.readdirSync(layout.notes, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
        const file = path.join(layout.notes, entry.name);
        const previous = readID(file);
        if (previous) index.set(previous, file);
      }
      config.clippings = index;
    }
    if (config.clippings?.has(id)) return existing(config.clippings.get(id));
  }
  // Look for notes produced before the vault adopted its clipping convention.
  const root = path.join(layout.root, 'XHS');
  if (!fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return;
  for (const year of fs.readdirSync(root, { withFileTypes: true })) {
    if (!year.isDirectory() || !/^\d{4}$/.test(year.name)) continue;
    const parent = path.join(root, year.name);
    for (const dir of fs.readdirSync(parent, { withFileTypes: true })) {
      if (!dir.isDirectory() || !dir.name.endsWith(`-${id}`)) continue;
      const file = path.join(parent, dir.name, 'note.md');
      if (readID(file) === id) return existing(file);
    }
  }
}

// Checked up front so a caller fails before it reads a list or requests a page.
export function localLookup(values) {
  const config = { ...loadConfig({ ...values, target: 'local' }), completePreview: true };
  localLayout(config);
  return { config, lookup: key => findLocal(config, key) };
}

function pathsFor(layout, note, found) {
  const title = safeName(note.title);
  const date = localDate(note.saved);
  if (found) {
    const parent = layout.flat ? layout.attachments : path.dirname(found.location);
    const target = path.join(parent, `full-${note.id}`);
    return { parent, target, location: found.location };
  }
  if (!layout.flat) {
    const parent = subfolder(layout.notes, date.slice(0, 4));
    const target = path.join(parent, `${date}-${title}-${note.id}`);
    return { parent, target, location: path.join(target, 'note.md') };
  }
  const values = { title, date, author: note.author, id: note.id };
  const name = safeName(layout.filename.replace(/\{(\w+)\}/g, (_, key) => values[key]), 80);
  const parent = layout.attachments;
  let location = path.join(layout.notes, `${name}.md`);
  if (fs.existsSync(location)) location = path.join(layout.notes, `${name} - ${note.id}.md`);
  if (fs.existsSync(location)) throw new Error('同名剪藏已存在，请核对文件名');
  const target = path.join(parent, `${date}-${title}-${note.id}`);
  return { parent, target, location };
}

function completeLocal(found, note, files, layout) {
  const { location, original } = found;
  const previous = original.replace(frontmatter, header => {
    if (note.authorId && !/^author_id:/m.test(header)) {
      header = header.replace(/\r?\n/, newline => `${newline}author_id: ${JSON.stringify(note.authorId)}${newline}`);
    }
    return header.replace(previewFlag, 'preview_only: false');
  });
  const temporary = `${location}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, markdown(note, files, layout, previous), { flag: 'wx', mode: fs.statSync(location).mode });
    if (readID(location) !== note.id || fs.readFileSync(location, 'utf8') !== original) {
      throw new Error('补全期间原文件已变更，请核对后重试');
    }
    fs.renameSync(temporary, location);
    return { status: 'completed', location };
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

const transientRenameErrors = new Set(['EPERM', 'EBUSY']);

async function renameFolder(temp, target) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (fs.existsSync(target)) {
      throw Object.assign(new Error('同名目录已出现，请检查已有附件'), { code: 'EEXIST', stage: 'rename_attachments' });
    }
    try {
      fs.renameSync(temp, target);
      return;
    } catch (error) {
      if (fs.existsSync(target)) {
        throw Object.assign(new Error('同名目录已出现，请检查已有附件'), { code: 'EEXIST', stage: 'rename_attachments' });
      }
      if (!transientRenameErrors.has(error.code) || attempt === 4) {
        throw Object.assign(error, { stage: 'rename_attachments' });
      }
      await delay(100 * 2 ** attempt);
    }
  }
}

export async function saveLocal(config, note, found) {
  if (found?.authorId !== undefined && (!found.authorId || found.authorId !== note.authorId)) {
    throw new Error('原预览的作者 ID 无法确认或与网页不符');
  }
  const layout = localLayout(config);
  const { parent, target, location } = pathsFor(layout, note, found);
  if (found && !note.media.length) return completeLocal(found, note, [], layout);
  const needsFolder = !layout.flat || note.media.length > 0;
  if (needsFolder && fs.existsSync(target)) throw new Error('同名目录已存在，请检查已有附件');
  fs.mkdirSync(layout.notes, { recursive: true });
  if (!needsFolder) {
    fs.writeFileSync(location, markdown(note, [], layout), { flag: 'wx' });
    config.clippings?.set(note.id, location);
    return { status: 'saved', location };
  }
  fs.mkdirSync(parent, { recursive: true });
  const temp = fs.mkdtempSync(path.join(parent, '.kpr-'));
  let moved = false;
  let stage = 'download_attachments';
  try {
    const files = [];
    for (const item of note.media) {
      const { body, filename } = await download(item);
      const file = path.join(temp, filename);
      await pipeline(body, fs.createWriteStream(file, { flags: 'wx' }));
      if (!fs.statSync(file).size) throw new Error(`${filename} 内容为空`);
      files.push(path.relative(path.dirname(location), path.join(target, filename)));
    }
    stage = 'write_note';
    if (!layout.flat && !found) fs.writeFileSync(path.join(temp, 'note.md'), markdown(note, files, layout));
    await renameFolder(temp, target);
    moved = true;
    if (found) return completeLocal(found, note, files, layout);
    if (layout.flat) {
      fs.writeFileSync(location, markdown(note, files, layout), { flag: 'wx' });
      config.clippings?.set(note.id, location);
    }
    return { status: 'saved', location };
  } catch (error) {
    fs.rmSync(moved ? target : temp, { recursive: true, force: true });
    throw Object.assign(error, { stage: error.stage ?? stage });
  }
}
