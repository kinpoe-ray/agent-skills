const notePath = /^\/(?:explore|discovery\/item)\/([a-z0-9][a-z0-9_-]{0,63})\/?$/i;
const domains = ['xiaohongshu.com', 'xhslink.com'];
const cdns = ['xhscdn.com', 'xiaohongshu.com', 'xhs.cn'];
const mobileAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const desktopAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

function checkedURL(value, allowed) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.port || url.username || url.password ||
      !allowed.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) {
    throw new Error('链接或跳转地址不属于支持的小红书域名');
  }
  url.protocol = 'https:';
  url.hash = '';
  return url;
}

export function noteId(url) {
  if (!['xiaohongshu.com', 'www.xiaohongshu.com', 'm.xiaohongshu.com'].includes(url.hostname)) return;
  return url.pathname.match(notePath)?.[1];
}

export function extract(text) {
  const links = new Map();
  let count = 0;
  for (const [match] of text.matchAll(/https?:\/\/[a-z0-9._~:/?#@!$&*+,%=\-]+/gi)) {
    let url;
    try {
      url = checkedURL(match.replace(/[.,!]+$/, ''), domains);
    } catch {
      continue;
    }
    const id = noteId(url);
    if (!id && !(url.hostname === 'xhslink.com' && /^\/(?:o\/)?[\w-]+\/?$/.test(url.pathname))) continue;
    count++;
    const key = id || url.origin + url.pathname;
    if (!links.has(key) || url.searchParams.has('xsec_token')) links.set(key, url);
  }
  if (!links.size) throw new Error('未找到小红书笔记链接，请粘贴完整分享文案');
  return { count, urls: [...links.values()] };
}

async function request(input, media = false) {
  let url = checkedURL(input, media ? cdns : domains);
  for (let n = 0; n <= 5; n++) {
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(media ? 180000 : 25000),
      headers: {
        'User-Agent': media || url.pathname.startsWith('/explore/') ? desktopAgent : mobileAgent,
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Referer: 'https://www.xiaohongshu.com/'
      }
    });
    if (response.ok) return { response, url };
    await response.body?.cancel();
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) throw new Error(`小红书 HTTP ${response.status}`);
    url = checkedURL(new URL(location, url), media ? cdns : domains);
  }
  throw new Error('小红书链接跳转次数过多');
}

function decode(text) {
  const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" };
  return text.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, key) => entities[key]);
}

function fromMeta(html) {
  const fields = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = tag.match(/\bproperty=["']og:(title|description|image|video)["']/i)?.[1];
    const content = tag.match(/\bcontent=(["'])(.*?)\1/is)?.[2];
    if (name && content) (fields[name] ??= []).push(decode(content));
  }
  if (!fields.title || !fields.description || !fields.image || /登录|安全验证|访问受限|小红书 - 你的生活/.test(fields.title[0])) {
    throw new Error('页面缺少笔记正文，请检查分享链接或登录状态');
  }
  return { title: fields.title[0], desc: fields.description[0], imageList: fields.image.map(url => ({ url })),
    video: fields.video && { url: fields.video[0] }, preview: true };
}

function fromHTML(html, id) {
  const match = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script\s*>/i);
  if (!match) return fromMeta(html);
  // Replace JS literals only outside quoted strings. Never execute page code.
  const json = match[1].trim().replace(/;$/, '').replace(/"(?:[^"\\]|\\.)*"|\bundefined\b/g,
    token => token === 'undefined' ? 'null' : token);
  let state;
  try {
    const initial = JSON.parse(json);
    state = initial.note ?? { note: initial.noteData?.data?.noteData };
  } catch {
    return fromMeta(html);
  }
  const map = state?.noteDetailMap || {};
  const note = map[id]?.note || [state?.note, state?.firstNote, ...Object.values(map).map(item => item?.note)]
    .find(item => item?.noteId === id) || state?.note || state?.firstNote;
  if (!note || (note.noteId && note.noteId !== id)) throw new Error('页面中没有匹配该 ID 的笔记');
  return note;
}

function mediaURL(value) {
  if (!value) throw new Error('缺少媒体地址，请重新获取分享链接');
  return checkedURL(value.startsWith('//') ? `https:${value}` : value, cdns).href;
}

export function parseNote(input, html) {
  const url = checkedURL(input, domains);
  const id = noteId(url);
  if (!id) throw new Error('请提供跳转后的完整笔记链接');
  const raw = fromHTML(html, id);
  const description = String(raw.desc || '').trim();
  const title = String(raw.title || description.split('\n')[0].slice(0, 60) || `小红书笔记 ${id}`).trim();
  const media = (raw.imageList || []).map((image, i) => ({
    type: 'image', name: `image-${String(i + 1).padStart(2, '0')}`,
    url: mediaURL(image.urlDefault || image.url || image.infoList?.[0]?.url)
  }));
  if (raw.video?.media?.stream || raw.video?.url || raw.type === 'video') {
    const stream = raw.video?.media?.stream;
    const video = stream?.h264?.[0]?.masterUrl || stream?.h265?.[0]?.masterUrl || raw.video?.url;
    media.push({ type: 'video', name: 'video', url: mediaURL(video) });
  }
  if (!description && !media.length) throw new Error('笔记内容为空');
  return {
    id, title, description, media, preview: Boolean(raw.preview),
    url: `https://www.xiaohongshu.com/explore/${id}`,
    author: raw.user?.nickname || raw.user?.nickName || '未知作者',
    authorURL: raw.user?.userId && `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(raw.user.userId)}`,
    tags: (raw.tagList || []).map(tag => tag.name).filter(Boolean),
    published: raw.time ? new Date(raw.time).toISOString() : null,
    saved: new Date().toISOString()
  };
}

export async function fetchNote(input) {
  const { response, url } = await request(input);
  if (!noteId(url) || (noteId(input) && noteId(input) !== noteId(url))) {
    await response.body?.cancel();
    throw new Error('页面跳转至登录、验证页或其他笔记，请检查分享链接或导入已打开的网页');
  }
  const note = parseNote(url, await response.text());
  // Share links can remain accessible when a bare canonical URL needs sign-in.
  if (input.hostname === 'xhslink.com') note.shareURL = input.origin + input.pathname;
  return note;
}

export async function download(item) {
  const { response } = await request(item.url, true);
  const mime = response.headers.get('content-type')?.split(';')[0].trim();
  const extensions = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif',
    'image/avif': 'avif', 'image/heic': 'heic', 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm' };
  if (!extensions[mime] || !mime.startsWith(`${item.type}/`) || !response.body) {
    await response.body?.cancel();
    throw new Error(`${item.name} 返回的媒体格式无效`);
  }
  return { body: response.body, filename: `${item.name}.${extensions[mime]}` };
}
