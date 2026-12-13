const notePath = /^\/(?:explore|discovery\/item)\/([a-z0-9][a-z0-9_-]{0,63})\/?$/i;
const domains = ['xiaohongshu.com', 'xhslink.com', 'xhslink.cn'];
// The iOS app copies xhslink.cn, other versions xhslink.com. Either may lead to a note or to a profile.
export const shortHosts = ['xhslink.com', 'xhslink.cn'];
export const shortPath = /^\/(?:o\/)?[\w-]+\/?$/;
const cdns = ['xhscdn.com', 'xiaohongshu.com', 'xhs.cn'];
const mobileAgent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const desktopAgent = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

// Sign-in, the security check and the "missing" page all answer 200 while carrying no note.
const walls = {
  login: ['LOGIN_REQUIRED', '需要登录：小红书把未登录访问转到了登录页。red-cli 不会自动登录，也不会使用已有账号；请提供 App 里重新分享的笔记链接，或把已打开的笔记网页保存后用 --html 导入'],
  'website-login': ['VERIFICATION_REQUIRED', '需要安全验证：小红书要求这次访问先通过验证。red-cli 不会尝试绕过；请稍后改用 App 里重新分享的链接，或用 --html 导入已打开的网页'],
  404: ['NOT_FOUND', '笔记不存在或分享链接已失效：不带 xsec_token 的笔记网址也会显示为 404。请在 App 里重新分享这条笔记']
};
const wall = url => {
  const key = url.pathname.match(/^\/([^/]+)/)?.[1];
  return Object.hasOwn(walls, key) && walls[key];
};
const stop = (code, message) => Object.assign(new Error(message), { code });
export const accessBlocked = error => ['LOGIN_REQUIRED', 'VERIFICATION_REQUIRED', 'ACCESS_LIMITED'].includes(error.code);

export function checkedURL(value, allowed) {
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
    if (!id && !(shortHosts.includes(url.hostname) && shortPath.test(url.pathname))) continue;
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
    // Without an account the desktop site answers every page with sign-in; only the mobile pages carry notes.
    const response = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(media ? 180000 : 25000),
      headers: {
        'User-Agent': media ? desktopAgent : mobileAgent,
        'Accept-Language': 'zh-CN,zh;q=0.9',
        Referer: 'https://www.xiaohongshu.com/'
      }
    });
    if (response.ok) return { response, url };
    await response.body?.cancel();
    if (response.status === 401) throw stop('LOGIN_REQUIRED', '需要登录，red-cli 不会自动登录或使用已有账号');
    if ([403, 429].includes(response.status)) throw stop('ACCESS_LIMITED', `访问受限（HTTP ${response.status}），已停止请求`);
    const location = response.headers.get('location');
    if (response.status < 300 || response.status >= 400 || !location) throw new Error(`小红书 HTTP ${response.status}`);
    url = checkedURL(new URL(location, url), media ? cdns : domains);
    // Do not even load a page that cannot hold a note.
    const blocked = wall(url);
    if (blocked) throw stop(...blocked);
  }
  throw new Error('小红书链接跳转次数过多');
}

