# red-cli · 小红书盘点与归档

给出小红书分享文案或 JSON 清单，先核对本地 Markdown / Obsidian 归档，再按 ID 挑选要保存的笔记。也可以和以前一样直接保存到本地、Notion 或两处。

> /red-cli 核对这批链接，列出本地没有的攻略。先别下载图片或写入 Notion。

> $red-cli 把我选中的三篇存到 Obsidian，补全之前的预览，保留我的批注。

## 安装

准备 Node.js 22 或更高版本。运行以下命令，按提示选择要使用的 Agent。

```sh
npx skills add kinpoe-ray/agent-skills --skill red-cli
```

也可以将整个 `red-cli` 文件夹放入 `~/.agents/skills/` 或 `~/.claude/skills/`。重新载入技能后显式调用 `$red-cli`。默认流程只用 Node.js 内置模块，选用已有登录会话盘点主页时另需 Python 环境，以下命令均在技能目录运行。

这是原 `kpr-xhs-saver` 的升级版。Claude Code 用 `/red-cli`，Codex 用 `$red-cli`。无需安装同名全局命令。旧的 `node scripts/cli.mjs`、`node scripts/doctor.mjs` 入口在新目录中仍可用。配置目录和 Cloudinary 媒体前缀保持原名，无需搬迁归档。

## 先核对，再保存

