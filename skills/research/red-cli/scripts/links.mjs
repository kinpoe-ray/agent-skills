import { setTimeout as delay } from 'node:timers/promises';
import { accessBlocked, extract, fetchNote } from './note.mjs';

const reasons = {
  LOGIN_REQUIRED: 'login_required', VERIFICATION_REQUIRED: 'verification_required', NOT_FOUND: 'not_found',
  NOT_A_NOTE: 'not_a_note', NO_NOTE: 'no_note', ACCESS_LIMITED: 'access_limited'
};
export const failureText = {
  login_required: '需要登录', verification_required: '需要安全验证', not_found: '笔记不存在或分享链接已失效',
  not_a_note: '是作者主页而不是单篇笔记', no_note: '页面没有返回笔记内容', author_mismatch: '页面作者 ID 缺失或与 --user 不符',
  access_limited: '访问受限，已停止请求', read_failed: '读取失败'
};

// Logged-out reading of the notes a user chose by pasting share links. This is never a profile listing.
export async function readLinks(text, user, pause = () => delay(3000)) {
  const { count, urls } = extract(text);
  const notes = [], failures = [], links = new Map();
  for (const [index, url] of urls.entries()) {
    if (index) await pause();
    const shown = url.origin + url.pathname;
    try {
      const note = await fetchNote(url);
      // An explicit author must be confirmed by the page; a missing author ID proves nothing either way.
      if (!/^[a-f0-9]{24}$/.test(note.id)) {
        failures.push({ index: index + 1, url: shown, reason: 'no_note' });
      } else if (user && note.authorId !== user) {
        failures.push({ index: index + 1, url: shown, reason: 'author_mismatch' });
      } else {
        notes.push({ id: note.id, author_id: note.authorId, title: note.title, url: note.url, share: note.shareURL,
          type: note.media.some(item => item.type === 'video') ? 'video' : 'normal' });
        if (!links.has(note.id) || url.searchParams.has('xsec_token')) links.set(note.id, url);
      }
    } catch (error) {
      // Page and network errors may quote private query strings: keep only their category.
      const reason = Object.hasOwn(reasons, error.code) ? reasons[error.code] : 'read_failed';
      failures.push({ index: index + 1, url: shown, reason });
      // Sign-in or a security check ends the run; links after it are reported as unread.
      if (accessBlocked(error)) {
        return { count, notes, failures, unread: urls.length - index - 1, links };
      }
    }
  }
  return { count, notes, failures, unread: 0, links };
}
