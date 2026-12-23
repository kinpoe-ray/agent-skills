# agent-skills

[![skills.sh](https://skills.sh/b/kinpoe-ray/agent-skills)](https://skills.sh/kinpoe-ray/agent-skills)

Public Agent Skills by [@kinpoe-ray](https://github.com/kinpoe-ray). Each skill is a self-contained folder under `skills/`, grouped by category, with its own setup notes.

## Install

List every skill and choose what you need:

```sh
npx skills add kinpoe-ray/agent-skills
```

Install one skill by name:

```sh
npx skills add kinpoe-ray/agent-skills --skill <skill-name>
```

`npx skills update` updates installed skills. `npx skills update --discover` also installs skills that were added to this repository later.

## Skills

For **Manual only** skills, start your request with `/skill-name` in Claude Code or `$skill-name` in Codex. For example: `/red-cli Preview these links without saving them.` Other hosts may handle discovery differently. Starting a skill does not approve changes.

| Skill | Invocation | What it is for | Docs | License |
|---|---|---|---|---|
| [`firecrawl-local-docs`](skills/workflow/firecrawl-local-docs/SKILL.md) | Auto or manual | Turning authorized web pages, PDFs and Office files into Markdown that keeps source references, page numbers and cell positions. | [Setup](skills/workflow/firecrawl-local-docs/README.md) | None declared |
| [`home-repo-init`](skills/workflow/home-repo-init/SKILL.md) | Manual only | Beta: inspect a multi-project workspace and review proposed shared instructions and document locations before setup. A skills repository is optional. | [Setup](skills/workflow/home-repo-init/README.md) | MIT |
| [`kpr-instabox`](skills/core/kpr-instabox/SKILL.md) | Manual only | Guiding you through InstaBox Free setup, connecting your own Linux machine, running tasks and bringing files back. | [Setup](skills/core/kpr-instabox/README.md) | MIT |
| [`llm-wiki-maintainer`](skills/workflow/llm-wiki-maintainer/SKILL.md) | Manual only | Building and maintaining a source-linked Markdown wiki for personal notes, a product, or a team. | [Setup](skills/workflow/llm-wiki-maintainer/README.md) | None declared |
| [`motion-story`](skills/content/motion-story/SKILL.md) | Auto or manual | Direct original Canvas explainers and posters. Compare synchronized takes at phone size and export offline HTML or MP4. Includes a relit dining scene, customer mix, billing and shading examples. | [Setup](skills/content/motion-story/README.md) | 0BSD |
| [`red-cli`](skills/research/red-cli/SKILL.md) | Manual only | Compare Xiaohongshu (RedNote) links or a JSON list with local archives, then save selected posts and media to Markdown, Obsidian or Notion. Profile listing requires separate session consent. Includes official component checks and a creator beta for mini tools and interactive Skill publishing. | [Setup](skills/research/red-cli/README.md) | MIT |
| [`skills-monorepo-init`](skills/workflow/skills-monorepo-init/SKILL.md) | Manual only | Set up a skills repository or connect another device. Optional Home Repo handoff (beta) checks the destination without authorizing installation. | [Setup](skills/workflow/skills-monorepo-init/README.md) | MIT |
| [`transcribe-any`](skills/workflow/transcribe-any/SKILL.md) | Auto or manual | Transcribing local audio and video to text, offline with Cohere Transcribe 2.0 Nano or through other backends. | [Setup](skills/workflow/transcribe-any/README.md) | MIT |
| [`wechat-channels-download`](skills/core/wechat-channels-download/SKILL.md) | Auto or manual | Downloading a WeChat Channels share link as a checked local MP4, through a local Yuanbao login or a no-login fallback. | [Setup](skills/core/wechat-channels-download/README.md) | MIT |

> **Note for existing users:** The earlier standalone repositories ([`firecrawl-local-docs`](https://github.com/kinpoe-ray/firecrawl-local-docs), [`llm-wiki-maintainer`](https://github.com/kinpoe-ray/llm-wiki-maintainer), [`skills-monorepo-init`](https://github.com/kinpoe-ray/skills-monorepo-init), and [`transcribe-any`](https://github.com/kinpoe-ray/transcribe-any)) have been archived and no longer receive updates. Existing local installations keep working; reinstall from `kinpoe-ray/agent-skills` to receive future updates.

## 中文说明

[@kinpoe-ray](https://github.com/kinpoe-ray) 公开发布的 Agent Skill 都收录在这里。`skills/` 下的每个目录是一个独立技能，按类别分组，附有各自的安装和使用说明。

安装时列出全部技能，自选需要的：

```sh
npx skills add kinpoe-ray/agent-skills
```

只安装其中一个：

```sh
npx skills add kinpoe-ray/agent-skills --skill <技能名>
```

标为「仅手动」的技能需要你主动点名。Claude Code 用 `/技能名`，Codex 用 `$技能名`，例如 `$red-cli 只核对这批链接，先不保存`。其他工具的识别方式可能不同。点名只启动技能，不代表授权执行后续操作。

| 技能 | 调用方式 | 用途 | 文档 | 许可证 |
|---|---|---|---|---|
| [`firecrawl-local-docs`](skills/workflow/firecrawl-local-docs/SKILL.md) | 自动或手动 | 本地解析网页与 Office、PDF 附件，生成带出处的 Markdown，可写入 Multica Docs。 | [安装与使用](skills/workflow/firecrawl-local-docs/README.md) | 未声明 |
| [`home-repo-init`](skills/workflow/home-repo-init/SKILL.md) | 仅手动 | Beta 试用版：先检查多个项目共用的工作区，核对共享指令、文档目录和文件归位规则，再决定是否初始化。技能仓库可选。 | [安装与使用](skills/workflow/home-repo-init/README.md) | MIT |
| [`kpr-instabox`](skills/core/kpr-instabox/SKILL.md) | 仅手动 | 引导申请或绑定自己的 InstaBox 免费云电脑，让 AI 在 Linux 上运行任务、取回文件。 | [安装与使用](skills/core/kpr-instabox/README.md) | MIT |
| [`llm-wiki-maintainer`](skills/workflow/llm-wiki-maintainer/SKILL.md) | 仅手动 | 初始化、维护个人或团队的 Markdown Wiki，支持独立本地目录和 Multica Docs 镜像。 | [安装与使用](skills/workflow/llm-wiki-maintainer/README.md) | 未声明 |
| [`motion-story`](skills/content/motion-story/SKILL.md) | 自动或手动 | 离线制作动态海报和知识短片。为新题试拍两到三种讲法，在手机尺寸对照同一帧，再导出 HTML 或 MP4。附餐桌重拍、客群、核价和建筑案例。 | [安装与使用](skills/content/motion-story/README.md) | 0BSD |
| [`red-cli`](skills/research/red-cli/SKILL.md) | 仅手动 | 核对小红书分享链接或 JSON 清单与本地归档，按笔记 ID 选择保存图文和视频到 Markdown、Obsidian 或 Notion。作者主页盘点需单独授权。另有官方组件检查与创作者 Beta，支持小工具构建与送审、交互发布 Skill。 | [安装与使用](skills/research/red-cli/README.md) | MIT |
| [`skills-monorepo-init`](skills/workflow/skills-monorepo-init/SKILL.md) | 仅手动 | 新建技能仓库或接入已有仓库。可选的 Home Repo 联动（Beta）只核对接入方式和位置，不授权安装。 | [安装与使用](skills/workflow/skills-monorepo-init/README.md) | MIT |
| [`transcribe-any`](skills/workflow/transcribe-any/SKILL.md) | 自动或手动 | 把本地录音和视频转成文字：可用 Cohere Transcribe 2.0 Nano 离线转写，也支持其他后端。 | [安装与使用](skills/workflow/transcribe-any/README.md) | MIT |
| [`wechat-channels-download`](skills/core/wechat-channels-download/SKILL.md) | 自动或手动 | 把微信视频号分享链接下载成校验过的本地 MP4，优先用本机元宝登录，登录失效时走免登录兜底。 | [安装与使用](skills/core/wechat-channels-download/README.md) | MIT |

> **旧仓库迁移说明：** 早先单独发布的 4 个仓库（[`firecrawl-local-docs`](https://github.com/kinpoe-ray/firecrawl-local-docs)、[`llm-wiki-maintainer`](https://github.com/kinpoe-ray/llm-wiki-maintainer)、[`skills-monorepo-init`](https://github.com/kinpoe-ray/skills-monorepo-init)、[`transcribe-any`](https://github.com/kinpoe-ray/transcribe-any)）均已归档，不再更新。之前已安装的旧版仍可继续使用；如需获取后续更新，请改从 `kinpoe-ray/agent-skills` 重新安装。

## Licenses

每个技能保留各自的许可证和署名，见技能目录内的 `LICENSE` 文件（如有）。表中「未声明」表示该技能还没有指定许可证。

Each skill keeps its own license and attribution; see the `LICENSE` file inside the skill folder where one is provided.
