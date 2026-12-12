# Skills Monorepo Blueprint

Reference specification for scaffolding a new multi-device, multi-host Agent Skills monorepo.

## 1. Directory Layout

```text
skills-monorepo/
├── AGENTS.md                         # Governance constitution & rule index
├── CLAUDE.md -> AGENTS.md            # Symlink for Claude Code compatibility
├── README.md                         # Quickstart + generated index/vendor blocks
├── .gitignore                        # Ignores vendor/, .env, device-profile.local.json
├── .env.example                      # Template for machine-local secrets & paths
├── vendor-override.conf              # Per-vendor whitelist or bare-name HOLD
├── vendors.json                      # Generated from config/vendors.d/*.json
├── .claude-plugin/
│   └── plugin.json                   # Generated plugin manifest
├── config/
│   ├── skills-manifest.json          # Owned skills registry (id, path, installOn, platforms)
│   ├── device-profile.example.json   # Template for machine identity
│   ├── device-profile.local.json     # Gitignored per-machine profile
│   ├── vendor-frozen.conf            # Frozen vendor IDs (one per line)
│   └── vendors.d/
│       └── <vendor>.json             # One JSON per third-party vendor
├── docs/rules/
│   ├── deployment.md                 # Channels, targets, provenance, preview/apply
│   ├── vendors.md                    # Vendor states (active/hold/frozen/self-managed)
│   ├── ownership.md                  # Owned vs. fork-with-upstream vs. pure upstream
│   ├── lifecycle.md                  # Experimental -> bucket -> deprecated
│   └── security.md                   # Credentials, network boundaries, fail-closed
├── scripts/
│   ├── skill-governance.mjs          # Derives selected skills & vendors for current device
│   ├── build-readme-index.mjs        # Regenerates README blocks, vendors.json, plugin.json
│   ├── validate-skills.mjs           # Authoritative validator (manifest, parity, freshness)
│   ├── link-skills.sh                # POSIX deployment + vendor init/update
│   └── link-skills.ps1               # Windows PowerShell wrapper (Git Bash, no WSL shim)
├── skills/
│   ├── core/README.md
│   ├── content/README.md
│   ├── research/README.md
│   ├── workflow/README.md
│   ├── experimental/README.md        # Not included in global deploy or plugin.json
│   └── deprecated/README.md          # Archived, excluded from deploy
└── vendor/                           # Gitignored third-party git clones
```

---

## 2. Configuration Schemas

### `config/device-profile.example.json`

```json
{
  "schemaVersion": 1,
  "deviceId": "replace-with-a-local-name",
  "environment": "personal",
  "platform": "macos",
  "vendorSkills": true
}
```

### `config/skills-manifest.json`

```json
{
  "schemaVersion": 1,
  "repository": "<repo-name>",
  "repositoryUrl": "<git-url>",
  "deviceProfile": {
    "path": "config/device-profile.local.json",
    "example": "config/device-profile.example.json"
  },
  "environments": ["personal", "office"],
  "platforms": ["macos", "windows"],
  "skills": [
    {
      "id": "example-skill",
      "path": "skills/core/example-skill",
      "installOn": ["personal", "office"],
      "platforms": ["macos", "windows"],
      "capabilities": ["local-read"]
    }
  ]
}
```

Optional skill fields:
- `scope`: `"project"` — excludes the skill from global deployment, `plugin.json`, and top-level `README.md`, while allowing `--project <dir>` deployment.

### `config/vendors.d/<vendor>.json`

```json
{
  "id": "example-vendor",
  "name": "Example Vendor",
  "url": "https://github.com/org/repo",
  "status": "active",
  "vendorDir": "vendor/example-vendor/",
  "installOn": ["personal", "office"],
  "platforms": ["macos", "windows"],
  "notes": "Short purpose description"
}
```

Valid `status` values:
- `active`: Cloned to `vendor/<id>/` and deployed per `vendor-override.conf` > `plugin.json` > full deploy.
- `hold`: Cloned for reference/diffing only; must have a bare `<id>` line in `vendor-override.conf` (zero deployed skills).
- `frozen`: Pinned snapshot; deployed normally but skipped during update checks; must appear in `config/vendor-frozen.conf`.
- `self-managed`: Installed/updated by its own host CLI (not cloned into `vendor/`).

### `vendor-override.conf`

```text
# Format: <vendor_id> [skill1 skill2 ...]
# Bare vendor_id = explicit zero-skill HOLD (source kept, nothing deployed)
example-vendor skill-a skill-b
forked-upstream-vendor
```

### Project-scoped `.skills.json` (in external project repos)

```json
{
  "skills": ["example-skill"]
}
```

---

## 3. Core `.gitignore` Entries

```gitignore
.env
config/device-profile.local.json
vendor/
.DS_Store
```

---

## 4. Script Contracts

When generating the starter scripts for a new monorepo, preserve these behavioral contracts:

1. **`skill-governance.mjs status`**:
   - Reads `config/device-profile.local.json` and `config/skills-manifest.json`.
   - Filters owned skills by `installOn.includes(profile.environment)` and `platforms.includes(profile.platform)` and `scope !== "project"`.
   - Filters `config/vendors.d/*.json` by `status !== "self-managed"` and optional `installOn`/`platforms`.
   - Fails non-zero if `device-profile.local.json` is missing or invalid.

2. **`link-skills.sh` / `link-skills.ps1`**:
   - Default mode is **preview** (read-only, no network, no filesystem writes).
   - `--apply` / `-Apply`: creates symlinks (or Windows junctions/provenance-marked copies) into `~/.claude/skills` and `~/.agents/skills`.
   - `--skill <id>`: deploys only one owned skill without altering other skills or vendors.
   - `--only <vendor>`: deploys only one vendor.
   - `--project <dir>`: reads `<dir>/.skills.json` and links listed owned skills into `<dir>/.claude/skills` and `<dir>/.agents/skills`.
   - `--vendor-init`: clones missing active/hold/frozen vendors into `vendor/<id>/`.
   - `--vendor-update [id]`: fast-forwards existing non-frozen vendor clones.
   - **Provenance safety**: skips any existing non-symlink directory in target hosts unless it contains a managed provenance marker (`.skills-managed-copy-source`) pointing back to this repo.

3. **`validate-skills.mjs`**:
   - Checks every manifest entry has a valid `SKILL.md` with `name` and `description` frontmatter.
   - Checks Claude/Codex invocation parity: if `SKILL.md` sets `disable-model-invocation: true`, `agents/openai.yaml` must set `policy.allow_implicit_invocation: false`.
   - Verifies no duplicate skill names across owned skills and active vendors.
   - Runs `build-readme-index.mjs --check` to ensure generated files are up to date.
