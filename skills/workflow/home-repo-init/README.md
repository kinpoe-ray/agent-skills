# Home Repo Init · Beta

**先检查，再决定是否初始化。** 选择存放多个项目的文件夹，不是电脑的用户主目录，也不是某个项目。第一次建议在副本上试用。`--inspect` 只显示清单。完整工具还有创建文件的命令，不能限制 AI 助手在其他地方运行命令。

Give Claude and Codex a shared starting point without turning the parent folder into a Git repository. Start with a local inspection on a disposable copy. The full package includes file creation commands. It cannot enforce read-only permissions for an assistant's other tools. The optional `skills-monorepo-init` manages a separate skills repository.

## Install

```sh
npx skills add kinpoe-ray/agent-skills --skill home-repo-init
```

Multica: <https://skills.sh/kinpoe-ray/agent-skills/home-repo-init>

## Look first, without giving an assistant file access

From this skill's folder, run `node scripts/home-repo.mjs --inspect` yourself (Node.js 18.3+). Paste the **full path of the folder you chose** at the prompt and press Enter. Windows “Copy as path” quotes are fine. Add `--lang en` for English. The terminal lists the exact workspace and proposed paths. It creates no report, outputs no approval ID and cannot apply the plan. If the first path is wrong, stop and select again.

只想看看？在这个技能的文件夹里打开终端，运行 `node scripts/home-repo.mjs --inspect`。看到提示后，粘贴你选中的文件夹完整路径，按回车。先核对「工作区」这一行。想请 AI 解释时，只在没有文件操作权限的对话里分享必要内容，先隐去私人路径。

A later setup needs a separate preview and decision. The preview ID identifies a plan, not the person who approved it. If the assistant can run other commands with write access, use the terminal yourself instead. Installation itself creates files in the selected skill directory.

Local inspection and guided setup have been exercised on Windows. A workspace link does not change global instructions. By default [Codex](https://developers.openai.com/codex/guides/agents-md/) starts project instructions at the Git root, so an independent child repository does not inherit a file above that root. Check what each client actually loads before relying on shared instructions.

## Start the skill yourself

Type `/home-repo-init` in Claude Code or `$home-repo-init` in Codex, followed by your request. Starting the skill does not approve changes.

- `/home-repo-init Show me how to inspect my projects folder locally. No changes.`
- `$home-repo-init 只解释我粘贴的检查结果，不操作文件。`
- `/home-repo-init 先预览主工作区，再告诉我怎样接入已有的技能仓库。两步分别确认。`

```text
<workspace>/
  AGENTS.md                   Shared preferences and a scoped pointer
  CLAUDE.md                   Local link or import, optional
  docs/README.md              Shared documentation index
  docs/agents/workspace.md    Rules for this workspace only
  docs/standards/routing.md   Where outputs belong
  docs/tools/                 Tool notes
  docs/guides/                Tutorials
  docs/workflows/             Cross-tool handoffs
  _inbox/                     Unclassified work
  <your projects>/            Untouched
  skills/                     Optional separate repo, not created by this skill
```

## Combine with Skills Monorepo Init

Already have one? Point Home Repo Init at the **parent**. Select your existing skills repository by its folder name. An existing direct link to the repository README is reused; otherwise the planner proposes a small guide linking to that README. If your rules still require a missing guide or point at a different skills repository, review those links first. You can skip this step or add it later.

Starting from scratch? Finish the workspace first. Install the companion only if you want a skills repository:

```sh
npx skills add kinpoe-ray/agent-skills --skill skills-monorepo-init
```

Start `/skills-monorepo-init` in Claude Code or `$skills-monorepo-init` in Codex yourself. Confirm the chosen child path separately. A handoff checks the location; it does not start the companion or approve deployment. That repository can have its own inner `skills/` for source files.

## Local planner

From the installed skill directory, run `node scripts/home-repo.mjs --help` (Node.js 18.3+). For example:

```sh
node scripts/home-repo.mjs --root "<absolute-workspace>" --lang zh
```

This previews without writing. Automatic creation needs a trusted local filesystem that supports hard links, even in import mode. Pause other writers during setup. Add `--skills-dir "<existing-child-name>"` to propose a pointer. Ask for an offline preview, or add `--html "<absolute-report-path.html>"` to create one. Choose a new filename in an existing local folder outside the workspace. The report shows paths and proposed text, so keep it private.

- **Awaiting confirmation.** Review the changes and confirm or decline in the conversation. The agent drops `--html` and uses `--apply <previewId>` with the original workspace options. A changed plan requires a new preview.
- **Review required.** No changes can be applied. Resolve the conflict without discarding your files, then preview again.
- **No changes needed.** Check the result with `--verify`. This checks files and visible references, not the behavior of a live assistant.

After setup, ask for a separate handoff to the skills initializer. For example, to reuse an existing local repository named `skills`:

```sh
node scripts/home-repo.mjs --root "<absolute-workspace>" --lang zh --handoff existing-local --skills-dir skills
```

Use `new` or `existing-remote` only for an unused child path. This produces a read-only proposal, not a link or a deployment. You can add `--html` to inspect it. See [limits and recovery](references/boundaries.md).
