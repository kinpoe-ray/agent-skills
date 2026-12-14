# Skills Monorepo Blueprint

The tree below illustrates a larger repository, not a copy list. Use the [bundled starter](../assets/template/) as the source. Additional plugin metadata, rules docs and frozen-source lists are optional extensions, not generated or enforced by the starter.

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
│   ├── build-readme-index.mjs        # README blocks and vendors.json when configured
│   ├── validate-skills.mjs           # Owned skill metadata and vendor declarations
│   ├── link-skills.mjs               # Cross-platform Node entry point
│   └── link-skills.sh                # Optional Bash wrapper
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
- `active`: Cloned to `vendor/<id>/`. The starter uses `vendor-override.conf` or scans the local skill directories when there is no override.
- `hold`: Cloned for reference only. A bare `<id>` override also prevents linking.
- `frozen`: Linked normally, skipped during updates. The starter uses the JSON status, not an additional list.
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

2. **`node scripts/link-skills.mjs`** (or `bash scripts/link-skills.sh`):
   - Default mode is **preview** (read-only, no network, no filesystem writes).
   - `--apply <preview-id>`: after separate confirmation, create missing symlinks (Windows junctions) in `~/.claude/skills` and `~/.agents/skills`. A changed plan needs a new preview.
   - `--skill <id>`: deploys only one owned skill without altering other skills or vendors.
   - `--only <vendor>`: deploys only one vendor.
   - `--project <absolute-project-directory>`: use the exact project folder, not the account home or a relative path. Reads its `.skills.json` and previews eligible owned skills under that project's `.claude/skills` and `.agents/skills`.
   - Stop if a project target overlaps a personal configuration or skill directory, including a junction. Check the actual account defaults and `CLAUDE_CONFIG_DIR` and `CODEX_HOME`. The starter also protects `AGENTS_HOME` when supplied by other tools.
   - `--vendor-init`: clones missing active/hold/frozen vendors into `vendor/<id>/`. For a selected vendor, require a single effective `origin` matching the declared source before reusing or linking its checkout. Reject changes caused by Git URL rewrites. Preview uses local Git metadata only.
   - `--vendor-update [--only <id>]`: fast-forwards eligible non-frozen clones tracking `origin`. Vendor init and update each require separate network permission.
   - Existing links to the intended source are kept. All other occupied destinations are skipped.

3. **`validate-skills.mjs`**:
   - Checks every manifest entry has a valid `SKILL.md` with `name` and `description` frontmatter.
   - Checks Claude/Codex invocation parity: if `SKILL.md` sets `disable-model-invocation: true`, `agents/openai.yaml` must set `policy.allow_implicit_invocation: false`.
   - Checks duplicate owned IDs and vendor declaration fields. Link preview checks duplicate selected destinations. The validator does not check generated-file freshness.
