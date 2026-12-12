---
name: transcribe-any
description: Transcribe local audio or video to text. Use Cohere Transcribe 2.0 Nano for offline transcription when configured, or choose Whisper, speaker diarization, timestamps, and cloud backends according to the request. 适用于录音转文字、视频逐字稿及字幕转写。
license: MIT
---

# Transcribe Any

For a local file and a configured Nano checkpoint, run the bundled script with the Python environment that contains Nano's dependencies. Resolve the script path relative to this SKILL.md. Pass the user's media path as a separate quoted argument.

```sh
python -X utf8 scripts/transcribe_nano.py "recording.m4a" --model "/path/to/nano"
```

Use `--language zh` for a known Mandarin recording or omit the flag for automatic language selection. Use `--mode clean` when the user requests cleaned-up speech. The default `verbatim` retains fillers. Capture stdout as UTF-8 and check the exit status before delivering the transcript. Mention uncertain names when quoting from it.

For installation or checkpoint selection, use the [Nano quickstart](README.md). For speaker labels, word-level timestamps, embedded subtitle extraction, Whisper or a specifically requested cloud provider, consult the [upstream workflow](references/whisper-and-cloud.md). Follow the user's output format and privacy requirements. Obtain permission before uploading media to an external service.
