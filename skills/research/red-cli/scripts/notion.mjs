import { credentials } from './config.mjs';

const previewNotice = '仅保存了网页预览，正文或媒体可能不完整。';
const fullHeading = '完整原文';

async function jsonRequest(label, url, options) {
  const response = await fetch(url, { ...options, redirect: 'error', signal: AbortSignal.timeout(120000) });
  if (!response.ok) {
    await response.body?.cancel();
    const wait = response.headers.get('retry-after');
    throw Object.assign(new Error(`${label} HTTP ${response.status}${wait ? `，请在 ${wait} 秒后重试` : ''}`), { code: `HTTP_${response.status}` });
  }
  try {
    return await response.json();
  } catch {
    throw new Error(`${label} 返回异常，请先核对目标记录`);
  }
}

function notion(auth, route, body, method = body ? 'POST' : 'GET') {
  return jsonRequest('Notion', `https://api.notion.com/v1/${route}`, {
    method,
    headers: {
      Authorization: `Bearer ${auth.token}`,
      'Notion-Version': '2025-09-03',
      'Content-Type': 'application/json'
    },
    body: body && JSON.stringify(body)
  });
}

function cloudinary(auth, route, body) {
  const basic = Buffer.from(`${auth.key}:${auth.secret}`).toString('base64');
  return jsonRequest('Cloudinary', `https://api.cloudinary.com/v1_1/${auth.cloud}/${route}`, {
    method: body ? 'POST' : 'GET', headers: { Authorization: `Basic ${basic}` }, body
  });
}

export async function checkCloud(auth) {
  const result = await cloudinary(auth, 'ping');
  if (result.status !== 'ok') throw new Error('Cloudinary ping 返回异常');
}

export async function checkDatabase(auth) {
  const db = await notion(auth, `databases/${auth.database}`);
  const sources = db.data_sources || [];
  const source = auth.source ? sources.find(s => s.id.replaceAll('-', '') === auth.source)
    : sources.length === 1 && sources[0];
  if (!source) throw new Error('请检查数据库并设置对应的 NOTION_DATA_SOURCE_ID');
  const data = await notion(auth, `data_sources/${source.id}`);
  const title = Object.keys(data.properties).find(name => data.properties[name].type === 'title');
  if (!title || data.properties.URL?.type !== 'url') throw new Error('数据库需要标题属性及名为 URL 的网址属性');
  return { id: source.id, title };
}

async function isPreview(auth, pageId, id) {
  let cursor;
  let preview = false;
  do {
    const query = cursor ? `?start_cursor=${encodeURIComponent(cursor)}` : '';
    const result = await notion(auth, `blocks/${pageId}/children${query}`);
    for (const block of result.results) {
      const heading = block.heading_2?.rich_text?.[0]?.text;
      if (heading?.content === fullHeading && heading.link?.url === `https://www.xiaohongshu.com/explore/${id}`) return false;
      const text = block.paragraph?.rich_text?.map(part => part.plain_text ?? part.text?.content).join('');
      if (text === previewNotice) preview = true;
    }
    cursor = result.next_cursor;
  } while (cursor);
  return preview;
}

export async function findNotion(config, id) {
  const auth = credentials(config);
  config.source ??= await checkDatabase(auth);
  let cursor;
  do {
    const result = await notion(auth, `data_sources/${config.source.id}/query`, {
      filter: { property: 'URL', url: { contains: id } }, start_cursor: cursor
    });
    for (const page of result.results) {
      const previous = page.properties.URL?.url?.split(/[?#]/)[0].replace(/\/$/, '');
      if (previous && new RegExp(`^https?://(?:www\\.|m\\.)?xiaohongshu\\.com/(?:explore|discovery/item)/${id}$`, 'i').test(previous)) {
        const preview = config.completePreview && await isPreview(auth, page.id, id);
        return { location: page.url, pageId: page.id, preview };
      }
    }
    cursor = result.next_cursor;
  } while (cursor);
}

async function upload(auth, note, item) {
  const form = new FormData();
  form.set('file', item.url);
  form.set('public_id', `kpr-xhs-saver/${note.preview ? 'preview/' : ''}${note.id}/${item.name}`);
  form.set('overwrite', 'false');
  const asset = await cloudinary(auth, `${item.type}/upload`, form);
  if (!asset.secure_url?.startsWith('https://')) throw new Error(`Cloudinary 未返回 ${item.name} 的安全链接`);
  return { type: 'external', external: { url: asset.secure_url } };
}

function rich(content, url) {
  return { type: 'text', text: { content, link: url ? { url } : null } };
}

export async function saveNotion(config, note, found) {
  const auth = credentials(config);
  const source = config.source;
  const children = [{ type: 'paragraph', paragraph: { rich_text: [
    rich('原文', note.shareURL || note.url), rich(' · '), rich(note.author, note.authorURL)
  ] } }];
  if (note.preview) children.push({ type: 'paragraph', paragraph: { rich_text: [rich(previewNotice)] } });
  if (found) children.unshift({ type: 'heading_2', heading_2: { rich_text: [
    rich(fullHeading, note.url), rich(` · ${[...note.title].slice(0, 1000).join('')}`)
  ] } });
  for (const [part] of note.description.matchAll(/[\s\S]{1,1000}/gu)) {
    children.push({ type: 'paragraph', paragraph: { rich_text: [rich(part)] } });
  }
  if (children.length + note.media.length > 100) throw new Error('超出单页创建上限，请先保存本地版本');
  let cover;
  for (const item of note.media) {
    const asset = await upload(auth, note, item);
    if (item.type === 'image') cover ??= asset;
    children.push({ type: item.type, [item.type]: asset });
  }
  if (found) {
    // Recheck after uploads. Append the marker and content together so a retry can detect a lost response.
    if (!await isPreview(auth, found.pageId, note.id)) throw new Error('预览已变更，请核对原页面');
    const result = await notion(auth, `blocks/${found.pageId}/children`, { children }, 'PATCH');
    if (result.results?.length !== children.length) throw new Error('补全结果待确认，请核对原页面');
    return { status: 'completed', location: found.location };
  }
  const page = await notion(auth, 'pages', {
    parent: { type: 'data_source_id', data_source_id: source.id },
    properties: {
      [source.title]: { title: [rich([...note.title].slice(0, 1000).join(''))] },
      URL: { url: note.url }
    },
    icon: { type: 'emoji', emoji: '📕' }, cover, children
  });
  if (!page.url) throw new Error('未收到页面地址，请先查询数据库确认');
  return { status: 'saved', location: page.url };
}
