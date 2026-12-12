# transcribe-any

An agent skill and a Python command for transcribing local audio and video. Cohere Transcribe 2.0 Nano runs offline once the checkpoint and dependencies are installed. The bundled Whisper and cloud workflow covers alternative backends and speaker diarization.

Part of [kinpoe-ray/agent-skills](https://github.com/kinpoe-ray/agent-skills).

## Install with skills.sh

```sh
npx skills add kinpoe-ray/agent-skills --skill transcribe-any
```

This installs the agent skill, transcription script, and reference guide. To run Nano, set up FFmpeg, Python dependencies, and the model checkpoint as described below.

## Run Nano

Install FFmpeg on your PATH. Use Python 3.11+ and a virtual environment. With the environment active, install a PyTorch build appropriate for your CPU or GPU. For example, the tested Windows NVIDIA setup used:

```sh
python -m pip install torch==2.8.0 torchaudio==2.8.0 --index-url https://download.pytorch.org/whl/cu126
python -m pip install "transformers[torch,audio] @ git+https://github.com/huggingface/transformers.git@9623b2cc25c97dc0f04241553af9a03c231b1a4b" numpy
hf download CohereLabs/cohere-transcribe-2.0-nano --revision 5c711e69110b7a9759876fe2e1ad4d831ab7bdc8 --local-dir model --exclude "tests/*"
```

Run from this skill's directory (`skills/workflow/transcribe-any` in the collection). An existing checkpoint works too. Supply its directory with `--model` or the `COHERE_NANO_MODEL` environment variable.

```sh
python -X utf8 scripts/transcribe_nano.py recording.m4a --model model
python -X utf8 scripts/transcribe_nano.py meeting.mp4 --model model --language zh --mode clean
```

Output is plain text, one segment per line. CUDA is selected when available. Pass `--device cpu` to run on the CPU. Long recordings are decoded incrementally and cut near a low-energy point every 22–28 seconds. Speech at segment boundaries and proper names may need review. For speaker labels or word timing see the [backend guide](references/whisper-and-cloud.md).

## Manual skill installation

Copy this skill's folder, `skills/workflow/transcribe-any/`, into your agent's skills directory as `transcribe-any`, for example `~/.claude/skills/transcribe-any` for Claude Code. The agent reads [SKILL.md](SKILL.md). Configure the Python environment and checkpoint using the steps above.

## Origin and licensing

Derived from Shawn Wang's MIT-licensed [transcribe-anything skill](https://github.com/swyxio/skills/tree/9edc6b2f0981bccbf9c1a5412461d44c778eaf62/transcribe-anything). The upstream backend guide is preserved here. This standalone adaptation adds the offline Nano runner and backend selection instructions. [MIT license](LICENSE). The checkpoint is downloaded separately under the terms on the [Cohere model card](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano).
