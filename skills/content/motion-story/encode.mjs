import { spawn } from 'node:child_process';
import { constants } from 'node:fs';
import { copyFile, lstat, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { pipeline } from 'node:stream/promises';

export async function encode({film, canvas}, dest) {
  const dir = await mkdtemp(join(dirname(dest), '.motion-'));
  const audio = join(dir, 'sound.f32le');
  const movie = join(dir, 'video.mp4');
  try {
    const samples = film.sound?.(48000);
    if (film.sound) {
      if (!(samples instanceof Float32Array) || samples.length !== Math.round(film.frames / film.fps * 48000) ||
          !samples.every(s=>Number.isFinite(s) && Math.abs(s)<=1)) throw Error('Expected one 48kHz mono sample track matching the film.');
      await writeFile(audio, Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength), {flag:'wx'});
    }
    const encoder = spawn('ffmpeg', [
      '-nostdin','-n','-hide_banner','-loglevel','error',
      '-f','rawvideo','-pix_fmt','rgba','-s','1920x1080','-r',String(film.fps),'-i','pipe:0',
      ...(samples ? ['-f','f32le','-ar','48000','-ac','1','-i',audio] : []),
      '-vf','scale=in_range=pc:out_range=tv:out_color_matrix=bt709,format=yuv420p',
      '-colorspace','bt709','-color_trc','bt709','-color_primaries','bt709',
      '-c:v','libx264','-threads','4','-preset','veryfast','-crf','15',
      ...(samples ? ['-c:a','aac','-b:a','160k'] : ['-an']),
      '-map_metadata','-1','-fflags','+bitexact',
      '-metadata:s:v','encoder=','-metadata:s:a','encoder=','-movflags','+faststart',movie
    ], {stdio:['pipe','ignore','inherit'],windowsHide:true});
    const closed = new Promise((resolve,reject) => {
      encoder.once('error', reject);
      encoder.once('close', code => code === 0 ? resolve() : reject(Error(`FFmpeg exit ${code}`)));
    });
    function* frames() {
      for (let i=0; i<film.frames; i++) {
        film.draw(i);
        yield Buffer.from(canvas.data());
      }
    }
    const [exit, pipe] = await Promise.allSettled([closed,pipeline(frames(), encoder.stdin)]);
    if (exit.status==='rejected') throw exit.reason;
    if (pipe.status==='rejected') throw pipe.reason;
    await copyFile(movie, dest, constants.COPYFILE_EXCL);
  } finally {
    for (const file of [audio,movie]) {
      const info = await lstat(file).catch(err => { if (err.code !== 'ENOENT') throw err; });
      if (info?.isFile()) await unlink(file);
    }
    await rmdir(dir);
  }
}
