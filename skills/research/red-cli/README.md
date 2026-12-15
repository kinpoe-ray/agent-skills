# red-cli · 小红书盘点与归档

给出小红书分享文案或 JSON 清单，先核对本地 Markdown / Obsidian 归档，再按 ID 挑选要保存的笔记。也可以和以前一样直接保存到本地、Notion 或两处。

> /red-cli 核对这批链接，列出本地没有的攻略。先别下载图片或写入 Notion。

> $red-cli 把我选中的三篇存到 Obsidian，补全之前的预览，保留我的批注。

## 安装

准备 Node.js 22 或更高版本。运行以下命令，按提示选择要使用的 Agent。

```sh
npx skills add kinpoe-ray/agent-skills --skill red-cli
```

也可以将整个 `red-cli` 文件夹放入 `~/.agents/skills/` 或 `~/.claude/skills/`。重新载入技能后显式调用 `$red-cli`。默认流程只用 Node.js 内置模块，主页盘点按需准备独立运行时，以下命令均在技能目录运行。

这是原 `kpr-xhs-saver` 的升级版。Claude Code 用 `/red-cli`，Codex 用 `$red-cli`。无需安装同名全局命令。旧的 `node scripts/cli.mjs`、`node scripts/doctor.mjs` 入口在新目录中仍可用。配置目录和 Cloudinary 媒体前缀保持原名，无需搬迁归档。

## 创作者 Beta

这是第三方适配器，连接小红书正式环境。使用已安装的官方工具，不附带官方源码，不自动安装。原有笔记命令不依赖这些组件。

```sh
node red-cli app --help
node red-cli skill --help
node red-cli app build --dir "./dist" --out "./tool.zip"
```

支持查询小工具、静态目录打包、上传、扫码预览、送审和 Skill 交互发布。小工具写入默认只生成计划。送审还需同一草稿的预览回执和本人明确批准。Skill 提交只接受交互终端确认。当前不支持修改线上资料。见[安装前提、命令和确认流程](references/creator.md)。

## 检查官方组件更新

```sh
node red-cli official list
node red-cli official check
node red-cli official check --creator --json
```

`list` 和 `check --offline` 只查本机。普通 `check` 用 curl 查询 npm 的 `latest` 和 GitHub 公开库的 `main`。它不会登录小红书。小工具打包、管理和 Skill 上传这三个创服版 Skill 必须另查后台；公开版有相似功能不代表可以替换。

`--creator` 仅在你允许使用当前 Ego Lite 登录态时使用。需要 `ego-browser`、curl 和 Python 3（Windows 用 `python`，其他平台用 `python3`）。它在独立空间读取两个创作入口，只下载口令中允许的公开地址，在内存核对 ZIP，不执行口令、登录、选择上传文件或更新组件。页面、权限或工具不兼容时会提示核对失败。使用前先确认 Ego 已登录目标创作者账号。该选项与作者盘点会话无关。

- 本机检查范围是两个用户级技能目录和一个 npm 前缀。默认前缀是 `LOCALAPPDATA` 下的 `xhs-official-skills/npm-prefix`，无该变量时改用用户主目录。可用 `RED_CHECK_PREFIX` 指定 npm 前缀。未发现不代表全盘未安装。
- npm 只比版本号，不把 Beta 当正式版。GitHub 比 `red-minitool/minitool-public-skill` 中 `minitool-cli`、`minitool-h5-builder`、`minitool-official-publish-bar` 的文件内容，不代表已绑定项目锁或 `main` 没有测试版。创服版按相对路径和文件 SHA-256 比较。没有可靠版本顺序时只报内容不同。
- `--json` 分宿主输出 `rows`，`conflicts` 提醒同名但内容不同的副本。`--baseline <文件>` 可传入上回的 JSON，只用同来源、同宿主且上回核对一致的 Skill 作为参照。`localChanged` 和 `upstreamChanged` 分别表示本机和远端相对该参照有变化。基线不会自动保存或覆盖。
- 退出码 1 表示参数或输入错误，2 表示有来源或文件核对失败。0 表示检查已结束，仍需阅读各项的未确认、冲突或差异提示。检查本身不安装或发布。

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

