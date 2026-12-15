import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { home } from './config.mjs';
import { client } from './creator-client.mjs';

const commands = {
  app: {
    build: '--dir <静态产物目录> --out <新.zip>', config: '', list: '[--page-num <页>] [--page-size <条>]',
    status: '--app-id <ID>', history: '--app-id <ID>',
    upload: '--file <ZIP或图片> --type pkg|image [--dry-run | --confirm <哈希>]',
    preview: '--file <预览或送审.json> [--dry-run | --confirm <哈希> --qr-out <新.png>]',
    submit: '--file <送审.json> [--dry-run | --confirm <哈希> --preview-approved <回执ID>]'
  },
  skill: { tags: '', publish: '<目录或ZIP> --source original|repost --tag <中文标签> [--repost-source <来源>]' }
};
const hash = b => createHash('sha256').update(b).digest('hex');
const hashPattern = /^[a-f0-9]{64}$/;
const source = 'thirdAgent';
const unknown = '官方回执不完整或结果未知，请先核实，不要自动重试。';

function usage(group) {
  const lines = Object.entries(commands[group]).map(([action, args]) => `red-cli ${group} ${action} ${args}`);
  return ['创作者 Beta 使用正式环境。不会安装、更新或替你登录。', ...lines, group === 'app' ?
    '上传、预览、送审默认为计划。送审前必须用同一份送审草稿预览并获本人明确确认。' :
    'publish 只支持本机交互终端。看到完整确认卡后，输入 submit 才会提交。'].join('\n');
}

function options(group, action, args) {
  if (!Object.hasOwn(commands[group], action)) throw Error(usage(group));
  const spec = commands[group][action];
  const flags = Object.fromEntries([...spec.matchAll(/--([a-z-]+)/g)].map(([, k]) => [k, { type: k === 'dry-run' ? 'boolean' : 'string' }]));
  const { values: v, positionals, tokens } = parseArgs({ args, tokens: true, options: flags, allowPositionals: action === 'publish' });
  const keys = tokens.filter(t => t.kind === 'option').map(t => t.name);
  if (keys.length !== new Set(keys).size || Object.values(v).some(x => typeof x === 'string' && (!x.trim() || /[\0\r\n]/.test(x)))) throw Error('参数为空、重复或含换行。');
  for (const [, key] of spec.split('[')[0].matchAll(/--([a-z-]+)/g)) if (!v[key]) throw Error(usage(group));
  if (action === 'publish') {
    if (positionals.length !== 1 || !positionals[0]?.trim() || !['original','repost'].includes(v.source) ||
        (v.source === 'repost') !== Boolean(v['repost-source']) || v['repost-source']?.length > 15) throw Error(usage(group));
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Skill 发布需要本机交互终端，禁止管道预填确认。');
    v.file = path.resolve(positionals[0]);
    const input = fs.lstatSync(v.file, { throwIfNoEntry: false });
    if (!(input?.isDirectory() && fs.lstatSync(path.join(v.file,'SKILL.md'),{throwIfNoEntry:false})?.isFile()) &&
        !(input?.isFile() && /\.zip$/i.test(v.file))) throw Error('请选择含 SKILL.md 的目录或 ZIP 文件。');
  }
  if (v.type && !['pkg','image'].includes(v.type)) throw Error('上传类型必须为 pkg 或 image。');
  if (v.confirm && (v['dry-run'] || !hashPattern.test(v.confirm))) throw Error('请单独使用本次计划返回的完整 --confirm 哈希。');
  for (const key of ['page-num','page-size']) if (v[key] && !/^[1-9]\d{0,8}$/.test(v[key])) throw Error('分页参数应为正整数。');
  if (v['app-id'] && !/^[\w-]{1,128}$/.test(v['app-id'])) throw Error('小工具 ID 无效。');
  if (action === 'preview' && (Boolean(v.confirm) !== Boolean(v['qr-out']) || (v['qr-out'] && !/\.png$/i.test(v['qr-out'])))) throw Error('确认预览时请指定 --qr-out 新 PNG 路径。');
  if (action === 'submit' && (Boolean(v.confirm) !== Boolean(v['preview-approved']) || (v.confirm && !/^[a-f0-9]{32}$/.test(v['preview-approved'])))) throw Error('送审确认必须带本次已通过的预览回执 ID。');
  if (v.file) v.file = path.resolve(v.file);
  return v;
}

