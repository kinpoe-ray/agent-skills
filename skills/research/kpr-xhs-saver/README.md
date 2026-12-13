# red-cli · KPR 小红书盘点与归档

`red-cli` 是 `/kpr-xhs-saver` 内置的本地命令，不是需要另装的同名软件。在技能目录执行 `node red-cli --help`，也可以用 Git Bash 的 `./red-cli` 或 Windows 的 `.\red-cli.cmd`。未修改全局 PATH。旧入口 `node scripts/cli.mjs` 和 `node scripts/doctor.mjs` 继续可用。下文的 `xhs-cli` 和 `xiaohongshu-cli` 是可选的第三方数据源包名，不是新命令。

把小红书分享文案整段粘给 Agent，单条、批量都可以。也可以先盘点一个作者当前可见的笔记，核对本地已有内容，再挑选要保存的原文。两种流程都只用 `kpr-xhs-saver`。

`red-cli` 默认以未登录方式读取公开分享的笔记，不使用你的小红书账号，也不读取浏览器或客户端会话。识别到登录页、安全验证或访问限制会停止整批，失效链接或误传的主页仅跳过该条。现有主页分页工具需要你另行授权使用已有会话，详见[可选联网盘点](#可选联网盘点)。

> /kpr-xhs-saver 用我提供的主页 JSON 核对本地，先列出新增、已有、只有预览的笔记，暂不保存原文。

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
node red-cli setup --target local --dir "<文件夹或仓库绝对路径>"
```

**Notion**　使用你自己的 Notion 数据库和 Cloudinary 账户。运行下面的命令生成本机配置模板，按[图床和数据库配置指南](references/notion.md)填写后再检查。首次提示缺少字段时可以直接编辑提示中的文件。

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

把分享文案放在 UTF-8 文件中，或通过标准输入传递。支持 `xhslink.com`、`xhslink.cn` 短链以及带分享参数的 `/explore/`、`/discovery/item/` 笔记链接。预览只在本机提取并初步去重。保存时会匿名访问小红书移动页，短链接展开后按笔记 ID 再去重。遇到登录、安全验证或访问限制时停止整批并报告尚未处理的条数。

```sh
node red-cli save --file links.txt --dry-run
node red-cli save --file links.txt
```

脚本会报告两个目标各自的新增、已有和失败数量。重试时再次提交同一份文案。完整链接优先检查本地笔记和数据库中的 URL，跳过已有归档，保留用户编辑。短链需要先联网展开。剪藏文件改名后保留 `note_id` 即可在同一目录去重。旧版按年归档的目录需同时保留末尾的 `-笔记ID`。

如果只取到了网页预览，脚本会明确提示。拿到有效分享链接后，用 `node red-cli save --complete-preview "<分享链接>"` 在原文件或页面末尾追加完整原文和媒体，保留原有批注。已完整保存的笔记会跳过，尚未归档的笔记会新增。受限页面、视频源失效、图床容量不足等情况可能导致保存失败。[查看补救方法](references/fallback.md)

## 主页清单和增量归档

单篇、分享文案、离线清单、分享链接清单、预览和清单保存都只需 Node.js，不依赖 Python 或小红书登录。清单记录的是线索，不是正文。本人、其他作者都按作者 ID 处理，不按昵称匹配。每份清单建议只对应一个主页。

**匿名访问边界（不登录时，2026-12 实测，可能随平台策略变化）：**

| 场景 | 无需登录能否完成 | 说明 |
|---|---|---|
| 有效的公开笔记分享链接（`xhslink.com` / `xhslink.cn` 短链，或带 `xsec_token` + `xsec_source` 的笔记链接） | 可以 | 移动页返回标题、正文、作者 ID、发布时间、标签、图片与视频流；图片和视频流已抽样确认可读，完整落盘经离线模拟测试验证 |
| `profile --links` 核对一批分享链接 | 可以 | 逐条匿名读取并生成清单，与本地比对，不展开主页，遇登录、验证或访问限制即停并提醒 |
| `profile --file` 离线导入与本地核对 | 可以 | 完全离线，不访问网络 |
| 不带分享参数的规范笔记链接 | 本机样本不行 | 本次样本返回 404。请改用 App 重新分享的链接，或用 `--html` 导入已打开的网页 |
| 已过期的分享链接 | 不行 | 导向 404 或首页（并非所有旧链接都会过期，逐条以实际结果为准） |
| 作者主页发布清单与分页 | 未验证到可靠匿名分页 | 裸主页转到登录页或安全验证页。一次主页分享样本仅返回 6 张卡片，32 位标识无法核验为真实笔记 ID。现有 `--provider` 需要另行授权使用已有登录会话 |

**第一步（方式 A）：离线导入。** 使用本机已有的 UTF-8 JSON，`--file -` 读取标准输入。只消费结构化字段，不从文案推断 ID。支持下文两种 `user-posts --json` 输出、长名版 `my-notes --json` 的 `data.notes` / `data.note_list` 以及 KPR v1 清单。也可以自行准备最小输入，例如：

```json
{"notes":[{"note_id":"111111111111111111111111","title":"示例"}]}
```

```sh
node red-cli profile --file source.json --user aaaaaaaaaaaaaaaaaaaaaaaa --out inventory.json
node red-cli profile --file inventory.json --target local --dir "<目录绝对路径>" --out checked.json
```

**第一步（方式 B）：匿名核对分享链接。** 还没有离线 JSON、也不希望登录时，可以把 App 复制出来的多条笔记分享文案放进文件，用 `--links`（或 `--links -`）逐条匿名读取、去重并与本地比对。输出清单的 `stop_reason` 为 `link_selection`，`complete` 为 `false`，并对短链条目保留无参数的 `share` 字段供后续 `save --manifest` 匿名保存。失败条目记录在 `failures`；指定 `--user` 时，页面作者 ID 缺失或不符的条目也不纳入；遇到登录、安全验证或访问限制时立即停止，剩余条数记录在 `unread` 并提醒用户，不会自动登录。

```sh
node red-cli profile --links shared.txt --target local --dir "<目录绝对路径>" --out checked.json
```

省略 `--out` 向标准输出写 JSON；指定时只新建，不覆盖。没有 `--target local` 或 `--dir` 不读取保存配置。核对时使用与保存相同的 `--notes` 等目录参数，按 `note_id` 标注 `archive`：`new` 新增、`existing` 已有、`preview` 仅预览、`conflict` 本地作者字段异常或与清单冲突。汇总见 `archive_counts`。本地或双目标保存时，发现本地作者冲突会暂停该条的所有写入，先人工核对。缺少作者的清单也可 `--dry-run`，正式保存仍要求明确作者。核对不访问 Notion，也不修改归档。`--links` 会联网读取包含正文的网页，仅将清单字段写入报告，不保存正文或下载媒体。`count` 是去重后条数，`duplicates` 是本次输入的重复数。离线导入不信任输入的完成标记或旧核对状态；重新核对时保留原始盘点报告作参考。

**第二步：看完清单再选。** `--id` 可以重复，保存整批须明确 `--all`。`--manifest -` 从标准输入读取。预览不联网、不读取配置；实际保存仍使用原有本地、Notion 或双目标流程，逐目标复查、跳过已有。`--complete-preview` 用于追加原文，保留批注。`--html` 只用于选中一条时导入网页，保存媒体仍需联网。

```sh
node red-cli save --manifest checked.json --dry-run
node red-cli save --manifest checked.json --id 111111111111111111111111 --target local --dir "<目录绝对路径>"
node red-cli save --manifest checked.json --all --target local --dir "<目录绝对路径>"
```

- `--user` 接收 24 位小写十六进制作者 ID 或 `https://www.xiaohongshu.com/user/profile/<作者ID>`，不会展开主页短链。清单中笔记 ID 也须为 24 位小写十六进制。可核验 `/explore/<ID>`、`/discovery/item/<ID>` 及 `/user/profile/<作者ID>/<笔记ID>`，不接受创作后台链接。
- `expected_author_id` 表示指定的主页，条目 `author_id` 来自列表元数据，两者都不能代替页面证据。若输入缺作者，确认后补 `--user`。清单保存要求正文页明确提供匹配的 `noteId` 和 `user.userId`；仅有网页摘要、作者缺失或冲突会停止该条写入。两种本地布局的 `author_id` 只取自正文页。不要为了继续而移除核对条件。
- 输出仅保留规范链接与无查询参数的分享短链（`share`），不存 `xsec_token` 等访问参数、会话、游标或原始响应。清单仍含标题与 ID，请私下保管。没有 `share` 的规范链接在未登录时可能显示为 404 或登录页，受限时可在 App 重新分享，或用同 ID 的完整网页配合 `--html`；不要索取或分享 Cookie。重新盘点写到新文件，再核对即可增量处理。

## 可选联网盘点

**账号风险提醒**　使用登录会话自动读取，即使只读，也可能导致账号受限或封号。若决定授权，建议只使用你本人不常用的账号，避免使用主账号，风险仍然存在。`--user` 指定的是要查看的作者，无法选择登录账号。请先在本机确认第三方工具保存的是哪个账号的会话（虚拟环境只隔离依赖，不隔离账号）。无法确认时，用 `--file` 离线导入或 `--links` 匿名核对分享链接。

只有明确授权本次使用指定工具的已有会话后才使用 `--allow-session`。风险提醒写入标准错误，不影响 JSON 输出。保存分享链接、`--links` 和 `--file` 均无需此选项。参见[匿名分页调研与判断依据](references/profile-access.md)。

两个项目都安装 `xhs = xhs_cli.cli:cli`，**不可混装**。KPR 不搜索 PATH 上的 `xhs`，也不会自动换包、安装、登录或执行互动命令。适配依据是以下 PyPI 发行包，而非同名可执行文件：

- [xhs-cli 0.1.4](https://pypi.org/project/xhs-cli/0.1.4/)（[源码](https://github.com/jackwener/xhs-cli)）：声明 Python ≥3.8，`client.py` 只读主页初始状态第一页，`user-posts <ID> --json` 输出数组，无游标。使用 Camoufox 浏览器；本桥接固定 `camoufox==0.5.9`，故需 Python ≥3.10，并要求浏览器和模型已另行准备。返回 `first_page_only`，即使条数很少也不算读完。
- [xiaohongshu-cli 0.6.4](https://pypi.org/project/xiaohongshu-cli/0.6.4/)（[源码](https://github.com/jackwener/xiaohongshu-cli)）：另一个基于非官方 API 的项目，Python ≥3.10。`user-posts <ID> --json [--cursor ...]` 输出 `{ok:true,schema_version:"1",data:{notes,has_more,cursor}}`。仅此版本支持 `--max-pages`（1–100，默认 10）。`my-notes --page 0 --json` 是不同的创作者接口，KPR 只离线识别其列表，不在线调用，也不据页码推断末页。

上游原命令可能自动读取并保存浏览器会话，长名版还可能在过期后重试、写最近列表索引。KPR 只在明确指定 `--provider` 和 `--allow-session` 后，在独立子进程内调用固定版本的 `user-posts`，短名版使用仅已存会话的入口，长名版禁用浏览器刷新和列表索引写入。会话由各包在用户主目录下分别管理（`.xhs-cli` / `.xiaohongshu-cli`）；虚拟环境隔离的是依赖，不隔离账号。请先确认允许使用对应的已有会话，缺失、失效或需验证时停下。不要把会话文件发给 Agent。

**一次性准备（可选，须先单独授权安装）。** Windows PowerShell 示例，使用已有 Python 3.12 和 uv，在全新独立目录中二选一。不要对已装有其他包的环境执行。其他平台使用 `bin/python` 代替 `Scripts/python.exe`。浏览器组件、模型和登录均不在下面的安装授权内，未就绪时用离线导入。Windows 下尚未实测第三方包联网。

```powershell
$env:KPR_XHS_VENV = '<全新虚拟环境绝对路径>'
uv venv --no-python-downloads --python 3.12 $env:KPR_XHS_VENV
$python = Join-Path $env:KPR_XHS_VENV 'Scripts/python.exe'
# 首页版（仅选此版时执行）
uv pip install --python $python 'xhs-cli==0.1.4' 'camoufox==0.5.9'
# 或分页版（仅在另一个全新环境中执行，不能接着上行运行）
# uv pip install --python $python 'xiaohongshu-cli==0.6.4'
```

**每次使用登录会话联网须另行确认工具、账号会话及目标主页。** 设 `KPR_XHS_VENV` 为所选环境绝对路径，只运行与其对应的一条命令，可加本地核对参数。不要把凭据放进命令。以下命令只盘点，不保存原文：

```sh
node red-cli profile --provider xhs-cli --user <作者ID> --allow-session --out first.json
node red-cli profile --provider xiaohongshu-cli --user <作者ID> --allow-session --max-pages 5 --out pages.json
```

只有有新增 ID 的非空页明确返回 `has_more:false` 且没有游标循环才是 `complete:true`、`stop_reason:end`，仅表示此次可见列表到末页，**不是历史发布总量**。离线文件为 `import_unverified`。联网未到末页（含首页版）或空输入列表会非零退出，仍保留已核到的条目。检查 `stop_reason`：`empty_page` 空页、`unknown_next` 缺分页证据、`stalled` 重复、`page_limit` 到上限、`invalid_page` 格式或身份异常、`environment_error` 版本或组件不符、`session_required` 没有可用的已存会话或需要重新授权、`provider_error` 其他查询失败。浏览器已登录不等于客户端有可用会话；KPR 不自动登录或刷新。失败不能解释成零发布。

## 离线测试

`node --test tests/profile.test.mjs` 使用临时隔离目录、虚构 ID、假网页与模拟网络，支持用 `KPR_XHS_TEST_ROOT` 指定临时目录。模拟的站点按完整地址和设备类型应答：页面请求必须是移动设备、媒体请求必须是桌面设备，多出任何一次请求都会让测试失败。覆盖 `.cn` 短链保存图文和视频、登录/验证/404/主页/首页各类停止原因、访问受限时停止整批、账号风险提醒、`--links` 清单与短链回存，不发起真实网络请求。可选 `python -I -B tests/profile_bridge_test.py` 用标准库模拟两种入口，并在临时目录中用无 pip 的虚拟环境验证 Node 到 Python 的跨进程分页、编码和日志过滤。测试结束自动清理，无需第三方包。

## 配置文件

Windows 使用 `%APPDATA%\kpr-xhs-saver`，macOS 和 Linux 默认使用 `~/.config/kpr-xhs-saver`，也支持 `XDG_CONFIG_HOME`。`config.json` 记住目标，`.env` 用于云端凭据。设置 `KPR_XHS_HOME` 可指定独立配置目录。分享安装包时只分发原始代码和空白模板。
