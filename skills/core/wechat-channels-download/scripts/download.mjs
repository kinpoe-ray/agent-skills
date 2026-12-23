#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { spawnSync } from 'node:child_process';

const fail = (code, detail) => {
  const error = new Error(`${code}: ${detail}`);
  error.code = code;
  throw error;
};
const isAuthError = error => error?.code === 'AUTH_REQUIRED';
const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('node download.mjs <https://weixin.qq.com/sph/id> --out <directory>');
  process.exit(0);
}

function cookie() {
  if (process.env.YUANBAO_COOKIE?.trim()) return process.env.YUANBAO_COOKIE.trim();
  let file = process.env.YUANBAO_COOKIE_FILE;
  // The pre-rename directory stays readable so existing local credentials keep working.
  const config = ['wechat-channels-download', 'wechat-channel-download']
    .map(dir => path.join(os.homedir(), '.config', dir, 'config.json')).find(candidate => fs.existsSync(candidate));
  if (!file && config) file = JSON.parse(fs.readFileSync(config, 'utf8')).cookieFile;
  file ||= path.join(os.homedir(), '.yuanbao_cookie.txt');
  if (!fs.existsSync(file)) fail('AUTH_REQUIRED', '请配置本机元宝 Cookie 文件。');
  const value = fs.readFileSync(file, 'utf8').trim();
  if (!value || /[\r\n]/.test(value)) fail('AUTH_REQUIRED', 'Cookie 文件应只含一行请求 Cookie 值。');
  return value;
}

const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36';
async function post(url, body, headers = {}) {
  let response;
  try {
    response = await fetch(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': ua, ...headers },
      body: JSON.stringify(body),
    });
  } catch { fail('NETWORK_ERROR', '接口连接失败或超时；未输出凭据或请求地址。'); }
  if ([401, 403].includes(response.status)) fail('AUTH_REQUIRED', `HTTP ${response.status}`);
  if (!response.ok) fail('HTTP_ERROR', `HTTP ${response.status}`);
  try { return await response.json(); } catch { fail('API_FORMAT', '接口未返回 JSON。'); }
}

async function resolveHosted(source) {
  const endpoint = 'https://v.mtotech.com/api/resolve';
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { 'content-type': 'application/json', accept: 'application/json', 'user-agent': ua },
      body: JSON.stringify({ url: source }),
    });
  } catch { fail('FALLBACK_NETWORK_ERROR', '第三方解析服务连接失败或超时。'); }
  if (!response.ok) fail('FALLBACK_ERROR', `第三方解析服务 HTTP ${response.status}`);
  let payload;
  try { payload = await response.json(); } catch { fail('FALLBACK_FORMAT', '第三方解析服务未返回 JSON。'); }
  const data = payload?.data || {};
  const raw = data.h264_url || data.h265_url;
  if (!payload?.ok || !raw) fail('FALLBACK_NO_VIDEO', '第三方解析服务未返回视频流。');
  let url;
  try { url = new URL(raw); } catch { fail('FALLBACK_FORMAT', '第三方解析服务返回了无效视频地址。'); }
  if (url.protocol !== 'https:' || url.username || url.password || url.hostname !== 'finder.video.qq.com')
    fail('FALLBACK_FORMAT', '第三方解析服务返回了非腾讯 CDN 地址。');
  return {
    url,
    title: String(data.description || '').replace(/<[^>]*>/g, '').trim(),
    author: String(data.author || ''),
    resolution: 'third-party',
  };
}

