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

直接提出文档提取要求即可，也可以说「查看文档解析能力」单独查看菜单。只做本地转换无需 Multica 账号。安装解析器、保存长期偏好、写入 Multica Docs 分别征得同意，已有默认交付偏好不代表写入授权。

| 输入 | 结果里可以回查什么 |
| --- | --- |
| 授权网页或文档下载链接 | 原始链接和提取状态。使用 Firecrawl Local，关闭 Firecrawl 云端回退。 |
| 本地 PDF | 每页的文字层。扫描页可选本地 OCR；含图片或批注的页面会提示核对。需要提取图片时加 `--pdf-images`。 |
| `.docx`、`.xlsx`、`.pptx` | Word 段落和表格、Excel 工作表与单元格、PPT 幻灯片和对象。旧 `.doc`、`.xls`、`.ppt` 需先另存为新格式。 |
| UTF-8 文本或 Markdown | 正文和原件引用。 |

## 在 Multica 中使用

向已绑定 Skill 的资料 Agent 提供授权附件或链接，并指定稳定的来源标识，例如「把这份政策写入 Docs，来源标识用 `exchange-policy`」。同一标识的政策修订后，Agent 可以更新原 Doc。写入使用当前工作区的实际权限。

## 用仓库样例验证

以下命令供克隆了合集仓库的用户在本技能目录（`skills/workflow/firecrawl-local-docs/`）中运行。准备好 Python 和 PyMuPDF 后，生成一份模拟政策，并将它提取到一个新的 Markdown 文件：

```sh
python examples/make_pdf.py 21 examples/fixtures
python scripts/extract.py examples/fixtures/exchange.pdf --source-id demo-exchange --original examples/fixtures/exchange.pdf --output demo-exchange.md
python scripts/extract.py examples/fixtures/mixed-map.pdf --source-id demo-map --original examples/fixtures/mixed-map.pdf --output demo-map.md --pdf-images
```

打开 `demo-exchange.md`，可以看到原件引用和第 1 页的「签收后 21 天内可申请换货」。混排 PDF 默认只提取文字层。含图片或带文字的批注时会返回 2，并在 Markdown 中列出需要核对的页码。以下图片视为装饰，不提示也不导出：占页面面积不超过 1% 的图片（同样大小的内容小图也会被略过），以及在两页以上重复出现、不超过 4% 的同一张图（如页眉 logo）。可搜索扫描件（整页图片加不少于 80 个非空白字符的不可见文字层）也不提示。加 `--pdf-images` 会把图片和整页预览写入与 Markdown 同名的 `.assets` 文件夹，批注以引用块写入 Markdown，页面有批注时附整页预览（表单字段不算批注）。只有矢量线条的流程图、图表没有位图，不提示也不导出。图片文字需要本地 `rapidocr-onnxruntime`。同目录生成的 `scan.pdf` 可用于比较 OCR 开关。Office 附件可用 `examples/make_office.py` 生成；`examples/service.html` 是单页网页抓取样例。

[skills.sh 安装页](https://skills.sh/kinpoe-ray/agent-skills/firecrawl-local-docs) · [完整 Skill 说明](SKILL.md)