**首次使用先检查组件。** 不需要先配置归档位置。下面两条命令分开执行，第二条仅在未就绪且同意下载后运行。

```sh
node red-cli doctor --profile --offline
node red-cli profile --prepare-profile
```

准备命令从官方发布渠道下载并校验安装工具、独立的 Python 3.12.13 和固定版本的依赖。需要系统自带的 `curl`、`tar` 和网络，无须预装 Python 或其他小红书命令。组件保存在[用户配置目录](#配置文件)的 `profile-runtime` 下，不修改系统 PATH，不安装浏览器。检查通过后才启用新环境。已就绪时可断网重复执行。若上次准备异常中断，先确认 `profile-runtime/prepare.lock` 记录的进程已退出，再移除该锁文件重试。修复后会保留已停用的旧环境，避免影响仍在执行的任务。

提供 Windows x64、macOS Apple 芯片和 Intel、Linux x64（glibc）依赖清单。实际兼容性还取决于操作系统版本和二进制包可用性。其他平台仍可用分享链接和 JSON。Windows 已验证隔离安装，主页和扫码测试使用模拟响应，无法保证平台始终允许访问。

**登录由你本人操作。** 首次使用时在本机交互终端的技能目录运行 `node red-cli login`，用小红书 App 扫码并确认账号。确认成功后，red-cli 会把会话保存为用户配置目录下的 `profile-session.json`，替换此前由 red-cli 保存的会话。该文件未加密，请勿发送给 Agent、同步或公开。只在自己的设备上使用。会话最长使用 7 天，也可能提前失效。若要清除本地登录，删除这一个文件，并在平台上管理已授权的设备。

已登录时可在自己的终端执行 `node red-cli account --allow-session`，联网查看昵称和 ID 末四位。无法确认会话归属时请停止。不要转发二维码、账号信息或 Cookie。

**单独授权本次读取。** `--user` 指目标作者。可传作者 ID 或完整主页网址。`--max-pages` 为 1 至 100，默认最多 10 页。手动运行时 `--allow-session` 即本次授权，不会再次弹窗。

```sh
node red-cli profile --user <作者ID> --max-pages 2 --allow-session --out pages.json
```

只生成清单，不写入 Notion、不下载媒体。可加 `--target local --dir "<目录绝对路径>"` 核对本地。清单不含会话、翻页游标或私有查询参数。按 ID 保存仍匿名读取，可能需补充分享链接或网页，不能保证每条都能下载。

`complete: true` 仅表示本次可见列表明确到末页，无法推断历史发布总量。未到末页时会非零退出，保留之前已读的条目。请查看 `stop_reason`。

- `access_limited` 或 `verification_required` 表示访问受限或需要验证。首次遇到就停止，不自动重试或换号。
- `session_required` 表示缺少会话、会话变更或已过期。`environment_error` 表示组件不可用。`provider_error` 表示查询失败。
- `page_limit` 表示已到页数上限，`stalled` 表示没有新增或游标循环，`empty_page` 表示空页，`unknown_next` 表示缺少继续翻页的依据，`invalid_page` 表示身份或格式异常。

**已有环境兼容。** 旧自动化可继续用 `--provider xiaohongshu-cli`。只支持首屏的 `--provider xhs-cli` 已停用。将它替换为 `--max-pages 1` 保留原读取范围，增加页数前需重新确认。没有托管环境时可复用 `KPR_XHS_VENV` 指定的可信 Python 3.10+ 独立环境，要求仅安装一个读取器 `xiaohongshu-cli==0.6.4`。要复用旧工具已保存的会话，请本人在本机运行 `node red-cli login --use-saved`。该命令联网核对身份，成功后会把会话写入新版文件，保留原有效期。日常读取不会回退到旧会话，也不读取浏览器。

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

在包含测试的源码目录运行 `node --test tests/*.test.mjs`，可选桥接测试用 `python -I -B -X utf8 tests/profile_bridge_test.py -v`。在已准备的独立环境中还可用其 Python 运行 `-I -B -X utf8 tests/profile_installed.py -v`。测试使用临时目录、模拟网页和模拟云端响应，不需要真实账号。
