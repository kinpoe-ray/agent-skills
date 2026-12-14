// Authoring helper for your own trusted scene code. Existing project JSON never loads scripts.
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { encode } from './encode.mjs';
import Story from './story.js';
import Series from './series/films.js';

const fps = 60;
const require = createRequire(import.meta.url);
const text = path => readFile(new URL(path, import.meta.url), 'utf8');
const label = s => typeof s === 'string' && s.trim() && s.length <= 60 && !/[\r\n]/.test(s);

function validate({title, takes, pick, frames, marks, create, width, note, challenge}) {
  if (!label(title) || !Array.isArray(takes) || ![2,3].includes(takes.length) ||
      !takes.every(label) || new Set(takes).size !== takes.length) throw Error('Name the shot and 2 or 3 distinct takes.');
  if (!Number.isInteger(pick) || pick<0 || pick>=takes.length) throw Error('Choose a zero-based take index.');
  if (!Number.isInteger(frames) || frames<3 || !Array.isArray(marks) || marks.length<3 || marks.length>5 ||
      !marks.every((v,i)=>Number.isInteger(v) && v>=0 && v<frames && (!i || v>marks[i-1]))) {
    throw Error('Give 3–5 increasing frame indices within the shot, starting at 0 or later.');
  }
  if (!Number.isInteger(width) || width<240 || width>800) throw Error('Proof width must be 240–800 pixels.');
  if (typeof create !== 'function' || typeof note !== 'string' || (challenge!==undefined && !label(challenge))) throw Error('Invalid scene, note or challenge.');
}

function sheet(spec, scene, canvas) {
  const { createCanvas } = require('@napi-rs/canvas');
  const {width, marks, takes} = spec;
  const height = Math.round(width*9/16), gap = 8, head = 34;
  const image = createCanvas((width+gap)*marks.length+gap, (height+head)*takes.length+gap);
  const g=image.getContext('2d');
  g.fillStyle='#191918';g.fillRect(0,0,image.width,image.height);
  g.font='14px "Microsoft YaHei", "PingFang SC", sans-serif';
  for(const [row,take] of takes.entries()){
    for(const [column,at] of marks.entries()){
      const x=gap+column*(width+gap),y=head+row*(height+head);
      scene.draw(row,at);
      g.drawImage(canvas,x,y,width,height);
      g.fillStyle='#faf8f3';g.textAlign='left';g.fillText(take,x,y-10,width-132);
      g.fillStyle='#d0cec9';g.textAlign='right';g.fillText(`${(at/fps).toFixed(2)} s · f${at}`,x+width,y-10,125);
    }
  }
  return image.toBuffer('image/png');
}

async function page(spec, compare) {
  const { title,takes,frames,pick,create,images,data,note,challenge,withSeries }=spec;
  // Only bundle a locally authored, self-contained factory, never a path or code from JSON.
  const factory=Function.prototype.toString.call(create);
  if (!/^function\s*(?:[a-zA-Z_$][\w$]*)?\s*\(/.test(factory) || /<\/script|<!--|\[native code\]/i.test(factory)) {
    throw Error('Use a standalone function declaration without HTML script delimiters.');
  }
  const plates=Object.create(null);
  for(const [id,source] of Object.entries(images)) {
    const {createCanvas}=require('@napi-rs/canvas');
    const bitmap=createCanvas(source.width,source.height);
    bitmap.getContext('2d').drawImage(source,0,0);
    plates[id]=bitmap.toDataURL('image/webp',.94);
  }
  const seed=Story.serialize({title,takes,frames,fps,pick,data,note,challenge,plates,compare});
  const extra=withSeries ? 'const compose=()=>{};\n'+await text('./series/films.js') : '';
  const template=await text('./study/index.html');
  const slots={library:extra, factory, seed};
  return template.replace(/\/\* (library|factory|seed) \*\/(?:null)?/g,(_,key)=>slots[key]);
}

// PNG: the same instants at phone size. HTML: silent playback. MP4: selected take only.
export async function writeStudy(input, file, {compare=true}={}) {
  const spec={width:374,images:{},data:null,note:'',...input};
  validate(spec);
  if(typeof file!=='string'||!file)throw Error('Choose an unused .png, .html or .mp4 output.');
  const dest=resolve(file),ext=extname(dest).toLowerCase();
  if(!['.png','.html','.mp4'].includes(ext)) throw Error('Expected .png, .html or .mp4.');
  if(await lstat(dest).catch(err=>{if(err.code!=='ENOENT')throw err}))throw Error(`Output exists: ${dest}`);
  if(ext==='.html')return writeFile(dest,await page(spec,compare),{flag:'wx'});
  const {createCanvas}=require('@napi-rs/canvas');
  const canvas=createCanvas(1920,1080);
  const scene=spec.create(canvas,spec.images,spec.data,spec.withSeries?Series:undefined);
  if(ext==='.png')return writeFile(dest,sheet(spec,scene,canvas),{flag:'wx'});
  const film={fps,frames:spec.frames,draw:f=>scene.draw(spec.pick,f),sound:spec.sound};
  return encode({film,canvas},dest);
}
