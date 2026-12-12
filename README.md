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

| Skill | What it is for | Docs | License |
|---|---|---|---|
| [`firecrawl-local-docs`](skills/workflow/firecrawl-local-docs/SKILL.md) | Turning authorized web pages, PDFs and Office files into Markdown that keeps source references, page numbers and cell positions. | [Setup](skills/workflow/firecrawl-local-docs/README.md) | None declared |
| [`llm-wiki-maintainer`](skills/workflow/llm-wiki-maintainer/SKILL.md) | Building and maintaining a source-linked Markdown wiki for personal notes, a product, or a team. | [Setup](skills/workflow/llm-wiki-maintainer/README.md) | None declared |
| [`skills-monorepo-init`](skills/workflow/skills-monorepo-init/SKILL.md) | Setting up a multi-device Agent Skills monorepo: onboarding a new device or scaffolding a new repository. | [Setup](skills/workflow/skills-monorepo-init/README.md) | MIT |
| [`transcribe-any`](skills/workflow/transcribe-any/SKILL.md) | Transcribing local audio and video to text, offline with Cohere Transcribe 2.0 Nano or through other backends. | [Setup](skills/workflow/transcribe-any/README.md) | MIT |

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

| 技能 | 用途 | 文档 | 许可证 |
|---|---|---|---|
| [`firecrawl-local-docs`](skills/workflow/firecrawl-local-docs/SKILL.md) | 本地解析网页与 Office、PDF 附件，生成带出处的 Markdown，可写入 Multica Docs。 | [安装与使用](skills/workflow/firecrawl-local-docs/README.md) | 未声明 |
| [`llm-wiki-maintainer`](skills/workflow/llm-wiki-maintainer/SKILL.md) | 初始化、维护个人或团队的 Markdown Wiki，支持独立本地目录和 Multica Docs 镜像。 | [安装与使用](skills/workflow/llm-wiki-maintainer/README.md) | 未声明 |
| [`skills-monorepo-init`](skills/workflow/skills-monorepo-init/SKILL.md) | 在多台设备上管理 Agent Skill：把新设备接入现有的 skills monorepo，或从模板初始化一个新的。 | [安装与使用](skills/workflow/skills-monorepo-init/README.md) | MIT |
| [`transcribe-any`](skills/workflow/transcribe-any/SKILL.md) | 把本地录音和视频转成文字：可用 Cohere Transcribe 2.0 Nano 离线转写，也支持其他后端。 | [安装与使用](skills/workflow/transcribe-any/README.md) | MIT |

## Licenses

每个技能保留各自的许可证和署名，见技能目录内的 `LICENSE` 文件（如有）。表中「未声明」表示该技能还没有指定许可证。

Each skill keeps its own license and attribution; see the `LICENSE` file inside the skill folder where one is provided.
