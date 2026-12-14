import { execFile, execFileSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { parseJSON, readManifest } from './manifest.mjs';
import { bridgeCommand, resolveProfileRuntime } from './profile-runtime.mjs';

const reasons = new Map([[77, 'session_required'], [78, 'environment_error'], [79, 'access_limited'],
  [80, 'verification_required'], [81, 'invalid_page']]);
const stops = new Set(reasons.values());

function profileError(code) {
  return Object.assign(new Error(code), { code });
}

export function terminalAccount(action) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('请在自己的交互终端运行该命令。请勿转发二维码、会话或账号信息。');
  }
  const info = resolveProfileRuntime();
  const { args, options } = bridgeCommand(info, action);
  try {
    execFileSync(info.python, args, { ...options, stdio: ['inherit', 'inherit', 'ignore'], windowsHide: false, timeout: 300000 });
  } catch (error) {
    const reason = reasons.get(error.status) ?? 'provider_error';
    throw new Error(`账号操作已停止（${reason}）。未自动登录或切换账号。`);
  }
}

function parseProfilePage(raw, user) {
  const envelope = raw?.ok !== undefined || raw?.schema_version !== undefined;
  const page = envelope ? raw?.data : raw;
  if (envelope && (raw.ok !== true || raw.schema_version !== '1' || raw.error || raw.success === false ||
      (raw.code != null && raw.code !== 0) || ['user_id', 'userId', 'author_id', 'expected_author_id']
        .some(key => raw[key] != null && raw[key] !== user))) throw profileError('invalid_page');
  if (!page || !Array.isArray(page.notes) || typeof page.has_more !== 'boolean' ||
      (page.cursor !== undefined && typeof page.cursor !== 'string') || page.schema_version !== undefined ||
      page.ok !== undefined || (page.success !== undefined && page.success !== true)) throw profileError('invalid_page');
  return { batch: readManifest(page, user), hasMore: page.has_more, nextCursor: page.cursor ?? '' };
}

export function profileReader(user) {
  let runtime, tag;
  try {
    runtime = resolveProfileRuntime();
  } catch (error) {
    return async () => { throw error; };
  }
  const { args, options } = bridgeCommand(runtime, user);
  return cursor => new Promise((resolve, reject) => {
    const child = execFile(runtime.python, args, options, (error, stdout) => {
      if (error) return reject(profileError(reasons.get(error.code) ?? 'provider_error'));
      try {
        const raw = parseJSON(stdout);
        if (tag && tag !== raw.session_tag) throw profileError('session_required');
        tag = raw.session_tag;
        resolve(raw);
      } catch (error) {
        reject(profileError(error.code === 'session_required' ? error.code : 'invalid_page'));
      }
    });
    child.stdin?.on('error', error => { if (error.code !== 'EPIPE') reject(error); })
      .end(JSON.stringify({ cursor, session_tag: tag }));
  });
}

export async function readProfile(user, limit, next, pause = () => delay(3000)) {
  if (!/^[a-f0-9]{24}$/.test(user)) throw new Error('无效的作者 ID');
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error('--max-pages 需要 1 至 100 的整数');
  const records = new Map();
  const cursors = new Set();
  let cursor = '', count = 0, pages = 0;
  const result = reason => ({ author: user, records, count, pages, reason });
  while (pages < limit) {
    if (pages) await pause();
    let raw;
    try {
      raw = await next(cursor || undefined);
    } catch (error) {
      const reason = error?.code ?? error?.message;
      return result(stops.has(reason) ? reason : 'provider_error');
    }
    let page;
    try {
      page = parseProfilePage(raw, user);
    } catch {
      return result('invalid_page');
    }
    const { batch, hasMore, nextCursor } = page;
    pages++;
    if (!batch.count) return result('empty_page');
    const before = records.size;
    for (const [key, note] of batch.records) {
      if (!records.has(key)) records.set(key, note);
      else records.get(key).author_id ??= note.author_id;
    }
    count += batch.count;
    if (records.size === before || cursors.has(nextCursor)) return result('stalled');
    if (!hasMore) return result('end');
    if (!nextCursor.trim() || nextCursor.length > 4096 || /[\p{Cc}\p{Cf}]/u.test(nextCursor)) return result('unknown_next');
    cursors.add(nextCursor);
    cursor = nextCursor;
  }
  return result('page_limit');
}
