import { lstat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { writeStudy } from '../study.mjs';
import compose from '../series/score.js';
import { composeMeasure } from './table.mjs';

const names = ['old','table','combined','shifted',
  ...Array.from({length:4},(_,i)=>`joinery-${i+1}`),
  ...Array.from({length:7},(_,i)=>`travel-${i+1}`)];

async function loadSet(dir) {
  const {loadImage}=createRequire(import.meta.url)('@napi-rs/canvas');
  const images={};
  for (const key of names) {
    const file=join(dir,key+'.png');
    const info=await lstat(file);
    if (!info.isFile() || info.size>32*1024*1024) throw Error(`Invalid source: ${key}.png`);
    const b=await readFile(file);
    if (b.length<24 || !b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex'))) throw Error(`Expected PNG: ${key}`);
    const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
    if (!w || !h || w>4096 || h>4096 || (key==='old' ? Math.abs(w/h-1.07)>.01 : w*9!==h*16) ||
        (images.table && w!==images.table.width)) throw Error(`Unexpected plate dimensions: ${key}`);
    images[key]=await loadImage(b);
  }
  return images;
}

// The visual clock starts at frame 282 of the original 20-second dining film.
function sound(hz){
  const from=282*hz/60, pcm=compose('dining',20,hz).slice(from,from+630*hz/60);
  for(let i=0;i<pcm.length;i++)pcm[i]*=Math.min(1,i/(.16*hz),(pcm.length-1-i)/(.42*hz));
  return pcm;
}

async function main([dir,file,...extra]){
  if(!dir||!file||extra.length)throw Error('node study/clearance.mjs <plates> <proof.png|review.html|clip.mp4>');
  await writeStudy({
    title:'餐桌之外 · 应该量到哪里？',takes:['原片','旧素材重排','重拍光影'],pick:2,
    frames:630,marks:[74,250,483,592],create:composeMeasure,images:await loadSet(dir),withSeries:true,sound,
    note:'同一段 10.5 秒，三版共用时钟。先量到墙是 125 cm；放进 35 cm 深的餐边柜，量到柜门只剩 90 cm。桌子左移 22 cm 后，两侧分别为 88 和 112 cm。\n房间净宽 325 cm，桌宽 90 cm，左侧起初留 110 cm。试摆参考为左侧只坐人 82 cm、右侧可从就座者背后走过 112 cm，都从桌边量，已含座椅。依据 NKBA 厨房规划指南第 8 条向上取整，不是法规或无障碍净宽。请另行试走、开柜。\n局部视野固定在柜门一侧，看不到另一面墙。最后的试算只重定位桌椅，不是房间实测。',
    challenge:'餐厅窄 15 cm，过道还够吗？'
  },file);
}
main(process.argv.slice(2)).catch(err=>{console.error(err.message);process.exitCode=1});
