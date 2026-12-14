"""Mix the two radio cues from their speech stems and three CC0 field recordings."""
import json
from pathlib import Path
import shutil
import subprocess

import numpy as np


ROOT = Path(__file__).resolve().parent
RATE = 48000
FFMPEG = shutil.which("ffmpeg")
if not FFMPEG:
    import imageio_ffmpeg
    FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()


def frames(seconds):
    return round(RATE * seconds)


def clock(seconds):
    return np.arange(frames(seconds)) / RATE


def gain(db):
    return 10 ** (db / 20)


def decode(file, filters, channels=2, offset=0, duration=30):
    data = subprocess.check_output([
        FFMPEG, "-nostdin", "-v", "error", "-ss", str(offset), "-i", str(ROOT / file),
        "-t", str(duration), "-af", filters, "-ar", str(RATE), "-ac", str(channels),
        "-f", "f32le", "pipe:1",
    ])
    return np.frombuffer(data, dtype="<f4").reshape(-1, channels).astype(float)


def trim_voice(name):
    effects = (
        "highpass=f=85,equalizer=f=300:t=q:w=1:g=-1.3,"
        "equalizer=f=2750:t=q:w=0.9:g=1.0,treble=f=6900:g=-1.4,"
        "acompressor=threshold=-21dB:ratio=2.6:attack=5:release=100:knee=3"
    )
    if name == "dial":
        effects += ",atempo=0.925"
    voice = decode(f"raw-{name}.wav", effects, 1)[:, 0]
    active = np.flatnonzero(abs(voice) > 0.022)
    if not active.size:
        raise ValueError(f"Empty speech track: {name}")
    voice = voice[max(0, active[0] - frames(.075)):active[-1] + frames(.115)]
    voice[:frames(.012)] *= np.linspace(0, 1, frames(.012))
    voice[-frames(.05):] *= np.linspace(1, 0, frames(.05))
    return voice * (gain(-19.9) / np.sqrt(np.mean(voice**2)))


def place(track, source, at, pan=0):
    start = frames(at)
    source = source[:len(track) - start]
    if source.ndim == 1:
        source = source[:, None] * np.sqrt([1 - pan, 1 + pan])
    track[start:start + len(source)] += source


def envelope(times, points):
    positions, levels = zip(*points)
    return np.interp(times, positions, levels)


def key(track, at, midi, volume, decay, pan):
    # Soft electric piano. The bell-like attack decays faster than the body.
    t = clock(min(3.8, 6 * decay))
    phase = 2 * np.pi * 440 * 2 ** ((midi - 69) / 12) * t
    tine = np.sin(phase + .58 * np.sin(2 * phase) * np.exp(-t * 14))
    body = .70 * tine + .28 * np.sin(phase * 1.0015) + .11 * np.sin(phase * 2.002)
    tone = body * np.exp(-t / decay) + .21 * np.sin(phase * 3.005) * np.exp(-t * 12)
    tone *= gain(volume) * (1 - np.exp(-t * 160))
    place(track, tone, at, pan)
    place(track, tone * .13, at + .153, -pan * 1.8)
    place(track, tone * .06, at + .315, pan)


def chord(track, at, notes, volume, decay=.78):
    for i, note in enumerate(notes):
        key(track, at + i * .014, note, volume - i * .7, decay, (-.33, .27, -.12, .42)[i])


def signature(track, at, evening=False):
    chord(track, at, (50, 57, 61, 64), -32)
    for offset, note, pan in [(0, 69, -.26), (.177, 76, .31), (.43, 78, .07)]:
        key(track, at + offset, note - (12 if evening else 0), -22, .31, pan)


def radio_switch(track, at, length):
    t = clock(length)
    rng = np.random.default_rng(68)
    # Two detents, with a brief sweep of band-limited static between them.
    noise = rng.standard_normal(len(t))
    static = np.convolve(noise, np.hanning(10) / 4.5, mode="same")
    static -= np.convolve(noise, np.hanning(38) / 18.5, mode="same")
    sweep = np.sin(2 * np.pi * (525 * t + 1390 * t**2 / length))
    level = np.sin(np.pi * t / length)**2
    place(track, (.092 * static + .012 * sweep) * level, at, -.12)
    for click in (at, at + length * .83):
        t = clock(.065)
        snap = rng.normal(0, .09, len(t)) + .12 * np.sin(2 * np.pi * 870 * t)
        place(track, snap * np.exp(-t * 180), click, .1)


