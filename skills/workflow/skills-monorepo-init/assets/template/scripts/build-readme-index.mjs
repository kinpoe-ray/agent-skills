#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function replaceBlock(text, beginMarker, endMarker, replacement) {
  const beginIdx = text.indexOf(beginMarker);
  const endIdx = text.indexOf(endMarker);
  if (beginIdx === -1 || endIdx === -1 || endIdx < beginIdx) return text;
  const lineEnd = text.indexOf('\n', beginIdx);
  return text.slice(0, lineEnd + 1) + replacement + '\n' + text.slice(endIdx);
}

const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/skills-manifest.json'), 'utf8'));
const publicSkills = (manifest.skills || []).filter((s) => s.scope !== 'project');

const skillsLines = publicSkills.length
  ? publicSkills.map((s) => `- **[${s.id}](./${s.path}/SKILL.md)** — \`${(s.installOn || ['all']).join(', ')}\``).join('\n')
  : '_No owned skills registered yet._';

const vendorsDir = path.join(ROOT, 'config/vendors.d');
const vendors = [];
if (fs.existsSync(vendorsDir)) {
  for (const file of fs.readdirSync(vendorsDir).sort()) {
    if (!file.endsWith('.json')) continue;
    vendors.push(JSON.parse(fs.readFileSync(path.join(vendorsDir, file), 'utf8')));
  }
}

if (vendors.length > 0) {
  fs.writeFileSync(path.join(ROOT, 'vendors.json'), JSON.stringify({ schemaVersion: 1, vendors }, null, 2) + '\n');
}

const vendorLines = vendors.length
  ? [
      '| Source | Status | Dir | Notes |',
      '|--------|--------|-----|-------|',
      ...vendors.map((v) => `| [${v.name || v.id}](${v.url}) | \`${v.status}\` | \`${v.vendorDir || `vendor/${v.id}/`}\` | ${v.notes || ''} |`)
    ].join('\n')
  : '_No third-party vendors configured._';

const readmePath = path.join(ROOT, 'README.md');
if (fs.existsSync(readmePath)) {
  let readme = fs.readFileSync(readmePath, 'utf8');
  readme = replaceBlock(readme, '<!-- skills-index:begin', '<!-- skills-index:end -->', skillsLines);
  readme = replaceBlock(readme, '<!-- vendor-table:begin', '<!-- vendor-table:end -->', vendorLines);
  fs.writeFileSync(readmePath, readme);
}

console.log(`Updated README.md (${publicSkills.length} skills, ${vendors.length} vendors)`);
