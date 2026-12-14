import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { home } from './config.mjs';

export const PROFILE_PROVIDER = 'xiaohongshu-cli';
const pythonVersion = '3.12.13';
const platform = `${process.platform}-${process.arch}`;
const bridge = path.join(import.meta.dirname, 'profile.py');
const lock = path.join(import.meta.dirname, `profile-${platform}.txt`);
const prepareHint = '请单独运行 node red-cli profile --prepare-profile';
const bootstrap = {
  'win32-x64': ['x86_64-pc-windows-msvc', 'fe0c7815acf4fc45f8a5eff58ed3cf7ae2e15c3cf1dceadbd10c816ec1690cc1'],
  'darwin-arm64': ['aarch64-apple-darwin', '66e37d91f839e12481d7b932a1eccbfe732560f42c1cfb89faddfa2454534ba8'],
  'darwin-x64': ['x86_64-apple-darwin', '0a4bc8fcde4974ea3560be21772aeecab600a6f43fa6e58169f9fa7b3b71d302'],
  'linux-x64': ['x86_64-unknown-linux-gnu', '6681d691eb7f9c00ac6a3af54252f7ab29ae72f0c8f95bdc7f9d1401c23ea868']
};

function problem(message) {
  return Object.assign(new Error(message), { code: 'environment_error' });
}

function store() {
  if (process.env.KPR_XHS_HOME !== undefined && !path.isAbsolute(process.env.KPR_XHS_HOME)) {
    throw problem('KPR_XHS_HOME 必须是绝对路径');
  }
  const dir = path.join(home, 'profile-runtime');
  if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw problem('主页组件目录不能是链接');
  return dir;
}

function runtime(root, managed) {
  if (!path.isAbsolute(root) || !fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) throw problem(prepareHint);
  const real = fs.realpathSync(root);
  if (managed && real !== path.join(fs.realpathSync(store()), path.relative(store(), root))) throw problem('组件路径异常');
  const cfg = fs.readFileSync(path.join(real, 'pyvenv.cfg'), 'utf8');
  const version = /^version(?:_info)?\s*=\s*(\d+\.\d+\.\d+)\s*$/mi.exec(cfg)?.[1];
  if (!version || (managed ? version !== pythonVersion : !/^3\.(?:1[0-9]|[2-9]\d)\./.test(version)) ||
      /^include-system-site-packages\s*=\s*true/mi.test(cfg)) throw problem('需要独立的 Python 3.10+ 环境');
  // POSIX venv interpreters are symlinks. Executing the resolved base loses sys.prefix.
  const python = path.join(real, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  if (!fs.statSync(python, { throwIfNoEntry: false })?.isFile()) throw problem(prepareHint);
  return { root: real, python, pythonVersion: version, managed, source: managed ? 'managed' : 'legacy-env' };
}

export function resolveProfileRuntime() {
  try {
    const base = store();
    const pointer = path.join(base, 'current');
    if (fs.existsSync(pointer)) {
      const name = fs.readFileSync(pointer, 'utf8').trim();
      if (!/^env-[a-f0-9]{16}$/.test(name)) throw problem('组件标记无效');
      return runtime(path.join(base, name, 'venv'), true);
    }
    if (process.env.KPR_XHS_VENV) return runtime(process.env.KPR_XHS_VENV, false);
  } catch {
    throw problem(`主页组件不可用。${prepareHint}`);
  }
  throw problem(prepareHint);
}

function filteredEnv(pattern) {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => pattern.test(key)));
}

export function bridgeCommand(info, action) {
  const env = filteredEnv(/^(SYSTEMROOT|WINDIR|TEMP|TMP|LANG|LC_ALL)$/i);
  if (action !== '--check') {
    env.RED_CLI_HOME = home;
    if (action === '--use-saved') {
      Object.assign(env, filteredEnv(/^(HOME|USERPROFILE|LOCALAPPDATA|APPDATA)$/i));
    }
  }
  if (info.managed) env.RED_CLI_LOCK = lock;
  return { args: ['-I', '-B', '-X', 'utf8', bridge, PROFILE_PROVIDER, action],
    options: { cwd: info.root, env, timeout: 90000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 } };
}

function check(info) {
  const { args, options } = bridgeCommand(info, '--check');
  const version = execFileSync(info.python, args, { ...options, stdio: ['ignore', 'pipe', 'ignore'], timeout: 20000 });
  if (version.toString().trim() !== info.pythonVersion) throw problem('解释器版本不匹配');
  return info;
}

export function profileRuntimeStatus() {
  try {
    const info = check(resolveProfileRuntime());
    return { ready: true, message: `${info.source} · Python ${info.pythonVersion} · 组件可用，未检查账号` };
  } catch {
    return { ready: false, message: `未就绪 · ${prepareHint}` };
  }
}

