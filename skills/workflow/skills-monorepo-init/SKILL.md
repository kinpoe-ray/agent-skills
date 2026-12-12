---
name: skills-monorepo-init
description: "Initialize a multi-device, multi-host Agent Skills monorepo management setup on a new machine. Use when the user wants to set up a new device against an existing skills monorepo, or scaffold a brand-new skills monorepo with manifest-driven environment/platform filtering, third-party vendor governance, and symlink deployment to ~/.claude/skills and ~/.agents/skills."
---

# Skills Monorepo Init

Interactively initialize a single-source-of-truth Agent Skills monorepo on a new device. Supports two paths:

1. **Onboard a new device** to an existing skills monorepo (clone, configure local device profile & `.env`, initialize approved vendors, preview & apply symlinks).
2. **Scaffold a new skills monorepo** from scratch using the bundled starter template in [assets/template/](./assets/template/), tailored automatically from a few plain questions.
3. **Expand an existing monorepo** in place when the user later adds more devices or third-party vendor repositories.

---

## Step 1: Gather Information from the User

Before writing files or running commands, ask the user for the missing parameters in one concise round using plain, jargon-free questions. Do not guess personal paths, repo URLs, or environment names.

Collect:

1. **Setup mode**:
   - **Existing repo**: Clone and set up an existing skills monorepo on this device.
   - **New repo**: Create a brand-new skills monorepo from [assets/template/](./assets/template/).
   - **Expand**: Add multi-device filtering or third-party vendor management to an existing minimal monorepo.
2. **Two plain capability questions** (*New repo* only — never force the user to pick abstract tier names):
   - *"Will you use this across multiple devices (e.g., personal + work) that need different skills installed?"*
     - **No** → Keep a single-device setup (skip environment filtering and `.env` until needed).
     - **Yes** → Enable `installOn` / `platforms` filtering, `.env.example`, and project-scoped `.skills.json` support.
   - *"Do you also want to manage third-party GitHub skill repos inside this monorepo?"*
     - **No** → Omit `config/vendors.d/` and `vendor-override.conf` for now (`vendorSkills: false`).
     - **Yes** → Enable `config/vendors.d/`, `vendor-override.conf`, `--vendor-init` / `--vendor-update`, and `vendorSkills: true`.
2. **Workspace path**: Local directory where the monorepo should live (e.g., `~/Project/skills` or `D:\Projects\skills`).
3. **Repository details**:
   - *Existing repo*: Git remote URL (SSH or HTTPS).
   - *New repo*: Repository name, optional remote URL, and optional custom skill ID prefix for forked skills (e.g., `myorg-` or none).
4. **This device's profile**:
   - `deviceId`: Short, recognizable name for this machine (e.g., `macbook-pro`, `office-win`).
   - `environment`: Which environment profile this device belongs to (default options: `personal` or `office`, or custom list if scaffolding a new repo).
   - `platform`: `macos`, `windows`, or `linux`.
   - `vendorSkills`: Whether this device should link approved third-party vendor skills (`true` / `false`).
5. **Target agent hosts** (default: both `~/.claude/skills` and `~/.agents/skills`):
   - Confirm whether both Claude Code and shared Agents/Codex directories should be linked.
6. **External dependencies & MCP** (optional, ask if applicable):
   - Whether any skills require `.env` secrets/paths or MCP server entries (e.g., `~/.claude/.mcp.json`).

---

## Step 2A: Onboard a New Device (Existing Monorepo)

Follow the repository's own `README.md` and `AGENTS.md` if present; otherwise follow this standard sequence:

1. **Verify prerequisites**:
   - Check `git`, `node` (v18+), and `bash`.
   - On **Windows**, verify Git for Windows Bash (`Git\bin\bash.exe`) is available; never fall back to the WSL `System32\bash.exe` shim, and ensure the workspace and target directories are on local drives (not UNC paths).
2. **Clone the repository**:
   ```bash
   git clone <repo-url> <workspace>/skills
   cd <workspace>/skills
   ```
3. **Create local device profile** (gitignored):
   - Copy `config/device-profile.example.json` to `config/device-profile.local.json`.
   - Populate `deviceId`, `environment`, `platform`, and `vendorSkills` from Step 1.
