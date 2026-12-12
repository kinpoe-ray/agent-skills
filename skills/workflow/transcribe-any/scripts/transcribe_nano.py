"""Transcribe a local media file with a local Cohere Transcribe 2.0 Nano checkpoint."""
import argparse
import os
import subprocess
import sys
from pathlib import Path

import numpy as np
import torch
from transformers import AutoModelForSpeechSeq2Seq, AutoProcessor


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('media', type=Path)
    parser.add_argument('--model', type=Path, default=os.environ.get('COHERE_NANO_MODEL'), help='Checkpoint directory (or set COHERE_NANO_MODEL)')
    parser.add_argument('--language', help='Language code, e.g. zh or en (default: auto)')
    parser.add_argument('--mode', choices=['clean', 'verbatim'], default='verbatim')
    parser.add_argument('--device', choices=['cuda', 'cpu'], default='cuda' if torch.cuda.is_available() else 'cpu')
    args = parser.parse_args()
    if args.model is None or not args.model.is_dir():
        parser.error('Provide a checkpoint directory with --model or COHERE_NANO_MODEL')
    if not args.media.is_file():
        parser.error('Input file not found')
    root = args.model.resolve()
    torch.set_num_threads(8)
    dtype = torch.float16 if args.device == 'cuda' else torch.float32
    processor = AutoProcessor.from_pretrained(root, local_files_only=True)
    model = AutoModelForSpeechSeq2Seq.from_pretrained(root, local_files_only=True, dtype=dtype).to(args.device).eval()
    command = ['ffmpeg', '-nostdin', '-v', 'error', '-i', str(args.media.resolve()), '-vn', '-ac', '1', '-ar', '16000', '-f', 'f32le', 'pipe:1']
    with subprocess.Popen(command, stdout=subprocess.PIPE) as decoder, decoder.stdout as stream, torch.inference_mode():
        pending = b''
        while True:
            block = stream.read(28 * 16000 * 4 - len(pending))
            audio = np.frombuffer(pending + block, dtype='<f4')
            if not len(audio):
                break
            end = len(audio)
            if end == 28 * 16000:
                tail = audio[-6 * 16000:].reshape(-1, 320)
                end = 22 * 16000 + int(np.mean(tail ** 2, axis=1).argmin()) * 320 + 160
            pending = audio[end:].tobytes()
            inputs = processor.apply_transcription_request(audio[:end].copy(), language=args.language, transcript_mode=args.mode).to(args.device, dtype=dtype)
            output = model.generate(**inputs)
            print(processor.decode(output, skip_special_tokens=True, audio_chunk_index=inputs['audio_chunk_index'])[0], flush=True)
        if decoder.wait():
            sys.exit('FFmpeg could not decode the complete input.')


if __name__ == '__main__':
    main()
