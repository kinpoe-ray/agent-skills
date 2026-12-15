import childProcess from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const sources = [
  { page: 'red-app', buttons: ['用Agent创作'], names: ['minitool-zip-builder', 'redapp-cli'] },
  { page: 'skill-hub', buttons: ['上传Skill', '通过对话上传'], names: ['redskillhub-upload'] }
];
const cdn = /^https:\/\/(?:fe-static\.xhscdn\.com\/minitool|fe-video-qc\.xhscdn\.com\/fe-platform-file)\/(?:[a-zA-Z0-9-]+\/)*[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/;
const limit = 16 * 1024 * 1024;

// Ego runs these two functions in separate Node processes. Only the generated name,
// fixed selectors, URL pattern and verified numeric space ID enter the scripts.
async function observe(name, sources, pattern) {
  const before = await listTaskSpaces();
  if (before.some(space => space.name === name)) return;
  const task = await taskSpace(name);
  if (task.name !== name || task.ownership !== 'agent' || !Number.isSafeInteger(task.spaceId) ||
      before.some(space => space.id === task.spaceId)) return;
  console.log(name + ' open ' + task.spaceId);
  const p = task.page('p1');
  const links = ({ url, pattern, previous = [], count = 0 }) => {
    if (location.origin + location.pathname !== url) return null;
    const allowed = new RegExp(pattern);
    const urls = document.body.innerText.split('\n').map(s => s.trim())
      .filter(s => s.length <= 512 && allowed.test(s) && !previous.includes(s));
    return urls.length >= count ? urls : null;
  };
  const result = {};
  for (const { page, buttons, names } of sources) {
    const url = 'https://creator.xiaohongshu.com/new/' + page;
    try {
      await p.goto(url, { timeout: 12000 });
      let previous;
      for (const label of buttons) {
        const selector = `text="${label}"`;
        await p.waitForSelector(selector, { timeout: 8000 });
        const current = new URL(await p.url());
        if (current.origin + current.pathname !== url) throw Error();
        previous = await p.evaluate(links, { url, pattern });
        if (!previous) throw Error();
        await p.click(selector, { label: '核对组件来源' });
      }
      const args = { url, pattern, previous, count: names.length };
      await p.waitForFunction(links, args, { timeout: 6000 });
      const urls = await p.evaluate(links, args);
      if (urls?.length === names.length) result[page] = urls;
    } catch {
      if (task.ownership !== 'agent') break;
    }
  }
  console.log(name + ' data ' + JSON.stringify(result));
}

async function closeSpace(name, id) {
  const entry = (await listTaskSpaces()).find(space => space.id === id);
  if (entry?.name !== name || entry.ownership !== 'agent') return;
  const task = await taskSpace(id);
  if (task.name !== name || task.spaceId !== id || task.ownership !== 'agent') return;
  console.log(name + ' closing');
  await task.finish({ keep: [] });
}

async function confirmClosed(name, id) {
  if (!(await listTaskSpaces()).some(space => space.id === id)) console.log(name + ' closed');
}

function ego(fn, args, timeout) {
  const input = `const action = ${fn};\nawait action(...${JSON.stringify(args)});`;
  const run = childProcess.spawnSync('ego-browser', ['nodejs'], {
    input, encoding: 'utf8', stdio: 'pipe', windowsHide: true, timeout, maxBuffer: 256 * 1024
  });
  // Ego on Windows writes console.log to stderr.
  const prefix = args[0] + ' ';
  const messages = `${run.stdout}\n${run.stderr}`.split(/\r?\n/)
    .filter(line => line.startsWith(prefix)).map(line => line.slice(prefix.length));
  return { ok: run.status === 0 && !run.error, messages };
}

function download(url) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key, value]) =>
    /^(PATH|SYSTEMROOT|WINDIR|HTTPS_PROXY|ALL_PROXY|NO_PROXY)$/i.test(key) && !(/_PROXY$/i.test(key) && value.includes('@'))));
  const run = childProcess.spawnSync('curl', ['-q', '--proto', '=https', '--silent', '--fail', '--no-location',
    '--max-time', '20', '--max-filesize', String(limit), '--write-out', '%{http_code}', '--', url],
  { env, timeout: 23000, maxBuffer: limit + 3, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  if (run.error || run.status !== 0 || run.stdout.subarray(-3).toString() !== '200') return null;
  return run.stdout.subarray(0, -3);
}

function inspect(input) {
  const python = process.platform === 'win32' ? 'python' : 'python3';
  const run = childProcess.spawnSync(python, ['-I', '-S', path.join(import.meta.dirname, 'official-archive.py')], {
    input, stdio: ['pipe', 'pipe', 'ignore'], timeout: 12000, maxBuffer: 3 * 1024 * 1024, windowsHide: true
  });
  if (run.error || run.status !== 0) return null;
  return JSON.parse(run.stdout);
}

function readPage(names, urls) {
  if (!Array.isArray(urls) || urls.length !== names.length || new Set(urls).size !== names.length ||
      urls.some(s => typeof s !== 'string' || s.length > 512 || !cdn.test(s))) {
    return { error: '未读取到有效的创作口令，请检查登录状态、权限和页面' };
  }
  const found = new Map();
  try {
    for (const url of urls) {
      const bytes = download(url);
      if (!bytes) return { error: '创作平台 CDN 下载失败，请检查 curl、网络和文件大小' };
      const skill = inspect(bytes);
      if (!skill || !names.includes(skill.name) || found.has(skill.name)) {
        return { error: '创作平台 ZIP 校验失败，请检查 Python 3、文件结构和 Skill 身份' };
      }
      const { name, ...info } = skill;
      found.set(name, info);
    }
  } catch {
    return { error: '创作平台文件下载或校验异常' };
  }
  return found;
}

export function readCreator() {
  const all = sources.flatMap(source => source.names);
  const fail = error => new Map(all.map(name => [name, { error }]));
  try {
    const name = 'red-check-' + randomBytes(10).toString('hex');
    const run = ego(observe, [name, sources, cdn.source], 80000);
    const opened = run.messages.filter(line => /^open [1-9]\d*$/.test(line));
    const id = Number(opened[0]?.slice(5));
    if (opened.length !== 1 || !Number.isSafeInteger(id)) {
      return fail('无法确认独立核对空间，请检查 Ego 是否可用或有遗留空间');
    }
    const close = ego(closeSpace, [name, id], 12000);
    if (!close.ok || !close.messages.includes('closing') || !ego(confirmClosed, [name, id], 10000).messages.includes('closed')) {
      return fail('Ego 无法确认临时核对空间已关闭，请检查空间控制权');
    }
    const data = run.messages.filter(line => line.startsWith('data '));
    if (!run.ok || data.length !== 1) return fail('Ego 读取创作服务平台失败或超时');
    const pages = JSON.parse(data[0].slice(5));
    const result = new Map();
    for (const { page, names } of sources) {
      const group = readPage(names, pages[page]);
      for (const name of names) result.set(name, group.error ? group : group.get(name));
    }
    return result;
  } catch {
    return fail('Ego 调用或回执异常，请检查临时核对空间');
  }
}
