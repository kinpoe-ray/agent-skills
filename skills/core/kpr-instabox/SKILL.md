---
name: kpr-instabox
description: 引导申请、领取和绑定 InstaBox Free 云电脑，使用自己的 Linux 云机运行任务、传回文件、管理快照。用户说“带我领一台 InstaBox”“连接已有的免费云机”“去浮岛跑一下”“做云端电台《给你换个晴天》”、查询状态、唤醒或暂停时使用。Use for InstaBox onboarding, CLI authorization and tasks on a bound free machine.
---

# InstaBox 免费云电脑

先判断用户要了解方案、领取机器，还是执行任务。仅询问时直接解释，按需查[官方套餐](https://instabox.sh/pricing)。只想在网页使用时，引导到控制台和 Terminal 即可。登录、接受条款、批准权限都由用户本人在官方页面操作。

用户要求制作云端电台《给你换个晴天》时，先按下方流程确认或绑定免费机器，再读[电台示例](examples/radio/README.md)。由助手在云端下载并校验指定版本的示例包，取回早晚两段节目和参考音。仅在用户要求运行示例时下载素材和模型。

下文 `islet` 代表 `node "<本 Skill 目录>/scripts/islet.mjs"`，按安装位置解析绝对路径。命令字符串用单引号包住，避免本机展开 `$HOME` 等变量。Git Bash 传 Linux 绝对路径时设置 `MSYS2_ARG_CONV_EXCL='*'`。机器名由用户选，「浮岛」只是昵称示例。

## 首次领取或连接已有机器

1. 先用 `islet status` 只读检查。已有有效绑定就复用。首次使用会显示[入门步骤](README.md)，也可随时用 `islet setup` 离线查看。每次只引导用户完成眼前一步，等用户确认页面结果后继续。
2. 引导新用户在[定价页](https://instabox.sh/pricing)核对 Free 和 $0，点 Get started → Sign up，选择页面提供的注册方式。已有账号直接打开[控制台](https://dashboard.instabox.sh/)。让用户确认当前工作空间、条款与机器列表。遇到邀请、排队、验证、额度用尽或收费提示时解释实际提示，暂停申请。
3. 已有免费机器直接使用。确认 Free 名额可用且列表为空时，引导用户选择带 Chromium 和桌面的 `agent-browser` 模板，自己命名，例如 `dev`，核对费用后由用户点击创建。等待机器就绪。重试前重新看列表，防止重复申请。只需要网页体验的用户可在 Computer 查看桌面，在 Terminal 试 `uname -sm` 和 `nproc`。
4. 需要 AI 操作时按 [README](README.md) 检查或安装官方 CLI。先执行 `islet list` 复用有效登录。仅在未登录或凭据过期时解释权限、期限和对当前 CLI 登录的影响，用户同意后执行 `islet login`。只将本次官方批准页和短码交给本人，等用户批准后执行 `islet finish`，再 `islet list`。续期同理。需要管理快照时，经同意在两条授权命令末尾都加 `snapshots`。避免在登录时使用 JSON 输出、打印密钥、保存授权链接或读取凭据文件。
5. 让用户核实列表里的机器名。`islet bind dev`（替换为选定的名称）从当前 Free 工作空间取得唯一匹配项，在本机保存绑定。再 `islet status` 核实名称、规格、状态和冷却时间。手动改名、换账号、ID 变化或套餐变化时停止，按 README 排查。禁止按同名自动切换。
6. 仅查状态时到此结束。用户要试跑时，按下方规则执行 `islet exec 'uname -sm && nproc && python3 --version'`，报告真实输出。只看到已绑定时不能声称命令已跑通。

## 在已绑定机器上工作

- 每次先查 `islet status`。空闲暂停（`state=suspended` 且有 `autoSuspendedAt`）时，用户指定任务可直接执行，机器会自动唤醒。手动暂停或关机须先获得恢复授权，再 `islet resume`。冷却中说明最早可用时间。遇到超时先复查状态和已有结果，避免重复写入。
- 仅操作已核实的免费机器。避免升级套餐、开放公网端口、人为保活、搭建代理或转发通用网络流量。遵守[使用条款](https://instabox.sh/terms#acceptable-use)。
- 用 `islet exec 'mktemp -d "$HOME/instabox-job.XXXXXXXX"'` 新建本次任务目录，记录返回值，后续命令均明确 `cd` 到该目录。优先在云端取指定的公开源码。陌生代码可读到同一机器的其他文件，先审查脚本和权限，使用模拟数据验收。
- 逐个核对用户授权的文件、链接、敏感信息和潜在覆盖。用 `islet push LOCAL /绝对路径/文件名` 逐个上传普通文件。排除无关目录、聊天记录、凭据、浏览器配置及生产数据。
- 用 `islet exec 'cd <任务目录> && <命令>'` 检查退出码与实际输出。长任务分段保存。用 `islet pull /绝对路径/文件名 LOCAL` 取回文件到新路径，核对 SHA-256，下载内容先检查再使用。
- 结束时说明结果、产物位置、云端目录和最终状态。默认保留成果，自然休眠。用户要求暂停时确认无其他活动任务，执行 `islet pause` 再查状态。

## 快照与参考

`islet snapshots` 列出工作空间快照。明确要求保存时，说明快照包含整机磁盘，核对敏感内容与额度，再 `islet save NAME`。重新列出，等到完成。恢复会影响现有数据或机器名额，先说明后果并获得同意，禁止自动删机腾位。

`islet guide` 和 `islet guide snapshots` 可查本机 CLI 自带指南。只参考命令语法，跳过其中的全局安装、同步本机环境或创建示例。授权范围由服务端决定，绑定只用于选择目标，密钥可操作整个授权工作空间。
