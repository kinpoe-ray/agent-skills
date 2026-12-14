# 云端电台《给你换个晴天》

早上，主持人拧了一下收音机的旋钮，把雨声换成了鸟鸣。晚上，同一个声音回来问你有没有出门走走。助手会用 CPU 在云端生成这两段节目。

安装 [kpr-instabox](../../README.md) 后，在 Claude Code 输入下面的请求。Codex 用户把开头换成 `$kpr-instabox`。

> /kpr-instabox 帮我在 InstaBox 上运行《给你换个晴天》示例。请下载并校验示例包，生成早晚两段节目，把 MP3、WAV 和下次换稿用的参考音取回来。

## 给助手的操作步骤

先按 [SKILL.md](../../SKILL.md) 确认免费机器和状态。以下命令通过 `islet exec` 在云端 Linux 运行。示例在 `agent-browser` 模板的 4 核 CPU、8 GiB 内存环境中实测。首次下载模型约 3.55 GB，需要至少 5 GiB 可用磁盘。

### 1. 取回并核对示例

检查 `df -h "$HOME"`、Python 3.13、`uv`、`curl`、`g++`、`flock` 和 `sha256sum`。空间足够时，用 `mktemp -d "$HOME/radio.XXXXXXXX"` 新建目录并记录绝对路径。每次远程执行都先进入这次的目录。用户无需提供附件。

在空目录内运行以下命令。校验失败时停止，重新获取同一版本。

```sh
set -eu
curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 --max-time 120 \
  -o radio-demo.zip https://github.com/kinpoe-ray/agent-skills/releases/download/kpr-instabox-radio-v1/radio-demo.zip
printf '%s  %s\n' 35459de32b648281c67cec904771b1e9b6303f87d2f916100362e30abec852f1 radio-demo.zip | sha256sum -c -
python3 -m zipfile -e radio-demo.zip .
```

解压后的 `radio-demo` 应有 `README.md`、[run.sh](run.sh)、[mix.py](mix.py)、`rain.mp3`、`drops.mp3` 和 `bird.mp3`。检查脚本后再运行。前者编译配音程序，校验模型并逐句生成人声，后者合成音乐、调台声并混入环境录音。

### 2. 生成早晚节目

在本次任务的 `radio-demo` 子目录启动一次，记下进程号。

```sh
nohup sh run.sh > radio.log 2>&1 < /dev/null &
echo "$!"
```

间隔查看 `tail -n 12 radio.log`。连接中断时，先检查原进程和日志，避免重复启动。如果进程结束且日志没有单独一行 `RADIO_READY`，检查失败步骤和 `work` 下的日志，再决定是否在原目录续跑。

### 3. 把声音交给用户

看到 `RADIO_READY` 后，按日志中的 SHA-256 核对文件。用 `islet pull` 逐个取回到本机新目录，核对本地摘要和可播放性。

- `xiaoman-radio.mp3` 和 `xiaoman-radio.wav` 是早间节目。
- `xiaoman-evening.mp3` 和 `xiaoman-evening.wav` 是晚间回访。
- `reference.wav` 是本次从中文描述生成的主持人试音。小满是台词里的名字，音色由本次试音决定。

交付时先给出两段可试听的 MP3 和保存位置。下次换稿，保留 `reference.wav`，在副本里修改 `run.sh` 末尾的台词再生成。仅调整音效时，可沿用五个 `raw-*.wav` 重跑混音。

## 素材

三段环境声来自 Freesound，按 CC0 提供。[窗外的雨 · derjuli](https://freesound.org/people/derjuli/sounds/824126/) · [雨滴 · clif_creates](https://freesound.org/people/clif_creates/sounds/381417/) · [花园鸟鸣 · Cinetony](https://freesound.org/people/Cinetony/sounds/565058/)

[VoxCPM2](https://huggingface.co/openbmb/VoxCPM2) · [GGUF 模型](https://huggingface.co/DennisHuang648/VoxCPM2-GGUF) · [llama.cpp-omni](https://github.com/tc-mb/llama.cpp-omni)