function downloadTool(dir, env) {
  const [target, digest] = bootstrap[platform];
  const win = process.platform === 'win32';
  const system = name => win ? path.join(process.env.SystemRoot, 'System32', `${name}.exe`) : `/usr/bin/${name}`;
  const filename = `uv-${target}.${win ? 'zip' : 'tar.gz'}`;
  const archive = path.join(dir, filename);
  const url = `https://github.com/astral-sh/uv/releases/download/0.11.7/${filename}`;
  const options = { env, timeout: 150000, windowsHide: true, maxBuffer: 96 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] };
  const data = execFileSync(system('curl'), ['-q', '--fail', '--silent', '--location', '--proto', '=https',
    '--max-time', '140', '--max-filesize', '67108864', url], options);
  if (createHash('sha256').update(data).digest('hex') !== digest) throw problem('安装工具校验失败，已停止');
  fs.writeFileSync(archive, data, { flag: 'wx' });
  const exe = path.join(dir, win ? 'uv.exe' : 'uv');
  const binary = execFileSync(system('tar'), ['-xOf', archive, win ? 'uv.exe' : `uv-${target}/uv`], options);
  if (!binary.length) throw problem('安装工具解包失败');
  fs.writeFileSync(exe, binary, { mode: 0o700, flag: 'wx' });
  return exe;
}

export function prepareProfileRuntime() {
  const base = store();
  if (!bootstrap[platform] || !fs.existsSync(lock)) throw problem('当前平台没有主页组件，仍可导入清单或读取分享链接');
  fs.mkdirSync(base, { recursive: true, mode: 0o700 });
  const ticket = path.join(base, 'prepare.lock');
  try {
    fs.writeFileSync(ticket, String(process.pid), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw problem('无法写入主页组件目录');
    throw problem('已有准备任务。若上次进程中断，请先核对 profile-runtime/prepare.lock 中的进程号。');
  }
  try {
    try { return check(resolveProfileRuntime()); } catch { return install(base); }
  } finally {
    fs.unlinkSync(ticket);
  }
}

function install(base) {
  const name = `env-${randomBytes(8).toString('hex')}`;
  const dir = path.join(base, name);
  const tmp = path.join(dir, 'install');
  const venv = path.join(dir, 'venv');
  const pythonHome = path.join(dir, 'python');
  fs.mkdirSync(dir, { mode: 0o700 });
  let step = '下载安装工具';
  try {
    fs.mkdirSync(tmp, { mode: 0o700 });
    const env = { ...filteredEnv(/^(SYSTEMROOT|WINDIR|LANG|HTTP_PROXY|HTTPS_PROXY|NO_PROXY)$/i),
      HOME: tmp, USERPROFILE: tmp, APPDATA: tmp, LOCALAPPDATA: tmp, TEMP: tmp, TMP: tmp, TMPDIR: tmp,
      UV_CACHE_DIR: path.join(tmp, 'cache'), UV_PYTHON_INSTALL_DIR: pythonHome, UV_NO_PROGRESS: '1' };
    const uv = downloadTool(tmp, env);
    const invoke = args => execFileSync(uv, [...args, '--no-config', '--system-certs'], {
      env, stdio: 'ignore', windowsHide: true, timeout: 360000
    });
    step = '准备独立解释器';
    invoke(['python', 'install', '--no-bin', ...(process.platform === 'win32' ? ['--no-registry'] : []),
      '--install-dir', pythonHome, pythonVersion]);
    invoke(['venv', '--no-project', '--managed-python', '--no-python-downloads', '--python', pythonVersion, venv]);
    const info = runtime(venv, true);
    step = '下载并核对固定版本依赖';
    invoke(['pip', 'install', '--no-python-downloads', '--no-build', '--require-hashes', '--strict', '--link-mode', 'copy',
      '--python', info.python, '--index-url', 'https://pypi.org/simple', '-r', lock]);
    step = '检查主页组件';
    invoke(['pip', 'check', '--no-python-downloads', '--python', info.python]);
    check(info);
    fs.rmSync(tmp, { recursive: true, force: true });
    // A venv can contain absolute paths. Publish just the pointer, never relocate a live interpreter.
    step = '启用主页组件';
    const marker = path.join(dir, 'ready');
    fs.writeFileSync(marker, name, { flag: 'wx', mode: 0o600 });
    fs.renameSync(marker, path.join(base, 'current'));
    return info;
  } catch (error) {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    if (error.code === 'environment_error') throw error;
    throw problem(`${step}失败。请检查网络、系统 curl 和 tar 以及配置目录写入权限。已保留原环境。`);
  }
}
