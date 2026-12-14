#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { eligible, loadGovernance } from './skill-governance.mjs';

const stat = file => fs.lstatSync(file, {throwIfNoEntry:false});
const fail = message => { throw new Error(message); };
const hash = data => createHash('sha256').update(data).digest('hex');
const key = file => {
  const info = fs.lstatSync(file, {bigint:true, throwIfNoEntry:false});
  return info && `${info.dev}:${info.ino}:${info.birthtimeNs}`;
};

function name(id) {
  if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_.-]*$/i.test(id) || /\.$|^(con|aux|prn|nul|com\d|lpt\d)(\.|$)/i.test(id)) {
    fail('Unsafe skill or vendor name.');
  }
  return id;
}

function contains(root, file) {
  const rel = path.relative(root,file);
  return rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel);
}

function physical(file) {
  let parent = file;
  while (!stat(parent) && parent !== path.dirname(parent)) parent = path.dirname(parent);
  return path.join(fs.realpathSync.native(parent), path.relative(parent,file));
}

function projectScope(hosts) {
  const configs = ['.claude','.agents','.codex'].map(dir => path.join(os.homedir(),dir));
  for (const dir of [process.env.CLAUDE_CONFIG_DIR,process.env.CODEX_HOME,process.env.AGENTS_HOME]) {
    if (!dir) continue;
    if (!path.isAbsolute(dir) || /^[/\\]{2}/.test(dir)) fail('Expected an absolute local personal configuration directory.');
    configs.push(path.resolve(dir));
  }
  // The configuration folder or just its skills subdirectory may be a junction.
  const personal = configs.flatMap(dir => [physical(dir),physical(path.join(dir,'skills'))]);
  for (const {dir} of hosts) {
    const target = physical(dir);
    if (personal.some(root => contains(root,target) || contains(target,root))) {
      fail(`Project location overlaps a personal configuration or skills directory: ${dir}`);
    }
  }
  return personal;
}

function directory(root, relative = '') {
  const dest = path.resolve(root, relative);
  if (!contains(root,dest)) fail('Path outside the approved directory.');
  for (let dir = dest; ; dir = path.dirname(dir)) {
    const info = stat(dir);
    if (info && !info.isDirectory()) fail(`Expected a directory without links: ${dir}`);
    if (dir === root) break;
  }
  return dest;
}

function gitValue(dir, args, label) {
  try {
    return execFileSync('git', ['-C',dir,...args], {encoding:'utf8',stdio:['ignore','pipe','pipe']})
      .replace(/\r?\n$/, '');
  } catch { fail(`Cannot verify ${label}. Check Git and the approved source.`); }
}

function checkOrigin(dest, vendor, cloning = false) {
  if (!cloning && !stat(path.join(dest,'.git'))?.isDirectory()) fail(`Missing vendor checkout: ${dest}`);
  // --get-url expands Git's insteadOf rules without contacting the remote.
  const args = cloning ? ['ls-remote','--get-url','--',vendor.url]
    : ['--git-dir=.git','remote','get-url','--all','origin'];
  const url = gitValue(dest,args,`origin for ${vendor.id}`);
  const location = value => path.isAbsolute(value) ? path.normalize(value) : value;
  if (!url || /[\r\n]/.test(url) || location(url) !== location(vendor.url)) {
    fail(`Expected one origin matching the approved source for ${vendor.id}. Review the checkout.`);
  }
}

function vendorPath(root, vendor, action = 'link') {
  const dest = directory(root, vendor.vendorDir || `vendor/${name(vendor.id)}`);
  if (path.dirname(dest) !== path.join(root,'vendor')) fail('Expected a direct vendor checkout.');
  if (typeof vendor.url !== 'string' || !vendor.url.trim() || /[\r\n]/.test(vendor.url)) fail('Invalid vendor URL.');
  if (action === 'init' && !stat(dest)) checkOrigin(root,vendor,true);
  else checkOrigin(dest,vendor);
  if (action === 'update') {
    const upstream = gitValue(dest,['--git-dir=.git','rev-parse','--symbolic-full-name','@{upstream}'],'vendor upstream');
    if (!upstream.startsWith('refs/remotes/origin/')) fail('Expected a branch tracking the approved origin.');
  }
  return dest;
}

