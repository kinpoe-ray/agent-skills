#!/bin/sh
# Standalone CPU demo for a new folder on the Linux agent-browser template.
set -eu
cd "$(dirname "$0")"
umask 077
mkdir -p work work/temp
export TMPDIR="$PWD/work/temp" UV_CACHE_DIR="$PWD/work/cache"
export PATH="$PWD/work/tools/bin:$PATH"
exec 9>work/run.lock
flock -n 9 || { echo "Another run is active." >&2; exit 1; }

fetch() {
    if [ ! -f "$2" ]; then
        curl --proto '=https' --proto-redir '=https' -fsSL --max-time 600 \
            --retry 2 --connect-timeout 20 "$1" -o "$2.part"
        printf '%s  %s\n' "$3" "$2.part" | sha256sum -c -
        mv "$2.part" "$2"
    else
        printf '%s  %s\n' "$3" "$2" | sha256sum -c -
    fi
}

if [ ! -x work/build/bin/voxcpm2-cli ]; then
    if [ "$(df -Pk . | awk 'NR==2 {print $4}')" -lt 5242880 ]; then
        echo "The first run needs 5 GiB free disk space." >&2
        exit 1
    fi
    uv venv --allow-existing --python /usr/bin/python3 work/tools
    uv pip install --python work/tools/bin/python --only-binary=:all: cmake==3.31.6 ninja==1.11.1.4
    fetch 'https://codeload.github.com/tc-mb/llama.cpp-omni/tar.gz/76819dd4b11132bc73cb0a5c0855571a6ea3999f' \
        work/src.tar.gz 8e8c6f7cd9f3fbac8e874f75abf4dd80f847a496118022a85f7457130ace9781
    python3 - <<'PY'
from pathlib import Path
import tarfile

with tarfile.open("work/src.tar.gz") as archive:
    for member in archive:
        if member.isfile():
            member.name = member.name.split("/", 1)[1]
            archive.extract(member, "work/src", filter="data")

# This revision instantiates the same C++ template with both 512 and LLAMA_MAX_LAYERS.
target = Path("work/src/src/llama-model-loader.cpp")
text = target.read_text()
needle = "template bool llama_model_loader::get_key_or_arr<std::array<uint32_t, 512>>"
duplicate, = [line for line in text.splitlines(keepends=True) if needle in line]
assert duplicate.replace("512", "LLAMA_MAX_LAYERS") in text
assert "#define LLAMA_MAX_LAYERS  512" in Path("work/src/src/llama-hparams.h").read_text()
target.write_text(text.replace(duplicate, ""))
PY
    cmake -S work/src -B work/build -G Ninja -DCMAKE_BUILD_TYPE=Release \
        -DLLAMA_BUILD_SERVER=OFF -DLLAMA_BUILD_UI=OFF -DLLAMA_BUILD_TESTS=OFF \
        -DLLAMA_BUILD_EXAMPLES=OFF -DLLAMA_BUILD_APP=OFF -DLLAMA_OPENSSL=OFF \
        -DGGML_NATIVE=ON -DCMAKE_CXX_FLAGS_RELEASE='-O2 -DNDEBUG' \
        -DLLAMA_ALL_WARNINGS=OFF -DGGML_ALL_WARNINGS=OFF
    cmake --build work/build --target voxcpm2-cli -j 4
fi

base=https://huggingface.co/DennisHuang648/VoxCPM2-GGUF/resolve/169f64d8b98bbaab1761e4ca3a83e6af653456cc
fetch "$base/VoxCPM2-BaseLM-Q8_0.gguf" work/text.gguf \
    0113177abd11303503bf0b705e1613ec5f0a8508cc74a7dfd0f99312b962a962
fetch "$base/VoxCPM2-Acoustic-F16.gguf" work/sound.gguf \
    5bde898488ad635ff55d24da53543768fa33d5e5cdc538ce190e5ef831038e85

record() {
    stem="$1"
    line="$2"
    seed="$3"
    shift 3
    echo "$stem $line"
    work/build/bin/voxcpm2-cli --cpu --steps 78 --timesteps 15 --seed "$seed" \
        "$@" -t "$line" -o "work/$stem.wav" work/text.gguf work/sound.gguf > "work/$stem.log" 2>&1
    tail -n 4 "work/$stem.log"
    mv "work/$stem.wav" "$stem.wav"
}

if [ ! -f reference.wav ]; then
    record reference '(年轻女声，普通话，明亮清爽，语气轻松自然，像在和朋友分享一件刚发现的趣事)你听，这是雨落在窗户上的声音。等一下，我给你换个晴天。' 6219
fi
record raw-morning '早上好，这里是云端电台，我是小满。你听，窗外下雨了。' 6219 -r reference.wav
record raw-home '可我住在一台免费的云电脑里，连窗户都没有。' 4206 -r reference.wav
record raw-dial '不过，天气嘛，我可以给你换一个。' 4206 -r reference.wav
record raw-sun '好啦，天晴了。今天，记得出去走走。' 6219 -r reference.wav
record raw-night '晚上好，我是小满。早上说好要出去走走的，你去了吗？' 6219 -r reference.wav

uv run --no-project --python /usr/bin/python3 --with numpy==2.2.6 \
    --with imageio-ffmpeg==0.6.0 python mix.py
sha256sum reference.wav xiaoman-radio.wav xiaoman-radio.mp3 xiaoman-evening.wav xiaoman-evening.mp3
echo 'RADIO_READY'
