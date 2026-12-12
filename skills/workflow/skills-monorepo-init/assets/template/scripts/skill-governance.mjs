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

export function loadGovernance(profileArg) {
  const manifest = readJson(path.join(ROOT, 'config/skills-manifest.json'), 'skills-manifest.json');
  const profilePath = profileArg
    ? path.resolve(profileArg)
    : path.join(ROOT, manifest.deviceProfile?.path || 'config/device-profile.local.json');
  const profile = readJson(profilePath, 'device profile');

  if (!profile.deviceId || !profile.environment || !profile.platform) {
    console.error('Device profile must define deviceId, environment, and platform.');
    process.exit(1);
  }

  const selectedSkills = (manifest.skills || []).filter((s) => {
    if (s.scope === 'project') return false;
    const envOk = !s.installOn || s.installOn.includes(profile.environment);
    const platOk = !s.platforms || s.platforms.includes(profile.platform);
    return envOk && platOk;
  });

  const vendorsDir = path.join(ROOT, 'config/vendors.d');
  const vendors = [];
  if (fs.existsSync(vendorsDir)) {
    for (const file of fs.readdirSync(vendorsDir).sort()) {
      if (!file.endsWith('.json')) continue;
      const v = readJson(path.join(vendorsDir, file), `vendors.d/${file}`);
      vendors.push(v);
    }
  }

  const applicableVendors = vendors.filter((v) => {
    if (v.status === 'self-managed') return false;
    const envOk = !v.installOn || v.installOn.includes(profile.environment);
    const platOk = !v.platforms || v.platforms.includes(profile.platform);
    return envOk && platOk;
  });

  return { ROOT, manifest, profile, selectedSkills, vendors, applicableVendors };
}

const cmd = process.argv[2] || 'status';
if (import.meta.url === `file://${process.argv[1]}`) {
  const profileIdx = process.argv.indexOf('--profile');
  const profileArg = profileIdx !== -1 ? process.argv[profileIdx + 1] : undefined;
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