function syncVendors(root, vendors, init) {
  if (!vendors.length) fail('No eligible vendor sources.');
  const plans = vendors.filter(v => init || v.status !== 'frozen')
    .map(vendor => ({vendor, dest:vendorPath(root,vendor,init ? 'init' : 'update')}));
  for (const {vendor,dest} of plans) {
    if (!init) {
      execFileSync('git', ['-C',dest,'--git-dir=.git','--work-tree=.','pull','--ff-only','origin'], {stdio:'inherit'});
    } else if (!stat(dest)) {
      fs.mkdirSync(path.dirname(dest), {recursive:true});
      execFileSync('git', ['-C',root,'clone','--',vendor.url,dest], {stdio:'inherit'});
      checkOrigin(dest,vendor);
    }
  }
}

function sources({ROOT, manifest, profile, selectedSkills}, vendors, {skill, only, project}) {
  const entries = new Map();
  function add(id, src) {
    const alias = name(id).toLowerCase();
    if (entries.has(alias)) fail(`Duplicate skill: ${id}`);
    const file = path.join(src,'SKILL.md');
    if (!stat(file)?.isFile()) fail(`Missing skill: ${id}`);
    entries.set(alias, {id, src, owner:key(src), digest:hash(fs.readFileSync(file))});
  }
  if (project) {
    const config = path.join(project,'.skills.json');
    if (!stat(config)?.isFile()) fail('Missing regular .skills.json');
    const ids = JSON.parse(fs.readFileSync(config,'utf8')).skills;
    if (!Array.isArray(ids)) fail('Expected a project skills list.');
    for (const id of ids) {
      const item = manifest.skills.find(s=>s.id===id);
      if (!item || !eligible(item,profile)) fail(`Unknown or ineligible project skill: ${id}`);
      add(id,directory(ROOT,item.path));
    }
  } else if (!only) {
    for (const item of selectedSkills) {
      if (!skill || item.id===skill) add(item.id,directory(ROOT,item.path));
    }
    if (skill && !entries.size) fail(`Skill not eligible or not found: ${skill}`);
  }
  if (project || skill) return [...entries.values()];
  const overrides = new Map();
  const file = path.join(ROOT,'vendor-override.conf');
  if (stat(file)) {
    for (const line of fs.readFileSync(file,'utf8').split(/\r?\n/)) {
      const [id,...allowed] = line.split('#')[0].trim().split(/\s+/);
      if (id) overrides.set(id,allowed);
    }
  }
  for (const v of vendors) {
    const allow = overrides.get(v.id);
    if (v.status==='hold' || allow?.length===0) continue;
    const dir = vendorPath(ROOT,v);
    const skills = directory(dir,'skills');
    const base = stat(skills) ? skills : dir;
    for (const entry of fs.readdirSync(base,{withFileTypes:true})) {
      if (!entry.isDirectory() || (allow && !allow.includes(entry.name))) continue;
      const src = path.join(base,entry.name);
      if (stat(path.join(src,'SKILL.md'))) add(entry.name,src);
    }
  }
  return [...entries.values()];
}

function plan(base, entries) {
  const hosts = ['.claude','.agents'].map(host => {
    const parent = directory(base,host), dir = directory(parent,'skills');
    const actions = entries.map(({id,src}) => {
      const target = path.join(dir,id), info = stat(target);
      let action = 'LINK';
      if (info) {
        const same = info.isSymbolicLink() && fs.existsSync(target) &&
          !path.relative(fs.realpathSync.native(target),fs.realpathSync.native(src));
        action = same ? 'KEEP' : 'SKIP-EXTERNAL';
      }
      return {action,id,src,target,owner:key(target)};
    });
    return {parent,dir,owners:[key(base),key(parent),key(dir)],actions};
  });
  return hosts;
}

