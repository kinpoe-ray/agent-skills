import { lstat, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { encode } from './encode.mjs';
import Story from './story.js';
import filmSource from './film.js';
import Scenes from './examples/scenes.js';
import Daylight from './studio/light.js';
import Series from './series/films.js';

const help = `node render.mjs [story.json|${Object.keys(Scenes.catalog).join('|')}] output.html|output.png|output.mp4
node render.mjs --daylight plates-directory output.html|output.png|output.mp4
node render.mjs --series plates-directory dining|mix|stay|edit.json output.html|output.png|output.mp4
Only the MP4 export needs FFmpeg. Existing files are never replaced.`;

async function local(file, limit) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > limit) throw Error(`Invalid local input: ${file}`);
  return readFile(file);
}

async function plateURL(dir, name) {
  const bytes = await local(join(dir,name),16*1024*1024);
  const png = name.endsWith('.png');
  if (png ? !bytes.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')) :
            bytes[0]!==255 || bytes[1]!==216 || bytes[2]!==255) {
    throw Error(`Expected ${png?'PNG':'JPEG'}: ${name}`);
  }
  return `data:image/${png?'png':'jpeg'};base64,`+bytes.toString('base64');
}

async function readDaylight(dir) {
  const geometry = JSON.parse((await local(join(dir,'geometry.json'), 1024)).toString('utf8').trim());
  const depth = Daylight.depthOf(geometry?.depth);
  const plates = {};
  for (const name of Daylight.names) plates[name] = await plateURL(dir, name+'.jpg');
  return {depth, plates};
}

async function readSeries(dir, input, gallery) {
  const series = Object.hasOwn(Series.files,input) ? Series.story(input) :
    Series.parse(JSON.parse((await local(input,4096)).toString('utf8').trim()));
  const names = gallery ? Object.values(Series.files).flat() : Series.files[series.film];
  const plates = {};
  for (const name of names) plates[name] = await plateURL(dir,name);
  return {series, plates};
}

async function buildPage(story) {
  const [dir, scripts] = story.series ? ['series/', ['score.js','films.js']] :
    story.plates ? ['studio/', ['light.js', '../examples/scenes.js']] :
    story.example ? ['examples/', ['scenes.js']] : ['', ['story.js', 'film.js']];
  const source = name => readFile(new URL(dir+name, import.meta.url), 'utf8');
  let html = await source('index.html');
  for (const name of scripts) {
    const js = await source(name);
    html = html.replace(`<script src="${name}"></script>`, () => `<script>${js}</script>`);
  }
  const seed = Story.serialize(story);
  return html.replace('id="seed" type="application/json">null', () => `id="seed" type="application/json">${seed}`);
}

async function draw(story) {
  const require = createRequire(import.meta.url);
  const { createCanvas, Path2D, loadImage } = require('@napi-rs/canvas');
  const canvas = createCanvas(1920,1080);
  const decode = url => loadImage(Buffer.from(url.split(',')[1], 'base64'));
  if (story.plates) {
    const plates = {};
    for (const [name,url] of Object.entries(story.plates)) plates[name] = await decode(url);
    const film = story.series ? Series.create(canvas, plates, story.series) : Daylight.create(canvas, plates, story.depth);
    return {film, canvas};
  }
  if (story.example) return { film: Scenes.create(canvas,story), canvas };
  const image = story.image ? await decode(story.image) : null;
  const film = filmSource.createFilm(canvas, createCanvas, Path2D, story, image);
  return { film, canvas };
}

async function main(args) {
  if (args.length===1 && args[0]==='--help') return console.log(help);
  const daylight = args[0]==='--daylight', series = args[0]==='--series';
  const argc = daylight ? 3 : series ? 4 : 0;
  if (argc ? args.length!==argc : args.length<1 || args.length>2) throw Error(help);
  const out = resolve(args.at(-1));
  const format = extname(out).toLowerCase();
  if (!['.html','.png','.mp4'].includes(format)) throw Error(help);
  const exists = await lstat(out).catch(err => { if (err.code !== 'ENOENT') throw err; });
  if (exists) throw Error(`Output exists. Choose another name: ${out}`);
  let story = Story.read(Story.sample);
  if (series) {
    story = await readSeries(resolve(args[1]),args[2],format==='.html');
  } else if (daylight) {
    story = await readDaylight(resolve(args[1]));
  } else if (args.length===2 && Object.hasOwn(Scenes.catalog,args[0])) {
    story = Scenes.project(args[0]);
  } else if (args.length===2) {
    const input = await stat(args[0]);
    if (!input.isFile() || input.size > Story.maxBytes) throw Error('Expected a JSON file up to 12 MiB.');
    const data = JSON.parse((await readFile(args[0], 'utf8')).trim());
    story = data?.example !== undefined ? Scenes.parse(data) : Story.read(data);
  }
  if (format==='.html') {
    await writeFile(out, await buildPage(story), {flag:'wx'});
  } else {
    const scene = await draw(story);
    if (format==='.png') {
      scene.film.draw(scene.film.frames-1);
      await writeFile(out, scene.canvas.toBuffer('image/png'), {flag:'wx'});
    } else {
      await encode(scene, out);
    }
  }
  console.log(out);
}

main(process.argv.slice(2)).catch(err=>{
  console.error(err.code==='MODULE_NOT_FOUND' ? 'Missing Canvas dependency. Run npm install in the project folder.' :
    err.code==='ENOENT' && err.path==='ffmpeg' ? 'FFmpeg not found on PATH.' : err.message);
  process.exitCode=1;
});
