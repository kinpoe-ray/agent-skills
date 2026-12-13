# KPR · 小红书笔记保存

把小红书分享文案整段粘给 Agent，单条、批量都可以。第一次选好保存位置，后续直接粘贴链接。

> $kpr-xhs-saver 把下面几篇攻略存到我的 Obsidian 仓库。以后默认存这里。

## 安装

准备 Node.js 22 或更高版本。运行以下命令，按提示选择要使用的 Agent。

```sh
npx skills add kinpoe-ray/agent-skills --skill kpr-xhs-saver
```

也可以将整个 `kpr-xhs-saver` 文件夹放入 `~/.agents/skills/` 或 `~/.claude/skills/`。重新载入技能后显式调用 `$kpr-xhs-saver`。脚本只用 Node.js 内置模块，以下命令均在技能目录运行。

## 选择保存位置

**本地或 Obsidian**　选择一个已有目录，替换下面的占位符。Agent 会先看目录里的归档说明、剪藏模板和附件偏好。仅本地归档可跳过云端账号配置。

```sh
node scripts/cli.mjs setup --target local --dir "<文件夹或仓库绝对路径>"
```

**Notion**　使用你自己的 Notion 数据库和 Cloudinary 账户。运行下面的命令生成本机配置模板，按[图床和数据库配置指南](references/notion.md)填写后再检查。首次提示缺少字段时可以直接编辑提示中的文件。

```sh
node scripts/cli.mjs setup --target notion
node scripts/doctor.mjs
```

**两处都存**　保存一份本地文件，同时在 Notion 创建页面。媒体会上传到你的 Cloudinary，持有媒体链接的人可访问。存储和流量计入你的账户。

```sh
node scripts/cli.mjs setup --target both --dir "<文件夹或仓库绝对路径>"
```

再次运行 `setup` 可改默认位置。临时只存本地时，在 `save` 后加 `--target local --dir "<目录>"`。临时换数据库时用 `--target notion --database "<数据库链接或 ID>"`。

## 本地存放规则

在已有 `Clippings/` 的 Obsidian 库中，脚本默认按标题保存 Markdown，使用 `[[Clippings]]` 分类、作者双链、来源、剪藏日期、发布日期和主题列表。每篇的媒体集中在附件目录的独立子目录里，正文使用相对链接。附件路径优先取自 Obsidian 设置，其次采用已有的 `Attachments/`。普通文件夹缺少规则时沿用 `XHS/年份/保存日期-标题-笔记ID/note.md`。

如果你的库把外部文章归入「资料/剪藏」，图片放在「素材」，可用以下命令记住偏好。

```sh
node scripts/cli.mjs setup --target local --dir "<库的绝对路径>" --notes "资料/剪藏" --attachments "素材" --filename "{date} {title}" --category "剪藏"
```

`--notes .` 将 Markdown 直接放在所选目录。`--filename` 支持 `{title}`、`{author}`、`{date}`（本地保存日期）和 `{id}`，扩展名自动添加。仅临时指定时把参数加到 `save`。`doctor.mjs --offline` 可检查实际路径。更换目录时，脚本会重新判断布局。自然语言规则由 Agent 阅读，独立运行脚本时请用上述参数表达自定义约定。

## 预览与保存

把分享文案放在 UTF-8 文件中，或通过标准输入传递。预览只在本机提取并初步去重。保存时会访问小红书，短链接展开后按笔记 ID 再去重。

```sh
node scripts/cli.mjs save --file links.txt --dry-run
node scripts/cli.mjs save --file links.txt
```

脚本会报告两个目标各自的新增、已有和失败数量。重试时再次提交同一份文案。完整链接优先检查本地笔记和数据库中的 URL，跳过已有归档，保留用户编辑。短链需要先联网展开。剪藏文件改名后保留 `note_id` 即可在同一目录去重。旧版按年归档的目录需同时保留末尾的 `-笔记ID`。

如果只取到了网页预览，脚本会明确提示。拿到有效分享链接后，用 `node scripts/cli.mjs save --complete-preview "<分享链接>"` 在原文件或页面末尾追加完整原文和媒体，保留原有批注。已完整保存的笔记会跳过，尚未归档的笔记会新增。受限页面、视频源失效、图床容量不足等情况可能导致保存失败。[查看补救方法](references/fallback.md)

## 配置文件

Windows 使用 `%APPDATA%\kpr-xhs-saver`，macOS 和 Linux 默认使用 `~/.config/kpr-xhs-saver`，也支持 `XDG_CONFIG_HOME`。`config.json` 记住目标，`.env` 用于云端凭据。设置 `KPR_XHS_HOME` 可指定独立配置目录。分享安装包时只分发原始代码和空白模板。