function link(base,hosts) {
  const created = [];
  function remember(file,src) {
    const entry = {file,src};
    created.push(entry);
    entry.owner = key(file);
    if (!entry.owner) fail(`Missing after creation: ${file}`);
    return entry.owner;
  }
  try {
    for (const {dir,parent,owners,actions} of hosts) {
      if (!actions.some(a=>a.action==='LINK')) continue;
      const chain = [base,parent,dir];
      for (let i=0; i<chain.length; i++) {
        const file=chain[i];
        if (key(file)!==owners[i]) fail(`Directory changed: ${file}`);
        if (!owners[i]) {
          fs.mkdirSync(file);
          owners[i]=remember(file);
        }
      }
      for (const {target,src,action} of actions) {
        if (action!=='LINK') continue;
        if (chain.some((file,i)=>key(file)!==owners[i])) fail(`Directory changed: ${dir}`);
        fs.symlinkSync(src,target,process.platform==='win32'?'junction':'dir');
        remember(target,src);
        if (path.relative(fs.realpathSync.native(target),fs.realpathSync.native(src))) fail(`Read-back mismatch: ${target}`);
      }
    }
  } catch (error) {
    for (const {file,owner,src} of created.reverse()) {
      try {
        directory(base,path.relative(base,path.dirname(file)));
        if (!owner || owner!==key(file)) fail(`Changed: ${file}`);
        if (src) fs.unlinkSync(file);
        else fs.rmdirSync(file);
      } catch (err) { console.error('Inspect partial changes:',err.message); }
    }
    throw error;
  }
}

function main() {
  const string = {type:'string', multiple:true}, flag = {type:'boolean', multiple:true};
  const {values: opts} = parseArgs({options:{skill:string, only:string, project:string,
    apply:string, 'vendor-init':flag, 'vendor-update':flag}});
  for (const [key, args] of Object.entries(opts)) {
    if (args.length !== 1) fail(`Repeated option --${key}.`);
    opts[key] = args[0];
  }
  const {skill,only,project,apply,'vendor-init':init,'vendor-update':update}=opts;
  if (Object.values(opts).includes('') || [skill,only,project].filter(Boolean).length>1 ||
      (init && update) || ((init || update) && (project || skill || apply))) fail('Conflicting or empty options.');
  const state=loadGovernance();
  const vendors=state.applicableVendors.filter(v=>!only || v.id===only);
  if (only && !vendors.length) fail(`Vendor not eligible or not found: ${only}`);
  if (init || update) return syncVendors(state.ROOT,vendors,init);
  const base=path.resolve(project || os.homedir());
  if (!project && process.platform==='win32' && process.env.HOME && path.relative(base, process.env.HOME)) {
    fail('HOME and USERPROFILE disagree. Confirm the intended account before linking skills.');
  }
  if (project) {
    const input=process.platform==='win32' ? project.replaceAll('/', '\\') : project;
    if (/^[/\\]{2}/.test(input) || (input!==base && input!==base+path.sep) || base===path.parse(base).root ||
        /[\p{Cc}\p{Cf}\p{Cs}]/u.test(input)) fail('Choose one absolute local project directory without dot segments.');
  }
  if (!stat(base)?.isDirectory() || path.relative(base,fs.realpathSync(base))) fail('Choose an existing directory without links.');
  if (project && !path.relative(fs.realpathSync.native(base),fs.realpathSync.native(os.homedir()))) {
    fail('The account home is not a project destination.');
  }
  const entries=sources(state,vendors,opts);
  const hosts=plan(base,entries);
  const personal = project ? projectScope(hosts) : undefined;
  const id=hash(JSON.stringify([state.profile,state.manifest,vendors,{skill,only,project,personal},entries,hosts])).slice(0,24);
  if (apply && id!==apply) fail('Stale or mismatched preview. Review the current links first.');
  console.log(`Mode: ${apply?'APPLY':'PREVIEW'}`);
  for (const {dir,actions} of hosts) {
    console.log(`Target: ${dir}`);
    for (const {action,id,src} of actions) console.log(`  [${action}] ${id} -> ${src}`);
  }
  if (apply) link(base,hosts);
  else console.log(`Preview ID: ${id}`);
}

try { main(); } catch (error) { console.error(error.message); process.exitCode=1; }