function build(v) {
  const dir = path.resolve(v.dir), out = path.resolve(v.out);
  const auditor = ['.claude','.agents'].map(host => path.join(os.homedir(),host,'skills/minitool-zip-builder/scripts/audit_artifact.mjs'))
    .find(f => fs.existsSync(f) && hash(fs.readFileSync(f)) === '274a67aa769453b3947f57b4167ae59c96e0821878efcc2bc5d82f09412b30b9');
  if (!auditor) throw Error('未找到已核实的 minitool-zip-builder 体积审计脚本，请核对官方组件。');
  const opts = { encoding: 'utf8', timeout: 60000, windowsHide: true, stdio: ['ignore','pipe','pipe'] };
  const audit = spawnSync(process.execPath, [auditor, dir], opts);
  if (audit.status !== 0 || !/^PASS:/m.test(audit.stdout)) throw Error('官方目录审计未通过，请检查静态产物目录。');
  const result = spawnSync(process.platform === 'win32' ? 'python' : 'python3',
    ['-I','-B',path.join(import.meta.dirname,'app-build.py'),dir,out],opts);
  if (result.status !== 0) throw Error(result.stderr?.trim() || '打包失败，请检查 Python 3 和目录权限。');
  const built = JSON.parse(result.stdout);
  if (hash(fs.readFileSync(out)) !== built.sha256) throw Error('ZIP 内容有变化，请重新检查。');
  const warnings = audit.stdout.split(/\r?\n/).filter(s => s.startsWith('WARN:')).length;
  return { ...built, out, audit: { directoryWarnings: warnings, exceedsRecommendedSize: built.bytes > 2 * 1024 * 1024 } };
}

function planFor(api, action, args) {
  const { status, plan } = api.run([...args,'--dry-run']);
  if (status !== 'dry_run' || plan?.command !== action || plan.environment !== 'prod' ||
      plan.apiBase !== 'https://edith.xiaohongshu.com' || !hashPattern.test(plan.planHash) ||
      !plan.payload || (action !== 'upload' && plan.payload.source !== source)) throw Error('官方计划、环境或来源不匹配。');
  return plan;
}

function query(api, args) {
  const r = api.run(args);
  if (r.status !== 'ok' || r.command !== args[0]) throw Error(unknown);
  return r;
}

function verifyReceipt(id, plan) {
  const receipt = path.join(home,'creator-previews',id);
  let data;
  try { data = JSON.parse(fs.readFileSync(receipt,'utf8')); } catch { throw Error('找不到有效预览回执，请用完整送审资料重新预览。'); }
  if (data.submitHash !== plan.planHash || !Number.isSafeInteger(data.at) || data.at > Date.now() || Date.now() - data.at > 86400000) {
    throw Error('预览已过期，或送审内容、目标、账号有变，请重新预览。');
  }
  try { fs.writeFileSync(`${receipt}.used`, '', { flag: 'wx', mode: 0o600 }); }
  catch { throw Error('回执已使用或无法锁定。先核实上次送审结果，不要重复提交。'); }
}

