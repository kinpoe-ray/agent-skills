# wechat-channels-download · 视频号视频下载

给出一条微信视频号分享链接（`https://weixin.qq.com/sph/…`），由 AI 助手下载成经过校验的本地 MP4，再接着做总结、拆解或转写。

> /wechat-channels-download https://weixin.qq.com/sph/EXAMPLE

> $wechat-channels-download 下载这条视频号，转成文字再总结要点

## 安装

准备 Node.js 20 或更高版本，并在 PATH 中放好 `ffprobe`（随 FFmpeg 一起安装）。运行以下命令，按提示选择要使用的 Agent。

```sh
npx skills add kinpoe-ray/agent-skills --skill wechat-channels-download
```

也可以把整个 `wechat-channels-download` 文件夹放入 `~/.agents/skills/` 或 `~/.claude/skills/`。Claude Code 用 `/wechat-channels-download` 点名，Codex 用 `$wechat-channels-download`。支持 Windows 与 macOS。脚本只用 Node.js 内置模块，不需要安装依赖。

如果你的工具支持通过 Skills.sh 地址导入，例如 Multica，粘贴 `https://skills.sh/kinpoe-ray/agent-skills/wechat-channels-download`。

## 它做了什么

1. 检查链接格式，选一个任务专属的输出目录。
2. 解析分享链接，拿到腾讯视频 CDN 上的播放地址。
3. 流式下载，用 `ffprobe` 核对视频轨和时长。

成功后得到 `video.mp4` 和一份不含播放票据的 `metadata.json`（作者、标题、时长、分辨率）。目标目录里已有文件时拒绝覆盖。

## 两条解析路线

| 路线 | 什么时候用 | 需要准备什么 | 链接会发到哪里 |
|---|---|---|---|
| 元宝解析（优先） | 本机保存了元宝登录 Cookie | 登录[腾讯元宝](https://yuanbao.tencent.com/)后，把本人请求的 Cookie 存到本机文件 | 只发给腾讯域名 |
| 第三方解析（兜底） | 元宝返回 401 或 403，或本机没有可用的 Cookie | 什么都不用准备 | 分享链接会发给第三方服务 `v.mtotech.com` |

兜底路线不发送任何 Cookie，只提交公开的分享链接。它调用的是非官方接口，随时可能变化或失效。不想让链接经过第三方，就不要在公开或敏感内容上使用兜底，改为配置好自己的元宝 Cookie。

### 配置元宝 Cookie（可选）

读取顺序：`YUANBAO_COOKIE` 环境变量 → `YUANBAO_COOKIE_FILE` 指定的文件 → `~/.config/wechat-channels-download/config.json` 里的 `cookieFile` → `~/.yuanbao_cookie.txt`。

`config.json` 的写法：`{"cookieFile":"<Cookie 文本文件的绝对路径>"}`，文件里只有一行请求 Cookie 的值。Cookie 只保存在本机，技能不会把它写进日志或聊天。

## 使用边界

- 只下载你有权访问和保存的内容，不绕过登录、付费或其他访问限制。用途和责任由使用者自行把握。
- 这些接口都是网页内部接口，不是官方承诺的下载 API。
- 单次成功不代表所有视频都能下载：图集、受限内容或接口变化都会失败。技能不会把封面或错误页当成视频。

## 来源与许可

解析路线参考了开源项目 [ltaoo/wx_channels_download](https://github.com/ltaoo/wx_channels_download)，这里重新实现了最小协议；第三方兜底使用 [hanqiusy/weixin-sph-resolver](https://github.com/hanqiusy/weixin-sph-resolver) 所用的公共解析服务。[MIT 许可证](LICENSE)。