def export(stem, mix):
    # Measure integrated loudness before the final gain pass. Reserve headroom for MP3.
    data = mix.astype("<f4").tobytes()
    command = [FFMPEG, "-nostdin", "-y", "-hide_banner", "-nostats", "-f", "f32le",
               "-ac", "2", "-ar", str(RATE), "-i", "pipe:0"]
    measurement = subprocess.run(
        command + ["-af", "loudnorm=I=-16:TP=-2:LRA=9:print_format=json", "-f", "null", "-"],
        input=data, stderr=subprocess.PIPE, check=True,
    ).stderr.decode()
    result = json.loads(measurement[measurement.rfind("{"):measurement.rfind("}") + 1])
    adjust = -16 - float(result["input_i"])
    filters = f"volume={adjust:.2f}dB,aresample=96000,alimiter=limit=0.78:level=0:attack=4:release=80:latency=1,aresample={RATE}"
    wav, mp3 = ROOT / (stem + ".wav"), ROOT / (stem + ".mp3")
    subprocess.run(command + ["-v", "error", "-af", filters, "-c:a", "pcm_s16le", str(wav)],
                   input=data, check=True)
    subprocess.run([FFMPEG, "-nostdin", "-v", "error", "-y", "-i", str(wav),
                    "-c:a", "libmp3lame", "-b:a", "192k", str(mp3)], check=True)
    print(f"{stem}  {len(mix)/RATE:.2f}s")


def morning_show():
    first, home, dial, sun = [trim_voice(n) for n in ("morning", "home", "dial", "sun")]
    intro = .89
    rain_cue = intro + len(first) / RATE
    reveal = rain_cue + 1.13
    promise = reveal + len(home) / RATE + .18
    change = promise + len(dial) / RATE + .10
    birds = change + .45
    close = birds + 1.61
    signoff = close + len(sun) / RATE + .08
    end = signoff + 2.05
    t = clock(end)
    mix = np.zeros((len(t), 2))
    for voice, start in [(first, intro), (home, reveal), (dial, promise), (sun, close)]:
        place(mix, voice, start)

    radio_switch(mix, .045, .26)
    signature(mix, .225)
    chord(mix, 2.55, (47, 54, 57, 62), -38)
    chord(mix, reveal + .09, (43, 54, 57, 59), -38, 1.1)
    chord(mix, promise, (45, 52, 55, 62), -35)
    radio_switch(mix, change, .52)

    # Time the close drops to the pause after "窗外下雨了".
    for file, offset, level in [("rain.mp3", 3.22, -27), ("drops.mp3", 7.15, -30)]:
        start = max(.1, rain_cue - 2.1)
        bed = decode(file, "highpass=f=210,lowpass=f=11800", 2, offset - 2.1, change + .2 - start)
        bed /= np.sqrt(np.mean(bed**2))
        shape = envelope(np.arange(len(bed)) / RATE + start, [
            (start, 0), (rain_cue - 1.12, .23), (rain_cue - .22, .40),
            (rain_cue + .09, 1), (reveal - .23, 1), (reveal + .07, .34),
            (promise - .15, .22), (change - .2, .30), (change + .035, 0)
        ])
        place(mix, bed * (gain(level) * shape[:, None]), start)

    song = decode("bird.mp3", "highpass=f=400,lowpass=f=10000", 2, 1.56, end - birds)
    shape = envelope(np.arange(len(song)) / RATE + birds, [
        (birds, 0), (birds + .13, .86), (close - .28, .86), (close, .23),
        (signoff - .15, .17), (signoff + .25, .40), (end - .20, 0)
    ])
    place(mix, song * shape[:, None], birds)
    chord(mix, birds + .08, (50, 57, 64, 66), -29, 1.1)
    chord(mix, close + 1.18, (43, 50, 59, 62), -36)
    signature(mix, signoff)
    key(mix, signoff + .78, 74, -22.5, .39, -.06)
    mix *= envelope(t, [(end - .69, 1), (end - .07, 0)])[:, None]
    export("xiaoman-radio", mix)
    print(f"Rain gap {rain_cue:.2f}s  Dial {change:.2f}s  Birdsong {birds:.2f}s")


def night_show():
    voice = trim_voice("night")
    reply = .78 + len(voice) / RATE
    end = reply + 1.38
    t = clock(end)
    mix = np.zeros((len(t), 2))
    signature(mix, .055, evening=True)
    place(mix, voice, .78)
    chord(mix, 2.49, (43, 54, 59, 62), -37, 1.15)
    chord(mix, reply, (50, 57, 61, 64), -31)
    key(mix, reply + .17, 66, -23, .4, .2)
    key(mix, reply + .44, 62, -26, .34, -.15)
    mix *= envelope(t, [(end - .5, 1), (end - .045, 0)])[:, None]
    export("xiaoman-evening", mix)


if __name__ == "__main__":
    morning_show()
    night_show()
