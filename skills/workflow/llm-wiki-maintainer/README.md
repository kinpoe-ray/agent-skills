# LLM Wiki Maintainer

让 Agent 把散落的资料整理成有出处、能持续修订的 Markdown Wiki。**只需选一个本地目录就能开始，无需 Multica 账号。** 已有 Multica Docs 的团队也可以把知识库镜像到本地。每个工作区或独立本地根目录从三种模板中选择一种。

| 模板 | 首页入口 |
| --- | --- |
| A · 个人综合库 | 我的项目、产品线、主题和长期偏好 |
| B · 独立产品库 | 一个产品或产品族的版本、能力、使用方式和政策 |
| C · 团队产品组合库 | 团队目标、多条产品线的职责、交接与共享规范 |

本技能收录在 [kinpoe-ray/agent-skills](https://github.com/kinpoe-ray/agent-skills)。

## 在 Multica 中从 URL 导入

打开「从 URL 导入」，把下面的 skills.sh 地址粘贴到 **Skill URL**，点击「导入」，再将 Skill 绑定给 Agent。

```text
https://skills.sh/kinpoe-ray/agent-skills/llm-wiki-maintainer
```

也可以粘贴 GitHub 子目录地址：

```text
https://github.com/kinpoe-ray/agent-skills/tree/main/skills/workflow/llm-wiki-maintainer
```

如果看到 `SKILL.md not found at the root`，说明导入器查找的是仓库根目录。本技能的入口位于 `skills/workflow/llm-wiki-maintainer/`，复制上面任一完整地址即可。

## 在本地终端安装

```sh
npx skills add kinpoe-ray/agent-skills --skill llm-wiki-maintainer
```

安装后，Claude Code 用 `/llm-wiki-maintainer`，Codex 用 `$llm-wiki-maintainer`。查询和维护都需要主动点名。预览模板不会建库。

> /llm-wiki-maintainer 先预览三个模板。我只想在本地维护自己的知识库，给我看推荐的首页和原始资料放在哪里。

独立本地模式用 Python 3 标准库创建 `Raw/`、`Wiki/`、`index.md`、`AGENTS.md` 和 `log.md`。跨工具交换时可参考 OKF 约定。有 Multica Docs 的团队还可以选用主库加本地镜像，同步需要已登录并具有相应访问权限的 `multica` CLI。文档解析可配合 [Firecrawl Local Docs](https://github.com/kinpoe-ray/agent-skills/tree/main/skills/workflow/firecrawl-local-docs) 使用。

## 扫描本地资料并保存来源清单

从 Skill 目录运行下面的命令。命令只读取 `--vault` 指定的目录，并把来源清单和扫描报告写入 `_llm-system/`。

```sh
python scripts/scan.py --vault <本地资料根目录>
```

默认输出路径如下：

```text
<本地资料根目录>/_llm-system/registry/manifest.json
<本地资料根目录>/_llm-system/logs/scan-report.json
```

扫描会为资料分配稳定的 `source_id`。移动或重命名不会改变这个 ID。内容修改会创建新的版本。复制的文件会进入 `possible_duplicate` 审核事件，不会自动合并。

你可以用 `--manifest` 和 `--report` 指定其他输出路径。命令会自动排除这两个输出文件，避免把扫描结果当成资料。

## 解析来源并保存产物

先运行扫描，再用 manifest 中的 `source_id` 解析一份资料：

```sh
python scripts/parse.py \
  --vault <本地资料根目录> \
  --source-id SRC-000001
```

解析结果保存在下面的目录：

```text
<本地资料根目录>/_llm-system/artifacts/<source_id>/<version_id>/content.md
<本地资料根目录>/_llm-system/artifacts/<source_id>/<version_id>/artifact.json
```

内置适配器支持 UTF-8 的 `.md` 和 `.txt`。DOCX、XLSX、PPTX 和 PDF 通过 Firecrawl Local Docs 的 `extract.py` 适配器处理。需要时可以显式指定脚本：

```sh
python scripts/parse.py \
  --vault <本地资料根目录> \
  --source-id SRC-000001 \
  --extract-script <firecrawl-local-docs>/skills/firecrawl-local-docs/scripts/extract.py
```

解析产物按 `source_id` 和 `version_id` 分目录保存。重复解析同一版本会复用相同产物。已有产物被修改或与本次结果冲突时，命令会报错，不会静默覆盖。

## 生成带出处的 Wiki 草稿

扫描和解析完成后，运行下面的命令：

```sh
python scripts/compile.py --vault <本地资料根目录>
```

命令把草稿写入 `_llm-wiki/generated/`：

```text
_llm-wiki/generated/
├── 00-首页.md
├── review.md
├── index/
│   ├── sources.md
│   ├── path-index.md
│   └── timeline.md
└── sources/
    └── SRC-000001.md
```

每篇来源草稿列出 `source_id`、`version_id`、原件 SHA-256、解析产物路径和原文摘录。草稿不新增结论。多份资料说法不一致时，草稿并列保留各自的原文，由你判断。尚未解析、解析失败或带警告的来源会出现在 `review.md`。

`generated/` 可以随时重建。每次编译都会整体替换这个目录，其中的手工改动会丢失。手工补充的内容写到 `_llm-wiki/curated/`，编译器不会改动这个目录。`generated/` 里没有生成标记文件时，编译器会报错并停止，不覆盖其中的内容。

## 审核和发布到 Multica

刷新审核队列：

```sh
python scripts/review.py refresh --vault <本地资料根目录>
```

查看审核项：

```sh
python scripts/review.py list --vault <本地资料根目录>
```

处理一项审核：

```sh
python scripts/review.py resolve \
  --vault <本地资料根目录> \
  --review-id REV-xxxxxxxxxxxxxxxx \
  --status accepted \
  --note "已人工确认"
```

发布前只做预览：

```sh
python scripts/publish.py preview \
  --vault <本地资料根目录> \
  --workspace-id <Multica 工作区 ID>
```

预览会列出页面、稳定标识和未处理审核项。只要还有 `open` 或 `deferred` 审核项，发布就会被阻止。只有明确加上 `--confirm` 才会调用 Multica CLI：

```sh
python scripts/publish.py publish \
  --vault <本地资料根目录> \
  --workspace-id <Multica 工作区 ID> \
  --confirm
```

默认不会上传。发布失败不会修改本地 manifest、解析产物或 Wiki 草稿。

发布时会为 Multica 调整页面。页面开头的结构化信息区换成一行可搜索的来源标识。页面之间的相对链接换成 Multica 文档引用。指向未发布页面的链接只保留文字。本地文件保持不变。

再次发布时，内容没有变化的页面不会被重写。有变化的页面整页替换。如果有人在 Multica 里手工改过某一页，发布会报错并停在这一页，不覆盖手工修改。发布中途因网络失败时，重跑同一条命令会跳过已完成的页面。

[skills.sh 安装页](https://skills.sh/kinpoe-ray/agent-skills/llm-wiki-maintainer) · [Skill 说明](SKILL.md) · [个人模板](references/personal.md) · [产品模板](references/product.md) · [团队模板](references/team.md)
