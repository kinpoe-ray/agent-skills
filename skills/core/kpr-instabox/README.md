# 用 AI 申请和使用 InstaBox 免费云电脑

[在 Skills.sh 查看 kpr-instabox](https://skills.sh/kinpoe-ray/agent-skills/kpr-instabox) · [InstaBox 免费方案](https://instabox.sh/pricing) · [控制台](https://dashboard.instabox.sh/)

在本机项目目录打开终端。准备好 Git、Node.js 22.20 或更高版本及 npm，运行下面一行，按提示选择你的 AI 助手。

```sh
npx skills add kinpoe-ray/agent-skills --skill kpr-instabox
```

在同一项目里打开 AI 助手，必要时新开会话。请主动点名调用：Claude Code 用 `/kpr-instabox`，Codex 用 `$kpr-instabox`。只想了解流程时，可以这样问：

> /kpr-instabox 带我了解免费云电脑的申请流程，先别登录或运行云端任务。

> $kpr-instabox 只查已绑定机器的状态，没有绑定就告诉我下一步。

如果你的工具支持通过 Skills.sh 地址导入，例如 Multica，粘贴 `https://skills.sh/kinpoe-ray/agent-skills/kpr-instabox`。请在你控制的环境里运行，绑定和官方 CLI 登录会保存在执行命令的那台电脑上。

## 试做一期云端电台《给你换个晴天》

在 Claude Code 输入下面的请求，Codex 用户把开头换成 `$kpr-instabox`。

> /kpr-instabox 用云端电台示例帮我做一期《给你换个晴天》。有免费机器就直接用，没有就带我申请。让同一位原创主持人早上把雨声换成鸟鸣，晚上再来问候我。把两段节目和下次换稿用的参考音保存到本机。

助手会在云电脑上取回配音脚本、混音脚本和三段环境录音。第一次运行还会下载约 3.55 GB 模型，需要至少 5 GiB 可用空间。主持人的声音由文字生成，每次试音都可能不同。

[查看示例和源码](examples/radio/README.md) · [从 GitHub 下载示例包](https://github.com/kinpoe-ray/agent-skills/releases/download/kpr-instabox-radio-v1/radio-demo.zip)

## 先领一台，已有机器可直接连接

1. 打开[定价页](https://instabox.sh/pricing)，在 Free 下核对价格为 $0，点 **Get started**。新用户点 **Sign up**，按页面提示完成注册。已注册的用户用原账号登录。
2. 在[控制台](https://dashboard.instabox.sh/)阅读并确认条款，查看自己的工作空间。列表已有免费机器时记下名称。列表为空且有免费名额时，选带桌面和浏览器的 `agent-browser`，起个名字，比如 `dev`。核对套餐和费用后点击创建。遇到邀请、排队、验证或付费提示时，以页面提示为准，先停在这一步。
3. 机器就绪后，点 **Computer** 看桌面，或在 **Terminal** 运行 `uname -sm` 和 `nproc`，查看系统和 CPU 核数。只想试用网页，做到这里就可以了。

## 让 AI 连接这台机器

可以直接让助手完成下面几步。手动操作时，在安装后的 `kpr-instabox` 目录里运行命令。使用项目级安装时，通常在 `.agents/skills/kpr-instabox`。

**准备官方 CLI。** 先执行 `node scripts/islet.mjs status`。已有绑定时沿用原路径。第一次使用，运行 `node scripts/islet.mjs list`，如果提示找不到 CLI，执行以下安装命令。适用于 PowerShell、Bash 和 zsh。

```sh
npm install --prefix "$HOME/.config/kpr-instabox/cli" --ignore-scripts --no-save instabox@0.8.684
node scripts/islet.mjs list
```

**登录。** 如果已经列出自己的机器，直接绑定。提示未登录或授权过期时，运行下面一行。

```sh
node scripts/islet.mjs login
```

在官方页面核对短码、账号、工作空间、名称 `kpr-instabox` 和有效期，再由你批准。默认请求 90 天机器读写权限，覆盖整个工作空间，允许执行命令、读写文件和管理机器运行状态。需要保存快照时，在 `login` 和 `finish` 后都加 `snapshots`，额外申请快照读写。两种方式都排除了删除机器和快照的权限。

批准后再运行下面两行。官方 CLI 会保存本次登录，其他使用同一 CLI 配置的工具也会使用它。密钥留在本机。可以在 [API keys](https://dashboard.instabox.sh/api-keys) 撤销授权。到期后重复登录步骤。

```sh
node scripts/islet.mjs finish
node scripts/islet.mjs list
```

**绑定并试跑。** `dev` 换成刚才看到的机器名。`status` 只查状态，`exec` 会唤醒因空闲而暂停的机器。手动暂停或关机后，需要主动运行 `node scripts/islet.mjs resume`。

```sh
node scripts/islet.mjs bind dev
node scripts/islet.mjs status
node scripts/islet.mjs exec 'uname -sm && nproc && python3 --version'
```

看到 Linux、核数和 Python 版本就跑通了。

绑定文件 `~/.config/kpr-instabox/config.json` 只保存 CLI 路径、机器 ID、工作空间 ID 和名称。机器改名或换账号后，先在控制台核实目标。确定要换绑时，把原 `config.json` 在本机改名备份，按上面的步骤重新连接。自定义 CLI 安装位置的用户需先确认新位置。若只移动了 CLI，更新原配置的 `cli` 字段为 `bin/instabox.mjs` 的绝对路径。

参考 [快速入门](https://instabox.sh/docs/quickstart)、[授权流程](https://instabox.sh/docs/security/agent-sign-up)和[空闲暂停规则](https://instabox.sh/docs/machines/auto-pause)。本 Skill 采用 [MIT 许可](LICENSE)，由社区维护。
