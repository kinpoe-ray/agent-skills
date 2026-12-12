# Skills Agent Rules

This repository is the single source of truth for all owned Agent Skills.

## Core Rules

1. Edit owned skills only in this repository (`skills/`). Never maintain a second active copy in `~/.claude/skills` or `~/.agents/skills`.
2. Control per-device installation via `config/skills-manifest.json` and the gitignored `config/device-profile.local.json`, not inside `SKILL.md`.
3. Never commit secrets, API keys, machine-local paths, or `config/device-profile.local.json`.
4. Deployment (`scripts/link-skills.sh`) defaults to preview mode; pass `--apply` only after reviewing the output.
5. Never overwrite externally-managed skill directories in target host folders.
6. Run `node scripts/validate-skills.mjs` after modifying `skills/` or `config/`.
