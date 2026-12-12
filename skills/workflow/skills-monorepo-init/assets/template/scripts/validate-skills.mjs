#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseFrontmatter(content) {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const fm = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    fm[key] = val;
  }
  return fm;
}

const errors = [];
const manifestPath = path.join(ROOT, 'config/skills-manifest.json');
if (!fs.existsSync(manifestPath)) {
  console.error('Missing config/skills-manifest.json');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
const seenIds = new Set();

for (const skill of manifest.skills || []) {
  if (!skill.id || !skill.path) {
    errors.push(`Manifest entry missing id or path: ${JSON.stringify(skill)}`);
    continue;
  }
  if (seenIds.has(skill.id)) {
    errors.push(`Duplicate skill id in manifest: ${skill.id}`);
  }
  seenIds.add(skill.id);

  const skillDir = path.join(ROOT, skill.path);
  const skillMdPath = path.join(skillDir, 'SKILL.md');
  if (!fs.existsSync(skillMdPath)) {
    errors.push(`Missing SKILL.md for ${skill.id} at ${skill.path}`);
    continue;
  }

  const fm = parseFrontmatter(fs.readFileSync(skillMdPath, 'utf8'));
  if (!fm || !fm.name || !fm.description) {
    errors.push(`SKILL.md missing name or description frontmatter: ${skill.path}`);
  } else if (fm.name !== skill.id) {
    errors.push(`Frontmatter name "${fm.name}" does not match manifest id "${skill.id}"`);
  }

  if (fm && fm['disable-model-invocation'] === 'true') {
    const openaiYaml = path.join(skillDir, 'agents/openai.yaml');
    if (!fs.existsSync(openaiYaml) || !/allow_implicit_invocation:\s*false/.test(fs.readFileSync(openaiYaml, 'utf8'))) {
      errors.push(`${skill.id}: disable-model-invocation=true requires agents/openai.yaml policy.allow_implicit_invocation: false`);
    }
  }
}

const vendorsDir = path.join(ROOT, 'config/vendors.d');
if (fs.existsSync(vendorsDir)) {
  const validStatuses = new Set(['active', 'hold', 'frozen', 'self-managed']);
  for (const file of fs.readdirSync(vendorsDir)) {
    if (!file.endsWith('.json')) continue;
    const v = JSON.parse(fs.readFileSync(path.join(vendorsDir, file), 'utf8'));
    if (!v.id || !v.url || !validStatuses.has(v.status)) {
      errors.push(`Invalid vendor entry config/vendors.d/${file}: requires id, url, and valid status`);
    }
  }
}

if (errors.length > 0) {
  console.error('Validation failed:');
  for (const e of errors) console.error(`- ${e}`);
  process.exit(1);
}

console.log(`OK (${(manifest.skills || []).length} owned skills validated)`);
