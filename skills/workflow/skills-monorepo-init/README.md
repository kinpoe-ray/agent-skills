# skills-monorepo-init

[![skills.sh](https://skills.sh/b/kinpoe-ray/agent-skills)](https://skills.sh/kinpoe-ray/agent-skills/skills-monorepo-init)

An Agent Skill that helps you initialize a **single-source-of-truth Agent Skills monorepo** on a new machine — whether you are onboarding a new device to an existing skills repo, or scaffolding a brand-new monorepo from scratch.

Part of [kinpoe-ray/agent-skills](https://github.com/kinpoe-ray/agent-skills).

## Install

```bash
npx skills add kinpoe-ray/agent-skills --skill skills-monorepo-init
```

Or copy this folder into `~/.agents/skills/skills-monorepo-init` (and `~/.claude/skills/skills-monorepo-init`).

## First use

Choose the prompt that fits your device.

- **Starting a new repository:** “Help me create a skills monorepo for my personal machine. Show me the initial structure and preview the links before applying them.”
- **Connecting a new device:** “I already have a skills monorepo. Help me connect this device to it, select the right profile, and preview which skills will be linked.”

## Why a Skills Monorepo?

- **Edit once, link everywhere**: Maintain your skills in one Git repo and symlink them to `~/.claude/skills` (Claude Code) and `~/.agents/skills` (Codex / compatible CLIs).
- **Per-device filtering**: Use a gitignored `config/device-profile.local.json` to control which skills install on `personal` vs `office` or `macos` vs `windows`.
- **Safe by default**: Preview every change before applying (`--apply`), keep secrets in gitignored `.env`, and never overwrite externally-managed skills.
- **Start simple, grow on demand**: Begin with a single-device setup in 5 minutes, and add multi-device filtering or third-party vendor management (`vendors.d/` + `vendor-override.conf`) whenever you need it.
