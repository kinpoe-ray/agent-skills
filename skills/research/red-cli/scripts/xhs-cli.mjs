import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { parseJSON, readManifest } from './manifest.mjs';

// Never resolve the ambiguous `xhs` executable on PATH. Cursor goes over stdin, not argv.
export function profileReader(provider, user) {
  const root = process.env.KPR_XHS_VENV;
  if (!root || !path.isAbsolute(root) || !fs.existsSync(path.join(root, 'pyvenv.cfg'))) {
    throw new Error('请指定已授权的独立 KPR_XHS_VENV 绝对目录，或用 --file 离线导入');
  }
  const python = path.join(root, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  const args = ['-I', '-B', '-X', 'utf8', path.join(import.meta.dirname, 'profile.py'), provider, user];
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(PATH|HOME|USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|TEMP|TMP|LANG|XDG_CACHE_HOME)$/i.test(key)));
  return cursor => new Promise((resolve, reject) => {
    const child = execFile(python, args, {
      cwd: root, env, timeout: 90000, maxBuffer: 8 * 1024 * 1024, windowsHide: true
    }, (error, stdout) => {
      if (error) {
        if (error.code === 77) return reject(new Error('session_required'));
        if (error.code === 78) return reject(new Error('environment_error'));
        return reject(new Error('provider_error'));
      }
      try {
        resolve(parseJSON(stdout));
      } catch {
        reject(new Error('output'));
      }
    });
    child.stdin?.on('error', reject).end(cursor ?? '');
  });
}

export async function readProfile(provider, user, limit, next, pause = () => delay(3000)) {
  if (!['xhs-cli', 'xiaohongshu-cli'].includes(provider)) throw new Error('不支持的主页工具');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('--max-pages 需要 1 至 100 的整数');
  const records = new Map();
  const cursors = new Set();
  let cursor, count = 0, pages = 0;
  const result = reason => ({ author: user, records, count, pages, reason });
  while (pages < limit) {
    if (pages) await pause();
    let raw;
    try {
      raw = await next(cursor);
    } catch (error) {
      // Never forward child errors: they can contain private data, stdout or stderr.
      if (error?.message === 'session_required') return result('session_required');
      return result(error?.message === 'environment_error' ? 'environment_error' : 'provider_error');
    }
    const firstOnly = provider === 'xhs-cli';
    if (raw?.ok === false) return result('provider_error');
    if (firstOnly ? !Array.isArray(raw) : raw?.ok !== true || !Array.isArray(raw.data?.notes)) return result('invalid_page');
    const page = raw.data;
    let batch;
    try {
      batch = readManifest(raw, user);
    } catch {
      return result('invalid_page');
    }
    pages++;
    if (!batch.count) return result('empty_page');
    const before = records.size;
    for (const [key, note] of batch.records) {
      if (!records.has(key)) records.set(key, note);
      else records.get(key).author_id ??= note.author_id;
    }
    count += batch.count;
    if (firstOnly) return result('first_page_only');
    if (records.size === before || cursors.has(page.cursor)) return result('stalled');
    if (page.has_more === false) return result('end');
    if (page.has_more !== true || typeof page.cursor !== 'string' || !page.cursor.trim() ||
        page.cursor.length > 4096 || /\p{Cc}/u.test(page.cursor)) return result('unknown_next');
    cursors.add(page.cursor);
    cursor = page.cursor;
  }
  return result('page_limit');
}
