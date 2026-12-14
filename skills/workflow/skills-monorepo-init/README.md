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

Start the skill explicitly with `/skills-monorepo-init` in Claude Code or `$skills-monorepo-init` in Codex. Starting it does not authorize cloning or deployment.

- **New repository:** `/skills-monorepo-init Show me a proposed skills repository for my personal machine. No changes yet.`
- **New device:** `$skills-monorepo-init 我已有技能仓库。先核对接入方式和链接位置，不要部署。`

## Optional: a Home Repo around your skills (Beta)

**已有仓库可以继续单独使用。** 联动只核对目标位置和接入方式，不自动克隆、安装、改全局设置或升级原来的脚本。先更新两个技能，再使用交接功能。工作区的确认不能代替技能仓的确认。

For shared instructions and document routing across projects, start `/home-repo-init` in Claude Code or `$home-repo-init` in Codex on the **parent folder**. For example, the Home Repo can be `~/Projects` while the skills repository is `~/Projects/skills`. The inner `skills/` in the repository holds skill sources, not another repository. Either initializer works alone.

- Starting together: initialize the parent first, then tell this skill the final child path. Confirm skill deployment separately.
- Already have this repository locally: reuse it. No second clone, move or parent `git init` is needed.

When Home Repo Init supplies a handoff, the assistant checks its version, mode, destination and current directory state against the parent you confirmed. `node scripts/check-handoff.mjs --root "<confirmed-absolute-parent>" --expect <original-handoff-id>` reads just the handoff JSON on standard input. The assistant takes the separate `handoffId` from the trusted original preview. The ID detects changes, not who sent it. It returns the checked record or stops with an error. It cannot run a command from that record or authorize deployment. You can also start without a handoff.

## Compatibility for existing users

Use both updated initializers for the optional handoff. A missing checker or original handoff ID means you need a fresh preview. You can still set up a repository independently.

The bundled starter now uses `node scripts/link-skills.mjs` on Windows and POSIX. Its Bash wrapper remains available. For a new starter, `--project` needs an absolute project directory, and bare `--apply` is no longer accepted. Keep using your existing repository's own commands until you deliberately upgrade it. Updating this skill does not migrate existing repositories.

On Windows, if `HOME` and `USERPROFILE` point to different accounts, the starter stops before global linking. Check both paths rather than assuming the current shell is isolated. A link preview checks destinations, source directories and `SKILL.md`, not a frozen copy of every script. Review source changes before use: edits to linked directories take effect immediately.

Project links must stay separate from personal configuration and skill folders, even through directory links. Removing a skill from your selection or putting a vendor on hold stops new links, not existing ones. Review those links separately before disabling or removing them.

For third-party sources the starter checks the local Git `origin` against the declared address before reuse, update and link preview or application. If they differ, stop and review the checkout. The starter never changes its remote for you.

## Why a Skills Monorepo?

- **Edit once, link everywhere**: Maintain your skills in one Git repo and symlink them to `~/.claude/skills` (Claude Code) and `~/.agents/skills` (Codex / compatible CLIs).
- **Per-device filtering**: Use a gitignored `config/device-profile.local.json` to control which skills install on `personal` vs `office` or `macos` vs `windows`.
- **Preview first**: In a new starter, `node scripts/link-skills.mjs` shows the targets on both hosts. Only after separate approval, repeat with `--apply <preview-id>`. Existing external links and directories are skipped. Older repositories can have different commands. Keep secrets in gitignored `.env`.
- **Start with one device**: Add multi-device filtering or third-party vendor management (`vendors.d/` + `vendor-override.conf`) when you need it.
