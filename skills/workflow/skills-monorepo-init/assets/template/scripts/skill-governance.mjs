#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function readJson(filePath, label) {
  if (!fs.existsSync(filePath)) {
    console.error(`Missing ${label}: ${path.relative(ROOT, filePath)}`);
    process.exit(1);
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`Invalid JSON in ${label}: ${err.message}`);
    process.exit(1);
  }
}

export function eligible(item, profile) {
  return (item.installOn === undefined || (Array.isArray(item.installOn) && item.installOn.includes(profile.environment))) &&
    (item.platforms === undefined || (Array.isArray(item.platforms) && item.platforms.includes(profile.platform)));
}

export function loadGovernance(profileArg) {
  const manifest = readJson(path.join(ROOT, 'config/skills-manifest.json'), 'skills-manifest.json');
  if (manifest?.schemaVersion !== 1 || !Array.isArray(manifest.skills) ||
      !Array.isArray(manifest.environments) || !Array.isArray(manifest.platforms)) {
    console.error('Invalid skills manifest.');
    process.exit(1);
  }
  const profilePath = profileArg
    ? path.resolve(profileArg)
    : path.join(ROOT, manifest.deviceProfile?.path || 'config/device-profile.local.json');
  const profile = readJson(profilePath, 'device profile');

  if (profile?.schemaVersion !== 1 || typeof profile.deviceId !== 'string' || !profile.deviceId.trim() ||
      !manifest.environments.includes(profile.environment) || !manifest.platforms.includes(profile.platform) ||
      typeof profile.vendorSkills !== 'boolean') {
    console.error('Invalid device profile. Check schemaVersion, deviceId, environment, platform and vendorSkills.');
    process.exit(1);
  }

  const selectedSkills = manifest.skills.filter(s => s.scope !== 'project' && eligible(s, profile));

  const vendorsDir = path.join(ROOT, 'config/vendors.d');
  const vendors = [];
  if (fs.existsSync(vendorsDir)) {
    for (const file of fs.readdirSync(vendorsDir).sort()) {
      if (!file.endsWith('.json')) continue;
      const v = readJson(path.join(vendorsDir, file), `vendors.d/${file}`);
      vendors.push(v);
    }
  }

  const applicableVendors = vendors.filter(v => profile.vendorSkills &&
    ['active', 'hold', 'frozen'].includes(v.status) && eligible(v, profile));

  return { ROOT, manifest, profile, selectedSkills, vendors, applicableVendors };
}

if (process.argv[1] && path.relative(fileURLToPath(import.meta.url), path.resolve(process.argv[1])) === '') {
  const [cmd = 'status', flag, profileArg, ...extra] = process.argv.slice(2);
  if (!['status', 'json'].includes(cmd) || (flag !== undefined && (flag !== '--profile' || !profileArg)) || extra.length) {
    console.error('Usage: node scripts/skill-governance.mjs status|json [--profile <file>]');
    process.exit(1);
  }
  const { profile, selectedSkills, applicableVendors } = loadGovernance(profileArg);

  if (cmd === 'json') {
    console.log(JSON.stringify({ profile, selectedSkills, applicableVendors }, null, 2));
  } else {
    console.log(`Device: ${profile.deviceId} (${profile.environment}/${profile.platform})`);
    console.log(`Selected owned skills: ${selectedSkills.length}`);
    for (const s of selectedSkills) {
      console.log(`- ${s.id}\t${s.path}`);
    }
    console.log(`Vendor skills: ${profile.vendorSkills ? 'enabled' : 'disabled'} (${applicableVendors.length} applicable)`);
    for (const v of applicableVendors) {
      const localExists = fs.existsSync(path.join(ROOT, v.vendorDir || `vendor/${v.id}`));
      console.log(`- ${v.id}\t[${v.status}]\t${localExists ? 'present' : 'missing'}`);
    }
  }
}
