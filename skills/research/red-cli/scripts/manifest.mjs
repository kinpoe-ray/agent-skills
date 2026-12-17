import { checkedURL, noteId, shortHosts, shortPath } from './note.mjs';

function id(value, label) {
  if (typeof value !== 'string' || !/^[a-f0-9]{24}$/.test(value)) throw new Error(`无效的${label} ID`);
  return value;
}

export function profileId(value) {
  const match = /^https:\/\/(?:www\.)?xiaohongshu\.com\/user\/profile\/([a-f0-9]{24})\/?(?:[?#].*)?$/.exec(value);
  return id(match?.[1] ?? value, '作者（请提供 ID 或完整主页，不展开短链）');
}

export function parseJSON(text) {
  try {
    return JSON.parse(text.trimStart());
  } catch {
    // JSON parser errors can include fragments of private query strings.
    throw new Error('清单不是有效的 UTF-8 JSON');
  }
}

function consistent(label, ...values) {
  const ids = new Set(values.filter(value => value != null).map(value => id(value, label)));
  if (ids.size > 1) throw new Error(`${label} ID 不一致`);
  return ids.values().next().value;
}

function title(value) {
  if (typeof value !== 'string' || /https?:\/\/|[?&][^\s=]+\s*=|(?:cookie|authorization|token|cursor|web_session|\ba1|webId)\s*[:=]|\bbearer\s+/i.test(value)) return '';
  return value.replace(/[\p{Cc}\p{Cf}]/gu, ' ').slice(0, 256);
}

// Accept previously exported lists, never treating failed responses as empty inventories.
function failed(data) {
  return !data || data.error || data.ok === false || data.success === false || (data.code != null && data.code !== 0);
}

function unwrap(data) {
  if (Array.isArray(data)) return { notes: data };
  if (data?.ok !== undefined || data?.schema_version !== undefined) {
    if (failed(data) || data.ok !== true || data.schema_version !== '1') throw new Error('查询失败或 CLI 输出版本不支持');
    data = data.data;
  }
  if (failed(data) ||
      (data.version !== undefined && data.version !== 1) || (data.source !== undefined && data.source !== 'xiaohongshu')) {
    throw new Error('查询失败或清单版本不支持');
  }
  return data;
}

export function readManifest(input, user) {
  const data = unwrap(input);
  const notes = data.notes ?? data.note_list;
  if (!Array.isArray(notes)) throw new Error('需要 user-posts JSON 或 v1 小红书清单（notes 数组）');
  const author = consistent('清单作者', user, data.expected_author_id, data.author_id, data.user_id, data.userId);
  const records = new Map();
  for (const [index, note] of notes.entries()) {
    const label = `第 ${index + 1} 条`;
    if (note?.note_card != null && note.noteCard != null) throw new Error(`${label}有两份笔记卡片，无法核对`);
    const card = note?.note_card ?? note?.noteCard ?? note;
    const key = consistent(`${label}笔记`, note?.note_id, note?.id, note?.noteId, card?.id, card?.note_id, card?.noteId);
    if (!key) throw new Error(`${label}缺少笔记 ID`);
    const previous = records.get(key);
    const canonical = `https://www.xiaohongshu.com/explore/${key}`;
    let link = new URL(canonical);
    let pathAuthor;
    const urls = new Set([note.url, note.webUrl, card.url, card.webUrl]);
    for (const value of urls) {
      if (value == null) continue;
      try {
        const url = checkedURL(value, ['www.xiaohongshu.com', 'xiaohongshu.com']);
        const match = /^\/user\/profile\/([a-f0-9]{24})\/([a-f0-9]{24})\/?$/.exec(url.pathname);
        if (match && ['xiaohongshu.com', 'www.xiaohongshu.com'].includes(url.hostname)) {
          if (pathAuthor && pathAuthor !== match[1]) throw new Error();
          pathAuthor = match[1];
          url.pathname = `/explore/${match[2]}`;
        }
        if (noteId(url) !== key) throw new Error();
        if (url.searchParams.has('xsec_token')) link = url;
      } catch {
        throw new Error(`${label}链接无效或与笔记 ID 不符`);
      }
    }
    // A short link carries no query string, so a saved list may keep it for later logged-out reading.
    if (note.share != null && !link.search) {
      try {
        link = checkedURL(note.share, shortHosts);
        if (!shortHosts.includes(link.hostname) || !shortPath.test(link.pathname) || link.search || link.hash) throw new Error();
      } catch {
        throw new Error(`${label}短链无效`);
      }
    }
    const owner = consistent(`${label}作者`, previous?.author_id, pathAuthor,
      note.author_id, note.user_id, note.userId, note.user?.user_id, note.user?.userId,
      card.author_id, card.user_id, card.userId, card.user?.user_id, card.user?.userId);
    consistent(`${label}作者`, author, owner);
    if (previous) {
      if (link.search || (!previous.link.search && shortHosts.includes(link.hostname))) previous.link = link;
      previous.author_id = owner;
      continue;
    }
    records.set(key, {
      note_id: key, author_id: owner, title: title(card.display_title ?? card.displayTitle ?? card.title),
      type: ['normal', 'image', 'video'].includes(card.type) ? card.type : undefined, url: canonical, link
    });
  }
  return { records, author, count: notes.length };
}

export function selectNotes({ records, author }, ids, dryRun = false) {
  if (!records.size) throw new Error('没有可保存的笔记');
  const selected = new Map();
  for (const key of ids ?? records.keys()) {
    const note = records.get(id(key, '笔记'));
    if (!note) throw new Error(`清单不含笔记 ${key}`);
    const expected = note.author_id ?? author;
    if (!expected && !dryRun) throw new Error(`笔记 ${key} 缺少预期作者，请先核对并指定 --user`);
    selected.set(key, { link: note.link, expected });
  }
  return selected;
}

export function linkState(link) {
  if (shortHosts.includes(link.hostname)) return 'short';
  return link.searchParams.has('xsec_token') ? 'full' : 'canonical';
}

export function precheckLines(entries) {
  const groups = { full: [], canonical: [], short: [] };
  const suffix = { full: '已提供完整链接', canonical: '仅规范网址，可能需补链' };
  const lines = entries.map(({ id, url }) => {
    const state = linkState(url);
    groups[state].push(id ?? url.origin + url.pathname);
    // The query string is never printed; the suffix only says that a token exists.
    const text = state === 'short' ? (id ? `清单短链，预期笔记 ${id}` : '短链，离线无法判断是否为笔记；保存时展开') : suffix[state];
    return `${url.origin}${url.pathname} （${text}）`;
  });
  const names = group => group.length ? group.join('、') : '无';
  lines.push(`链接预检（离线）：已提供完整链接 ${groups.full.length}，仅规范网址，可能需补链 ${groups.canonical.length}，短链待展开 ${groups.short.length}。未检查链接是否仍有效。`);
  lines.push(`可能需补链：${names(groups.canonical)}`);
  if (groups.short.length) lines.push(`短链待展开：${names(groups.short)}`);
  return lines;
}

export function attachLinks(selected, urls) {
  for (const url of urls) {
    const record = selected.get(noteId(url));
    if (record && url.searchParams.has('xsec_token')) record.link = url;
  }
  return selected;
}

export function authorConflict(found, expected) {
  return found?.authorId !== undefined && (!found.authorId || (expected !== undefined && expected !== found.authorId));
}

export function inventory({ records, author, count, repeats = 0, pages, reason, failures, unread }, lookup) {
  // A requested profile isn't evidence of authorship. Only the saved page supplies Markdown author_id.
  const counts = lookup ? { new: 0, preview: 0, existing: 0, conflict: 0 } : undefined;
  const notes = [...records.values()].map(({ link, ...note }) => {
    if (shortHosts.includes(link?.hostname)) note.share = link.origin + link.pathname;
    if (lookup) {
      const found = lookup(note.note_id);
      note.archive = !found ? 'new' : found.preview ? 'preview' : 'existing';
      if (authorConflict(found, note.author_id ?? author)) note.archive = 'conflict';
      counts[note.archive]++;
    }
    return note;
  });
  return {
    version: 1, source: 'xiaohongshu', expected_author_id: author, complete: reason === 'end',
    stop_reason: reason ?? (count ? 'import_unverified' : 'empty_page'), pages, count: notes.length,
    duplicates: repeats + count - notes.length, archive_counts: counts, ...(failures?.length ? { failures } : {}),
    ...(unread ? { unread } : {}), notes
  };
}

const scan = ({ records, complete, stop_reason, pages }) =>
  ({ count: records.size, complete, stop_reason: stop_reason ?? null, pages: pages ?? null });

export function diffNotes({ previous, current }, lookup, deferred) {
  const currentIds = new Set(current.records.keys());
  const diff = {
    previous: previous && scan(previous), current: scan(current), existing: 0, preview: [], conflict: [], deferred: [],
    unseen: previous ? [...previous.records.keys()].filter(key => !currentIds.has(key)) : []
  };
  const records = new Map();
  for (const { note_id, archive } of inventory(current, lookup).notes) {
    if (archive === 'conflict') diff.conflict.push(note_id);
    else if (archive === 'preview') diff.preview.push(note_id);
    else if (archive === 'existing') diff.existing++;
    else if (deferred.has(note_id)) diff.deferred.push(note_id);
    else records.set(note_id, current.records.get(note_id));
  }
  return { ...inventory({ records, author: current.author, count: records.size, pages: current.pages,
    reason: current.complete ? 'end' : current.stop_reason }, lookup), diff };
}
