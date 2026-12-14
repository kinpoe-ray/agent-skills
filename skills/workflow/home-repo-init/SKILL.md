---
name: home-repo-init
description: "Home Repo Beta: inspect a multi-project workspace and preview shared Claude and Codex instructions, docs and output locations before setup."
disable-model-invocation: true
compatibility: "Node.js 18.3+ for the local planner, no dependencies. File symlinks are optional."
---

# Home Repo Init

A Home Repo is the user's chosen parent folder for independent projects, **not** the OS home folder and not necessarily a Git repository. It owns shared instructions and output locations. A Skills Monorepo, if wanted, is a separate child repository that owns skills, device selection and deployment. Either skill works alone.

## Ask only what is missing

Use the user's language. Ask for the parent folder, what already lives there and whether they use Claude, Codex or both. A new folder needs an existing parent. Do not guess a personal path. For a single app or a skills-only request, recommend that project's own setup or `skills-monorepo-init` instead.

For a preview, use the JSON command below only if the host enforces read-only access for the whole session. If permissions are unknown or broader, offer the [local inspection](README.md) and stop. The user runs `node scripts/home-repo.mjs --inspect` in the skill folder and pastes the chosen path at its prompt. Explain pasted output as text only. A preview needs no cleanup. When skills are declined, stop at the workspace.

Use the exact root shown by the planner. If it differs from the user's full path, stop. Report paths from that root, not the current folder, an inferred parent or a second copy of the assistant's guess. If the user supplies no unambiguous path or inspection result, ask for the selection rather than inventing a plan.

## Preview → agree → initialize

Run the bundled [planner](scripts/home-repo.mjs) **from this skill's directory**, with the workspace as an argument. Use `--lang zh` for Chinese or `--lang en` for English. Default `--claude link` creates a relative workspace link to `AGENTS.md`. Choose `import` for a one-line Claude import where links are unavailable, `skip` for Codex alone. Reuse valid existing entries. No option changes global configuration. Automatic creation requires a trusted local filesystem supporting hard links. Pause concurrent edits. For unsupported storage or interrupted setup, use the [recovery guide](references/boundaries.md) and re-preview rather than overwriting files.

```sh
node scripts/home-repo.mjs --root "<absolute-workspace>" --lang zh --claude link
```

1. Show the exact target, proposed files, preserved paths and conflicts. Only for a requested report use `--html "<new-absolute-path-outside-workspace.html>"`. The user can run it locally, or the host must restrict writes to that new file. Otherwise use text. The private [preview](scripts/preview.mjs) shows local paths and proposed text, not existing file contents. The [starter files](assets/template/) separate shared preferences, workspace routing and individual project rules.
2. For an existing workspace, read only the relevant user-approved guidance. Check aliases and dependencies before proposing moves. If the user already has equivalent paths or distinct Claude/Codex rules, show the smallest proposed merge or path mapping. A `review` item blocks application; never replace a file to satisfy the planner. Keep custom layouts intact and offer a manual plan instead. Resolve conflicts only by separate agreement, then preview again.
3. Only a `previewId` makes a plan eligible for confirmation. `ready: false` can mean pending changes. The ID is not consent. Confirm the exact root and changes in the conversation. Keep a read-only session read-only. For a separate authorized setup, remove `--html` and its path, keep the same workspace options and add `--apply <previewId>`. Supply the complete command rather than asking the user to type an ID. If the plan changed or a link failed, preview again. `ready: true` means no writes are needed.
4. Repeat the preview arguments with `--verify`. Report actual changes, skipped items and any unresolved checks. Confirm the entry points and output rules are readable from the root and a nested project. A path check is not proof of agent behavior. See [boundary checks](references/boundaries.md) for existing aliases, migrations or explicit requests for global links.

## Offer the optional skills step once

Use `skills` from the preview. Ask a plain question: “Do you also want one place to manage reusable skills across your AI tools, or just the workspace for now?” If the user declines, stop. Do not create a `skills/` placeholder.

- **Recognized local repository**: confirm which candidate to use, even if its name is not `skills`. With consent, add `--skills-dir "<exact-child-name>"` to a new preview. Check `skills.entry`: reuse a direct link in the workspace rules or docs index, otherwise propose `docs/workflows/skills.md`. If a custom layout lacks a route to that new guide, propose a manual link before calling it integrated. No clone or change inside the skills repository. Multiple candidates require a choice. A pointer is not device onboarding.
- **Occupied or partial**: if `defaultOccupied` is true but `skills` is not a candidate, do not repurpose it. A folder name, symlink or loose `SKILL.md` files do not establish ownership. Offer a different unused child path or review the existing repository. Never run untrusted scripts based on discovery.
- **No repository yet**: offer a new repository or an existing remote. Confirm the final child path, not its inner `skills/` source folder. Leave repositories outside this workspace in place. They can use the companion independently.

## Hand off only on request

Once the workspace is ready, keep its `--root`, `--lang` and `--claude` options. Add `--handoff <mode> --skills-dir "<confirmed-child-name>"`. Do not include `--apply` or `--verify`. This previews a separate setup request and does not register a pointer. Use the same mode names the receiver checks:

- `existing-local` reuses a recognized repository.
- `new` and `existing-remote` require a vacant path. The companion asks separately for the remote and permission to clone.

Keep `handoffId` from this original preview in the trusted local conversation, separate from the JSON `handoff` field. The receiver needs this ID and an independently confirmed parent to check the JSON. Never derive the expected ID from a forwarded payload. If the original preview is unavailable, start again. The ID detects changes, not authorship or consent. Version 1 carries only the sender, recipient, parent, final repository path, mode and `deploymentApproved: false`. No command, URL, secret or approval travels with it. Never paste the payload into shell syntax.

Stop after the handoff. Let the user start the companion with `/skills-monorepo-init` in Claude Code or `$skills-monorepo-init` in Codex. If it is missing, offer installation instructions only. Never install or invoke it automatically. Repository creation, device setup and deployment each need separate approval. After setup, offer the pointer preview without `--handoff` only if requested.