function writeApp(api, action, v, store) {
  const args = [action];
  if (action === 'upload') args.push('--type', v.type);
  else args.push('--source',source);
  let submit, file = v.file;
  if (action === 'preview') {
    let doc;
    try {
      if (fs.statSync(file).size > 1024 * 1024) throw Error();
      doc = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!doc || Array.isArray(doc) || typeof doc !== 'object') throw Error();
    } catch { throw Error('预览输入必须是有效的 JSON 对象。'); }
    const fields = ['pkgFileId','md5','appName','iconFileId','version'];
    if (Object.keys(doc).some(key => !fields.includes(key))) {
      submit = planFor(api,'submit',['submit','--source',source,'--file',file]);
      file = path.join(store,'preview.json');
      fs.writeFileSync(file, JSON.stringify(Object.fromEntries(fields.map(k => [k,submit.payload[k]]))), {flag:'wx',mode:0o600});
    }
  }
  args.push('--file',file);
  const plan = planFor(api,action,args);
  if (!v.confirm) return {status:'dry_run',plan, ...(submit && {submitPlan:submit})};
  if (v.confirm !== plan.planHash || !plan.account || plan.account !== api.account() || (submit && submit.account !== plan.account)) {
    throw Error('确认哈希或账号不匹配，请重新检查计划。');
  }
  if (action === 'preview') {
    const qr = path.resolve(v['qr-out']);
    if (fs.lstatSync(qr,{throwIfNoEntry:false}) || !fs.statSync(path.dirname(qr),{throwIfNoEntry:false})?.isDirectory()) throw Error('请选择新二维码路径。');
    args.push('--qr-out',qr);
  }
  if (action === 'submit') verifyReceipt(v['preview-approved'],plan);
  const r = api.run([...args,'--confirm',v.confirm]);
  if (r.command !== action || r.status !== (action === 'submit' ? 'submitted' : 'ok') || !r.data) throw Error(unknown);
  if (action !== 'preview') return r;
  let validQR = false;
  if (r.data.qrCodePath === path.resolve(v['qr-out'])) {
    try {
      const file = fs.lstatSync(r.data.qrCodePath);
      validQR = file.isFile() && file.size > 8 && file.size <= 2 * 1024 * 1024 &&
        fs.readFileSync(r.data.qrCodePath).subarray(0,8).toString('hex') === '89504e470d0a1a0a';
    } catch { validQR = false; }
  }
  if (!r.data.previewUrl || r.data.qrError || !validQR) {
    return { ...r, status:'preview-incomplete', message:'预览回执缺少可交付二维码，请先核对已有预览，不自动重试。' };
  }
  if (!submit) return { ...r, message:'仅预览。送审须用完整送审草稿生成预览。' };
  const id = randomUUID().replaceAll('-','');
  try {
    const directory = path.join(home, 'creator-previews');
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    fs.writeFileSync(path.join(directory,id), JSON.stringify({submitHash:submit.planHash,at:Date.now()}),{flag:'wx',mode:0o600});
  } catch { return {...r,status:'preview-incomplete',message:'预览已生成，未能保存本机回执，请先核对结果。'}; }
  return {...r,previewReceipt:id,message:'请本人扫码体验。明确确认本次预览通过且授权送审后才能使用回执。'};
}

export async function creatorCommand(group, argv, connect = client) {
  const [action,...args] = argv;
  if (!action || argv.includes('--help')) return usage(group);
  const v = options(group,action,args);
  if (action === 'build') return build(v);
  const mutation = ['upload','preview','submit'].includes(action);
  const api = connect(group, !mutation || Boolean(v.confirm));
  if (mutation) {
    const tmp = action === 'preview' ? fs.mkdtempSync(path.join(os.tmpdir(),'red-preview-')) : null;
    try { return writeApp(api,action,v,tmp); }
    finally { if (tmp) fs.rmSync(tmp,{recursive:true,force:true}); }
  }
  if (group === 'skill') {
    if (action === 'tags') return query(api,['tags']);
    api.account();
    const {tags} = query(api,['tags']);
    if (!Array.isArray(tags) || !tags.length) throw Error('没有可核对的发布标签。');
    const flags = ['publish',v.file,'--source',v.source,'--tag',v.tag];
    if (v['repost-source']) flags.push('--repost-source',v['repost-source']);
    return api.publish(flags,tags);
  }
  api.account();
  const flags = [action,'--source',source];
  for (const key of ['app-id','page-num','page-size']) if (v[key]) flags.push(`--${key}`,v[key]);
  return query(api,flags);
}

export async function runCreator(group, args) {
  const response = await creatorCommand(group,args);
  console.log(typeof response === 'string' ? response : `RESULT_JSON:${JSON.stringify(response)}`);
  if (response.status === 'preview-incomplete') process.exitCode = 2;
}