4. **Configure environment variables** (if `.env.example` exists):
   - Copy `.env.example` to `.env`.
   - Ask the user which local paths or API keys they want to fill now vs. leave blank for later. Never commit `.env`.
5. **Initialize third-party vendors** (only if `vendorSkills: true` and user confirms network clone):
   - macOS/Linux: `bash scripts/link-skills.sh --vendor-init`
   - Windows PowerShell: `.\scripts\link-skills.ps1 -VendorInit`
6. **Preview before applying** (mandatory dry-run):
   - Check selection: `node scripts/skill-governance.mjs status`
   - Preview links: `bash scripts/link-skills.sh` (or `.\scripts\link-skills.ps1`)
   - Present the planned symlinks, skipped externally-managed directories, and any conflicts to the user.
7. **Apply deployment** (only after user confirms the preview):
   - macOS/Linux: `bash scripts/link-skills.sh --apply`
   - Windows PowerShell: `.\scripts\link-skills.ps1 -Apply`
8. **Verify**:
   - Run `node scripts/validate-skills.mjs` (if present).
   - Confirm symlinks exist in `~/.claude/skills` and `~/.agents/skills` and resolve cleanly.

---

## Step 2B: Scaffold a New Skills Monorepo

Copy the runnable starter template from [assets/template/](./assets/template/) rather than writing scripts from scratch. Read [references/monorepo-blueprint.md](./references/monorepo-blueprint.md) when customizing schemas or adding `Pro` vendor rules.

Execute in order:

1. **Copy the starter template**:
   - Copy `assets/template/` into `<workspace>/<repo-name>/`.
   - Create `CLAUDE.md` as a symlink to `AGENTS.md` (`ln -s AGENTS.md CLAUDE.md`).
   - Create `skills/core/` (and `content/`, `research/`, `workflow/`, `experimental/` if the user wants categorized buckets).
2. **Configure based on the user's two answers**:
   - **Single-device, own skills only**: Set `vendorSkills: false` in `config/device-profile.local.json`; remove unused `config/vendors.d/`, `vendor-override.conf`, and `.env.example` if the user wants the cleanest layout.
   - **Multi-device**: Populate `environments` and `platforms` in `config/skills-manifest.json`, keep `.env.example`, and copy it to `.env` if needed.
   - **With third-party vendors**: Create `config/vendors.d/` and `vendor/` (gitignored), set `vendorSkills: true` in `config/device-profile.local.json`, and keep `vendor-override.conf`.
3. **Personalize configs** from Step 1:
   - Update `config/skills-manifest.json` (`repository`, `repositoryUrl`, `environments`, `platforms`).
   - Copy `config/device-profile.example.json` → `config/device-profile.local.json` and fill `deviceId`, `environment`, `platform`, `vendorSkills`.
   - Make sure `scripts/link-skills.sh` and `scripts/*.mjs` are executable (`chmod +x`).
4. **Initialize Git & verify**:
   - Run `git init` (and add remote if provided).
   - Run `node scripts/build-readme-index.mjs`, `node scripts/validate-skills.mjs`, and `node scripts/skill-governance.mjs status`.
   - Show the user the initial preview (`bash scripts/link-skills.sh`) and ask before running `--apply` or `git commit`.

---

## Non-Negotiable Safety Rules

- **Preview before apply**: Never run `--apply` / `-Apply` without first running preview and getting user confirmation.
- **Explicit network actions**: Never run `--vendor-init`, `--vendor-update`, `git fetch`, or `git push` without explicit user confirmation.
- **No secrets in Git**: Credentials, machine-specific paths, and `config/device-profile.local.json` must remain gitignored.
- **Protect externally-managed skills**: Never overwrite or delete directories in `~/.claude/skills` or `~/.agents/skills` that lack a repo symlink or managed provenance marker (e.g., CLI-managed or app-managed skills).
- **Fail closed**: Missing or invalid `device-profile.local.json`, missing declared vendor checkouts, or unknown `--skill` IDs must fail loudly rather than guessing defaults.
