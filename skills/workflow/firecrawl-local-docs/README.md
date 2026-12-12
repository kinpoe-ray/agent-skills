# Firecrawl Local Docs

把授权网页、PDF、Word、Excel 和 PowerPoint 转成带出处的 Markdown。PDF 保留页码，Excel 保留工作表和单元格位置。你可以把 Markdown 留在本地，也可以让 Agent 写入 Multica Docs，方便其他人检索并引用。

本技能收录在 [kinpoe-ray/agent-skills](https://github.com/kinpoe-ray/agent-skills)。

## 在 Multica 中从 URL 导入

打开「从 URL 导入」，把下面的 skills.sh 地址粘贴到 **Skill URL**，点击「导入」，再将 Skill 绑定给 Agent。

```text
https://skills.sh/kinpoe-ray/agent-skills/firecrawl-local-docs
```

也可以粘贴 GitHub 子目录地址：

```text
https://github.com/kinpoe-ray/agent-skills/tree/main/skills/workflow/firecrawl-local-docs
```

如果看到 `SKILL.md not found at the root`，说明导入器查找的是仓库根目录。本技能的入口位于 `skills/workflow/firecrawl-local-docs/`，复制上面任一完整地址即可。

## 在本地终端安装

```sh
npx skills add kinpoe-ray/agent-skills --skill firecrawl-local-docs
```

安装后，选一份 PDF，把文件交给 Agent：

> 把这份 PDF 转成 Markdown，保留页码和出处，结果放在本地。先告诉我这台电脑能用哪些能力。

Agent 会在实际执行任务的机器上检查依赖，展示可用格式和缺项。你可以说「只补齐 PDF」或「这次跳过 OCR」。安装命令只安装 Skill；解析器按需配置。使用本地文件和 Markdown 输出无需 Multica 账号。

| 输入 | 结果里可以回查什么 |
| --- | --- |
| 授权网页或文档下载链接 | 原始链接和提取状态。使用 Firecrawl Local，关闭 Firecrawl 云端回退。 |
| 本地 PDF | 每页的文字层。扫描页可选本地 OCR；缺页会标明。 |
| `.docx`、`.xlsx`、`.pptx` | Word 段落和表格、Excel 工作表与单元格、PPT 幻灯片和对象。旧 `.doc`、`.xls`、`.ppt` 需先另存为新格式。 |
| UTF-8 文本或 Markdown | 正文和原件引用。 |

## 在 Multica 中使用

向已绑定 Skill 的资料 Agent 提供授权附件或链接，并指定稳定的来源标识，例如「把这份政策写入 Docs，来源标识用 `exchange-policy`」。同一标识的政策修订后，Agent 可以更新原 Doc。写入使用当前工作区的实际权限。

## 用仓库样例验证

以下命令供克隆了合集仓库的用户在本技能目录（`skills/workflow/firecrawl-local-docs/`）中运行。准备好 Python 和 PyMuPDF 后，生成一份模拟政策，并将它提取到一个新的 Markdown 文件：

```sh
python examples/make_pdf.py 21 examples/fixtures
python skills/firecrawl-local-docs/scripts/extract.py examples/fixtures/exchange.pdf --source-id demo-exchange --original examples/fixtures/exchange.pdf --output demo-exchange.md
```

打开 `demo-exchange.md`，可以看到原件引用和第 1 页的「签收后 21 天内可申请换货」。同目录生成的 `scan.pdf` 可用于比较 OCR 开关。Office 附件可用 `examples/make_office.py` 生成；`examples/service.html` 是单页网页抓取样例。

[skills.sh 安装页](https://skills.sh/kinpoe-ray/agent-skills/firecrawl-local-docs) · [完整 Skill 说明](SKILL.md)
