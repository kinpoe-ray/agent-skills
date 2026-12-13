#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, linkSync, lstatSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve } from 'node:path';

const directory = join(homedir(), '.config', 'kpr-instabox');
const config = join(directory, 'config.json');
const bundledCli = join(directory, 'cli', 'node_modules', 'instabox', 'bin', 'instabox.mjs');
const usage = 'islet.mjs setup | list | login [snapshots] | finish [snapshots] | bind NAME | status | exec "command" | push LOCAL REMOTE | pull REMOTE LOCAL | resume | pause | snapshots | save NAME | guide [snapshots]';

function fail(message) {
  throw new Error(message);
}

function setup() {
  console.log(readFileSync(new URL('../README.md', import.meta.url), 'utf8'));
}

function readBinding() {
  if (!existsSync(config)) return null;
  const binding = JSON.parse(readFileSync(config, 'utf8'));
  if (!binding || !['id', 'orgId', 'name', 'cli'].every(key => typeof binding[key] === 'string' && binding[key].trim()) || !isAbsolute(binding.cli)) {
    fail('本机绑定不完整，请核对 ~/.config/kpr-instabox/config.json。');
  }
  return binding;
}

// Publish a complete binding once, even if two setup sessions race.
function saveBinding(binding) {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  const draft = join(directory, `${randomUUID()}.tmp`);
  writeFileSync(draft, JSON.stringify(binding, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  try {
    linkSync(draft, config);
  } finally {
    unlinkSync(draft);
  }
}

function run(cli, argv, capture = false) {
  // Use the CLI's saved login, never a project's key or server override.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^INSTABOX_/i.test(key)));
  const proc = spawnSync(process.execPath, [cli, ...argv], {
    env, shell: false, encoding: 'utf8', windowsHide: true,
    stdio: ['ignore', capture ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit'],
  });
  if (proc.error) throw proc.error;
  if (proc.status !== 0) {
    if (capture) {
      const reason = /\berror ([a-z_]+):/.exec(proc.stderr)?.[1];
      if (['not_logged_in', 'invalid_key', 'expired_key', 'revoked_key'].includes(reason)) {
        console.error(`${reason}：请运行 setup 查看登录和续期步骤。`);
      } else {
        console.error(`InstaBox ${argv[0]} 查询失败 (${reason || proc.status})，请核对网络、账号与权限。`);
      }
    }
    process.exit(proc.status ?? 1);
  }
  if (capture) return JSON.parse(proc.stdout);
}

function signIn(cli, action, snapshots) {
  let scopes = 'machines:read,machines:write';
  if (snapshots) scopes += ',images:read,images:write';
  // JSON login output contains a credential. Only show the CLI's human approval instructions.
  const argv = ['login', '--agent', '--name', 'kpr-instabox', '--scope', scopes,
    '--expires-in-days', '90', '--no-browser', '--output', 'table'];
  if (action === 'login') argv.push('--no-wait');
  run(cli, argv);
}

function freeMachines(cli) {
  const account = run(cli, ['whoami', '--json'], true);
  if (account.activated === false) fail('请先在 InstaBox 控制台完成账号激活。');
  if (!account.org?.id || account.org.tier !== 'free') fail('请核实当前账号和工作空间的 Free 套餐。');
  const machines = run(cli, ['ls', '--json'], true);
  return machines.filter(machine => machine.orgId === account.org.id && machine.free === true);
}

function summary(machine) {
  const { name, state, autoSuspendedAt, cooldownUntil, autoSuspendAfterSeconds, vcpus, memMiB, free } = machine;
  return { name, state, autoSuspendedAt, cooldownUntil, autoSuspendAfterSeconds, vcpus, memMiB, free };
}

function bind(cli, name, current) {
  const matches = freeMachines(cli).filter(machine => machine.name === name);
  if (matches.length !== 1 || !matches[0].id) fail('找不到唯一匹配的免费机器，请运行 list 核对名称。');
  const machine = matches[0];
  const binding = { cli, id: machine.id, orgId: machine.orgId, name };
  if (current && (current.id !== binding.id || current.orgId !== binding.orgId || current.name !== name)) {
    fail('已有其他绑定。请先核对账号、工作空间和原机器，详见 setup。');
  }
  if (!current) saveBinding(binding);
  console.log(JSON.stringify(summary(machine)));
}

function main([action = 'status', ...args]) {
  const count = { setup: 0, list: 0, bind: 1, status: 0, exec: 1, push: 2, pull: 2, resume: 0, pause: 0, snapshots: 0, save: 1 };
  if (['guide', 'login', 'finish'].includes(action)) {
    if (args.length && (args.length !== 1 || args[0] !== 'snapshots')) fail(usage);
  } else if (count[action] !== args.length || args.some(arg => !arg || arg.startsWith('-'))) {
    fail(usage);
  }
  if (action === 'setup') return setup();
  const binding = readBinding();
  if (!binding && action === 'status') {
    console.log('尚未绑定免费机器。请按以下步骤开始。');
    return setup();
  }
  const cli = binding?.cli ?? bundledCli;
  if (!existsSync(cli)) {
    if (action === 'guide') return setup();
    fail('找不到 InstaBox CLI。运行 setup 查看安装步骤，已有绑定请核对 cli 路径。');
  }
  if (action === 'guide') {
    const skill = args.length ? 'instabox-snapshots' : 'instabox';
    return console.log(readFileSync(join(dirname(cli), '..', 'skills', skill, 'SKILL.md'), 'utf8'));
  }
  if (action === 'login' || action === 'finish') return signIn(cli, action, args[0]);
  if (action === 'list') {
    const machines = freeMachines(cli).map(summary);
    if (!machines.length) console.log('当前 Free 工作空间没有可绑定的机器。请在 https://dashboard.instabox.sh/ 核对账号、名额和模板，按 setup 申请。');
    else console.log(JSON.stringify(machines));
    return;
  }
  if (action === 'bind') return bind(cli, args[0], binding);
  if (!binding) fail('请先按 setup 完成配置，再用 bind NAME 绑定免费机器。');
  const { id, orgId, name } = binding;
  const machine = run(cli, ['ls', '--json'], true).find(item => item.id === id);
  if (!machine || machine.orgId !== orgId || machine.name !== name || machine.free !== true) {
    fail('免费机器绑定不匹配，请核对账号、工作空间、ID、名称和套餐。');
  }
  if (action === 'status') return console.log(JSON.stringify(summary(machine)));
  if (action === 'snapshots') return run(cli, ['snapshot', 'ls']);
  if (action === 'save') return run(cli, ['snapshot', 'save', id, '--name', args[0]]);
  if (action === 'pause') return run(cli, ['suspend', id]);
  const { state, autoSuspendedAt, cooldownUntil } = machine;
  if (Date.parse(cooldownUntil) > Date.now()) fail(`Cooldown until ${cooldownUntil}`);
  if (action === 'resume') {
    if (state === 'running') return console.log('Already running');
    if (!['stopped', 'suspended'].includes(state)) fail(`Machine is ${state}`);
    return run(cli, [state === 'stopped' ? 'start' : 'resume', id]);
  }
  if (state !== 'running' && !(state === 'suspended' && autoSuspendedAt)) fail(`Machine is ${state}; explicit resume required.`);
  if (action === 'exec') return run(cli, ['exec', id, '--', args[0]]);
  const [local, remote] = action === 'push' ? args : [args[1], args[0]];
  if (!remote.startsWith('/') || remote.includes('..')) fail('Use an absolute remote path without ..');
  if (action === 'push') {
    if (!lstatSync(local).isFile()) fail('Choose one regular file to upload.');
    return run(cli, ['push', id, resolve(local), remote]);
  }
  if (lstatSync(local, { throwIfNoEntry: false })) fail('Choose an unused local output path.');
  return run(cli, ['pull', id, remote, resolve(local)]);
}

try {
  main(process.argv.slice(2));
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
}