async function main() {
  if (args.length !== 3 || args[1] !== '--out' || !args[2]) fail('USAGE', '需要分享链接及 --out 输出目录。');
  let share;
  try { share = new URL(args[0]); } catch { fail('INVALID_URL', '需要视频号分享链接。'); }
  if (share.origin !== 'https://weixin.qq.com' || !/^\/sph\/[A-Za-z0-9]+\/?$/.test(share.pathname) || share.username || share.password)
    fail('INVALID_URL', '仅接受 https://weixin.qq.com/sph/<id>。');
  const source = share.origin + share.pathname;
  const out = path.resolve(args[2]);
  const file = path.join(out, 'video.mp4');
  const part = file + '.part';
  const metadataPath = path.join(out, 'metadata.json');
  if ([file, part, metadataPath].some(p => fs.existsSync(p))) fail('OUTPUT_EXISTS', '目标已有文件，请换一个输出目录。');
  const probeVersion = spawnSync('ffprobe', ['-version'], { encoding: 'utf8', windowsHide: true });
  if (probeVersion.status !== 0) fail('DEPENDENCY', 'ffprobe 不在 PATH，先安装或配置 FFmpeg。');

  let resolution;
  try {
    const credential = cookie();
    console.error('[1/3] 元宝解析分享链接');
    const parsed = await post('https://yuanbao.tencent.com/api/weixin/get_parse_result',
      { type: 'video_channel_url', url: source, scene: 1 },
      { cookie: credential, origin: 'https://yuanbao.tencent.com', referer: 'https://yuanbao.tencent.com/' });
    const data = parsed.data || {};
    if (!data.wx_export_id) fail('PARSE_UNAVAILABLE', '未获取播放票据；可能是登录、链接或接口问题。');
    let exportId = data.wx_export_id, generalToken = '';
    try {
      const playable = new URL(data.playable_url);
      exportId = playable.searchParams.get('eid') || exportId;
      generalToken = playable.searchParams.get('token') || '';
    } catch { /* Some responses only provide the export ID. */ }
    const referer = new URL('https://channels.weixin.qq.com/finder-preview/pages/feed');
    for (const [key, value] of Object.entries({ entry_card_type: '48', comment_scene: '39', appid: '0', entry_scene: '0', token: generalToken, eid: exportId })) referer.searchParams.set(key, value);
    console.error('[2/3] 获取视频信息');
    const feed = await post('https://channels.weixin.qq.com/finder-preview/api/feed/get_feed_info',
      { baseReq: { generalToken }, exportId },
      { origin: 'https://channels.weixin.qq.com', referer: referer.href });
    if (Number(feed.errCode || 0) !== 0) fail('FEED_UNAVAILABLE', `接口错误码 ${Number(feed.errCode)}`);
    const detail = feed.data?.errMsg;
    if (detail && (Number(detail.type || 0) !== 0 || detail.title || detail.content)) fail('FEED_UNAVAILABLE', '平台未允许播放该内容。');
    const info = feed.data?.feedInfo || {};
    const raw = info.h264VideoInfo?.videoUrl || info.h265VideoInfo?.videoUrl || info.videoUrl;
    if (!raw) fail('NO_VIDEO', '未返回视频流。');
    let url;
    try { url = new URL(raw); } catch { try { url = new URL(decodeURIComponent(raw)); } catch { fail('API_FORMAT', '无效视频地址。'); } }
    if (url.protocol !== 'https:' || url.username || url.password) fail('API_FORMAT', '视频地址必须是 HTTPS。');
    url.searchParams.delete('X-snsvideoflag');
    resolution = {
      url,
      title: String(info.description || '').replace(/<[^>]*>/g, '').trim(),
      author: String((info.authorInfo || feed.data?.authorInfo || {}).nickname || ''),
      resolution: 'yuanbao',
    };
  } catch (error) {
    if (!isAuthError(error)) throw error;
    console.error(`[元宝] ${error.message}；改用第三方解析（只发送分享链接）`);
    resolution = await resolveHosted(source);
  }

  fs.mkdirSync(out, { recursive: true });
  console.error('[3/3] 下载与媒体校验');
  let response;
  try { response = await fetch(resolution.url, { signal: AbortSignal.timeout(600000), redirect: 'error' }); }
  catch { fail('DOWNLOAD_ERROR', '视频连接失败或发生重定向，请重新解析。'); }
  if (!response.ok || !response.body) fail('DOWNLOAD_ERROR', `HTTP ${response.status}`);
  try { await pipeline(Readable.fromWeb(response.body), fs.createWriteStream(part, { flags: 'wx' })); }
  catch { fail('DOWNLOAD_ERROR', '传输未完成；如有 .part 文件请保留排查。'); }
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,codec_name,width,height,r_frame_rate', '-of', 'json', part], { encoding: 'utf8', windowsHide: true });
  let media;
  try { media = JSON.parse(probe.stdout); } catch { fail('INVALID_MEDIA', '无法解析媒体，保留 .part。'); }
  const video = media.streams?.find(s => s.codec_type === 'video');
  if (probe.status !== 0 || !video || !(Number(media.format?.duration) > 0)) fail('INVALID_MEDIA', '视频轨或时长不正常，保留 .part。');
  const result = {
    source, title: resolution.title, author: resolution.author,
    durationSeconds: Number(media.format.duration), width: video.width, height: video.height,
    frameRate: video.r_frame_rate, codec: video.codec_name, bytes: fs.statSync(part).size,
    resolution: resolution.resolution, downloadedAt: new Date().toISOString(), file: 'video.mp4',
  };
  // Link then unlink atomically refuses to overwrite a file created by another process.
  fs.linkSync(part, file);
  fs.unlinkSync(part);
  fs.writeFileSync(metadataPath, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ ...result, file }, null, 2));
}
main().catch(error => { console.error(error.message?.match(/^[A-Z_]+:/) ? error.message : 'LOCAL_ERROR: 本地配置或文件操作失败，请检查路径和权限。'); process.exitCode = 1; });