function decode(text) {
  const entities = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', '#39': "'" };
  return text.replace(/&(amp|quot|apos|lt|gt|#39);/g, (_, key) => entities[key]);
}

function checkPageTitle(value) {
  const title = value?.trim().replace(/^小红书\s*[-·|]\s*|\s*[-·|]\s*小红书$/g, '');
  if (['登录', '登录小红书', '登录后查看'].includes(title)) throw stop(...walls.login);
  if (['安全验证', '滑动验证'].includes(title)) throw stop(...walls['website-login']);
  if (title === '访问受限') throw stop('ACCESS_LIMITED', '访问受限，已停止请求');
}

function fromMeta(html) {
  const fields = {};
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const name = tag.match(/\bproperty=["']og:(title|description|image|video)["']/i)?.[1];
    const content = tag.match(/\bcontent=(["'])(.*?)\1/is)?.[2];
    if (name && content) (fields[name.toLowerCase()] ??= []).push(decode(content));
  }
  for (const value of fields.title ?? []) checkPageTitle(value);
  if (!fields.title || !fields.description || !fields.image || /登录|安全验证|访问受限|小红书 - 你的生活/.test(fields.title[0])) {
    throw stop('NO_NOTE', '页面缺少笔记正文，请检查分享链接或登录状态');
  }
  return { title: fields.title[0], desc: fields.description[0], imageList: fields.image.map(url => ({ url })),
    video: fields.video && { url: fields.video[0] }, preview: true };
}

function fromHTML(html, id) {
  const title = html.match(/<title\b[^>]*>\s*([^<]*)<\/title>/i)?.[1]?.trim();
  checkPageTitle(title);
  const match = html.match(/window\.__INITIAL_STATE__\s*=\s*([\s\S]*?)<\/script\s*>/i);
  if (!match) return fromMeta(html);
  // Replace JS literals only outside quoted strings. Never execute page code.
  const json = match[1].trim().replace(/;$/, '').replace(/"(?:[^"\\]|\\.)*"|\bundefined\b/g,
    token => token === 'undefined' ? 'null' : token);
  let state;
  try {
    const initial = JSON.parse(json);
    // The desktop page keeps a map of notes; the mobile one wraps a single note, sometimes as a JSON string.
    const shared = initial.noteData?.data?.noteData;
    state = initial.note ?? { note: typeof shared === 'string' ? JSON.parse(shared) : shared };
  } catch {
    return fromMeta(html);
  }
  const map = state?.noteDetailMap || {};
  const note = map[id]?.note || [state?.note, state?.firstNote, ...Object.values(map).map(item => item?.note)]
    .find(item => item?.noteId === id) || state?.note || state?.firstNote;
  if (!note || (note.noteId && note.noteId !== id)) {
    throw stop('NO_NOTE', '页面没有返回这条笔记的内容：可能需要登录、仅粉丝可见、正在审核或已删除');
  }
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
    id, verifiedId: raw.noteId === id, title, description, media, preview: Boolean(raw.preview),
    url: `https://www.xiaohongshu.com/explore/${id}`,
    author: raw.user?.nickname || raw.user?.nickName || '未知作者',
    authorId: typeof raw.user?.userId === 'string' && /^[a-f0-9]{24}$/.test(raw.user.userId) ? raw.user.userId : undefined,
    authorURL: raw.user?.userId && `https://www.xiaohongshu.com/user/profile/${encodeURIComponent(raw.user.userId)}`,
    tags: (raw.tagList || []).map(tag => tag.name).filter(Boolean),
    published: raw.time ? new Date(raw.time).toISOString() : null,
    saved: new Date().toISOString()
  };
}

export async function fetchNote(input) {
  input = checkedURL(input, domains);
  const { response, url } = await request(input);
  const refused = async (code, message) => {
    await response.body?.cancel();
    return stop(code, message);
  };
  if (wall(url)) throw await refused(...wall(url));
  // A share link may point at a profile. Never read that as one note, and never list it without sign-in.
  if (/^\/user\/profile\//.test(url.pathname)) {
    throw await refused('NOT_A_NOTE', '这是作者主页的分享链接，不是单篇笔记。red-cli 不会展开主页，请提供单篇分享链接或 JSON 清单');
  }
  if (url.pathname === '/') throw await refused('NOT_FOUND', '分享链接已失效：小红书把它导向了首页。请在 App 里重新分享这条笔记');
  const id = noteId(url);
  if (!id || (noteId(input) && noteId(input) !== id)) {
    throw await refused('OTHER_NOTE', '页面跳转至登录、验证页或其他笔记，请检查分享链接或导入已打开的网页');
  }
  const note = parseNote(url, await response.text());
  // A short link has no query string and stays usable when a bare note address asks for sign-in.
  if (shortHosts.includes(input.hostname)) note.shareURL = input.origin + input.pathname;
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