**第一步：选择清单来源。** 下面两种都不用登录。读取作者主页需[单独授权](#可选的作者主页盘点)。 以下示例都核对一个已有本地目录。只想生成清单时去掉 `--target local --dir "<目录绝对路径>"`。如果已配置默认本地目录，保留 `--target local` 即可。有自定义 `--notes` 等规则时，核对与保存应使用相同参数。

```sh
# 匿名读取给定链接的网页，不下载图片、视频，不访问 Notion
node red-cli profile --links links.txt --target local --dir "<目录绝对路径>" --out checked.json

# 或完全离线导入 JSON
node red-cli profile --file notes.json --target local --dir "<目录绝对路径>" --out checked.json
```

`--file` 和 `--links` 都支持 `-` 从标准输入读取。`--out` 只新建，不覆盖；省略时向标准输出写 JSON。`--user` 接受 24 位小写十六进制作者 ID 或完整主页 URL，在 `--file` 和 `--links` 模式仅核对身份，不会访问主页。可导入上一次生成的清单、笔记数组或以下 JSON：

```json
{"author_id":"aaaaaaaaaaaaaaaaaaaaaaaa","notes":[{"note_id":"111111111111111111111111","title":"示例"}]}
```

`count` 是去重后的笔记数，`duplicates` 包括重复输入及展开后指向同一 ID 的链接。`archive_counts` 分别统计新增 `new`、已有 `existing`、仅预览 `preview`、本地作者冲突 `conflict`。重新核对时从本地读取当前状态，不沿用清单里的旧标记。

`--links` 只匿名读取给定的单篇分享链接，不登录、不读取浏览器会话、不自动翻页。`complete: false` 表示这不是作者的完整历史。遇到登录、验证或访问限制立即停止，保留已核对的结果；检查 `failures` 和 `unread`。有失败、未读或没有可用条目时命令非零退出。

**第二步：确认范围后保存。** `--dry-run` 只预览选中项。多选重复 `--id`，整批用 `--all`。已有归档按目标跳过；只有加 `--complete-preview` 才会补全预览。

```sh
node red-cli save --manifest checked.json --id 111111111111111111111111 --dry-run
node red-cli save --manifest checked.json --id 111111111111111111111111 --target local --dir "<目录绝对路径>"
```

- 清单保留规范网址和无参数的分享短链，不存 `xsec_token`。如果输入是带参数的完整链接，保存时加 `--links links.txt`，只为已选 ID 在内存中补回原始参数。请妥善保管原始文案及清单。裸链接失效时，可提供新分享链接或用 `--html` 导入一篇已打开的网页。
- 正式保存需要预期作者，缺少时先核对再用 `--user` 指定。网页必须确认笔记和作者 ID；只拿到网页摘要或身份不符时不写入。发现本地作者冲突时，本地或双目标保存会跳过该条，先人工核对。

## 可选的作者主页盘点

**即使只读，自动访问也可能导致账号受限或封号。** 建议只用本人不常用的小号（非主力号），避免主账号。小号也有风险，遇到限制请停下，不换号重试。默认不用登录会话，也不自动登录、读取浏览器 Cookie 或安装组件。

`--user` 指要查看的作者，**不能选择登录账号**。先在本机核对第三方工具保存的是哪个账号。虚拟环境只隔离依赖，不隔离账号。无法确认时用 `--file` 或 `--links`。通过 Agent 操作时，先确认本次的工具、账号会话、主页及页数。手动执行时，`--allow-session` 就是授权，不会再次弹窗。

两个第三方包都会注册同名 `xhs` 命令，不能混装。将 `KPR_XHS_VENV` 指向可信的独立 Python 3.10+ 虚拟环境绝对路径，仅使用其已有会话。缺少环境时需另行准备；不需要此功能时不必安装。

- `xhs-cli==0.1.4`：需要 `camoufox==0.5.9` 以及已准备好的浏览器和模型。只取首页，返回 `first_page_only`，不代表已读完。
- `xiaohongshu-cli==0.6.4`：支持分页，`--max-pages` 为 1 至 100，省略时上限为 10。建议先确认小范围结果。

```sh
# 二选一，仅在确认账号与风险后执行
node red-cli profile --provider xhs-cli --user <作者ID> --allow-session --out first.json
node red-cli profile --provider xiaohongshu-cli --user <作者ID> --max-pages 2 --allow-session --out pages.json
```

只生成清单，不写入 Notion、不下载媒体；可加 `--target local --dir "<目录绝对路径>"` 核对本地。清单不含会话、翻页游标或私有查询参数。按 ID 保存仍匿名读取，可能需补充分享链接或网页，不能保证每条都能下载。

`complete: true` 只表示本次可见列表明确到末页，不是历史发布总量。未到末页时非零退出并保留部分结果。`page_limit` 达到页数上限，`stalled` 无新增或游标循环，`empty_page` 空页，`unknown_next` 缺分页依据，`invalid_page` 身份或格式异常，`session_required` 会话不可用，`environment_error` 环境不符，`provider_error` 查询失败。环境路径等前置检查失败时不会生成清单。第三方服务的真实登录分页尚未实测。

## 选择保存位置

首次保存先选择目标；发现历史凭据不等于同意上传。`setup` 用于记住默认值，临时保存请直接在 `save` 上指定目标。`profile` 只核对本地，选 Notion 时会在正式保存阶段按原文 URL 查询已有记录。

**本地或 Obsidian**　选择一个已有目录，替换下面的占位符。Agent 会先看目录里的归档说明、剪藏模板和附件偏好。仅本地归档可跳过云端账号配置。

```sh
node red-cli setup --target local --dir "<文件夹或仓库绝对路径>"
```

**Notion**　使用你自己的 Notion 数据库和 Cloudinary 账户。正文写入数据库，图片和视频上传到 Cloudinary，Notion 引用外链。持有链接的人可查看媒体，费用计入你的账户。运行下面的命令生成本机配置模板，按[图床和数据库配置指南](references/notion.md)填写后再检查。首次提示缺少字段时可以直接编辑提示中的文件。

```sh
node red-cli setup --target notion
node red-cli doctor
```

**两处都存**　保存一份本地文件，同时在 Notion 创建页面。媒体会上传到你的 Cloudinary，持有媒体链接的人可访问。存储和流量计入你的账户。

```sh
node red-cli setup --target both --dir "<文件夹或仓库绝对路径>"
```

再次运行 `setup` 可改默认位置。临时只存本地时，在 `save` 后加 `--target local --dir "<目录>"`。临时换数据库时用 `--target notion --database "<数据库链接或 ID>"`。

## 本地存放规则

在已有 `Clippings/` 的 Obsidian 库中，脚本默认按标题保存 Markdown，使用 `[[Clippings]]` 分类、作者双链、来源、剪藏日期、发布日期和主题列表。每篇的媒体集中在附件目录的独立子目录里，正文使用相对链接。附件路径优先取自 Obsidian 设置，其次采用已有的 `Attachments/`。普通文件夹缺少规则时沿用 `XHS/年份/保存日期-标题-笔记ID/note.md`。

如果你的库把外部文章归入「资料/剪藏」，图片放在「素材」，可用以下命令记住偏好。

```sh
node red-cli setup --target local --dir "<库的绝对路径>" --notes "资料/剪藏" --attachments "素材" --filename "{date} {title}" --category "剪藏"
```

`--notes .` 将 Markdown 直接放在所选目录。`--filename` 支持 `{title}`、`{author}`、`{date}`（本地保存日期）和 `{id}`，扩展名自动添加。仅临时指定时把参数加到 `save`。`node red-cli doctor --offline` 可检查实际路径。更换目录时，脚本会重新判断布局。自然语言规则由 Agent 阅读，独立运行脚本时请用上述参数表达自定义约定。

## 预览与保存

把分享文案放在 UTF-8 文件中，或通过标准输入传递。预览只在本机提取并初步去重。保存时会访问小红书，短链接展开后按笔记 ID 再去重。

```sh
node red-cli save --file links.txt --dry-run
node red-cli save --file links.txt
```

脚本会报告两个目标各自的新增、已有和失败数量。重试时再次提交同一份文案。完整链接优先检查本地笔记和数据库中的 URL，跳过已有归档，保留用户编辑。短链需要先联网展开。剪藏文件改名后保留 `note_id` 即可在同一目录去重。旧版按年归档的目录需同时保留末尾的 `-笔记ID`。

如果只取到了网页预览，脚本会明确提示。拿到有效分享链接后，用 `node red-cli save --complete-preview "<分享链接>"` 在原文件或页面末尾追加完整原文和媒体，保留原有批注。已完整保存的笔记会跳过，尚未归档的笔记会新增。受限页面、视频源失效、图床容量不足等情况可能导致保存失败。[查看补救方法](references/fallback.md)

## 配置文件

Windows 使用 `%APPDATA%\kpr-xhs-saver`，macOS 和 Linux 默认使用 `~/.config/kpr-xhs-saver`，也支持 `XDG_CONFIG_HOME`。`config.json` 记住目标，`.env` 用于云端凭据。设置 `KPR_XHS_HOME` 可指定独立配置目录。分享安装包时只分发原始代码和空白模板。

## 贡献与测试

感谢 [Swagee4499](https://github.com/Swagee4499) 在 [PR #1](https://github.com/kinpoe-ray/agent-skills/pull/1) 提供清单、按 ID 归档和离线测试实现。按 [Issue #2](https://github.com/kinpoe-ray/agent-skills/issues/2) 将默认的纯 Node.js 流程和可选的主页盘点分开。

在包含测试的源码目录运行 `node --test tests/profile.test.mjs`，可选桥接测试用 `python -I -B -X utf8 tests/profile_bridge_test.py -v`。测试使用临时目录、模拟网页和模拟云端响应，不需要真实账号。
