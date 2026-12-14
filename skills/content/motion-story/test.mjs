import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import Story from './story.js';
import engine from './film.js';
import Scenes from './examples/scenes.js';
import Daylight from './studio/light.js';
import Series from './series/films.js';
import { writeStudy } from './study.mjs';
import { composeMeasure } from './study/table.mjs';
import { drinks, quote } from './study/drinks.mjs';
import { Script } from 'node:vm';

const { createCanvas, Path2D, loadImage } = createRequire(import.meta.url)('@napi-rs/canvas');
const render = fileURLToPath(new URL('render.mjs',import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
function scene(input) {
  const surface=createCanvas(1920,1080);
  const film=engine.createFilm(surface,createCanvas,Path2D,Story.read(input));
  return { ...film, pixels(frame){film.draw(frame); return digest(surface.data());} };
}

function testScene(canvas,images,data){
  const g=canvas.getContext('2d');
  return {draw(take,frame){
    g.fillStyle=`rgb(${data.r},${take*75},${frame*10})`;
    g.fillRect(0,0,canvas.width,canvas.height);
  }};
}
const study={title:'Field test',takes:['wide','detail'],marks:[1,4,9],frames:10,pick:1,create:testScene,data:{r:145}};

test('Each column compares the same frame, at the requested phone width',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'proof-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const width of [320,374]){
    const file=join(dir,width+'.png'),h=Math.round(width*9/16);
    await writeStudy({...study,width},file);
    const img=await loadImage(await readFile(file));
    const g=createCanvas(img.width,img.height).getContext('2d');g.drawImage(img,0,0);
    for(const take of [0,1])for(const [i,f] of study.marks.entries()){
      const pixel=g.getImageData(32+i*(width+8),65+take*(h+34),1,1).data;
      assert.deepEqual([...pixel],[145,75*take,10*f,255]);
    }
    await assert.rejects(writeStudy(study,file),/Output exists/);
  }
});

test('New-topic study player embeds author code once, with plain data and no file or URL imports',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'new-topic-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  for(const compare of [false,true]){
    const file=join(dir,compare?'cuts.html':'solo.html');
    const note='</script><i>$& /* factory */</i>';
    await writeStudy({...study,note},file,{compare});
    const html=await readFile(file,'utf8');
    assert.doesNotMatch(html,/<script src=|<i>\$&|function decisionFilms/);
    const seed=JSON.parse(html.match(/application\/json">(.*?)<\/script>/s)[1]);
    assert.equal(seed.compare,compare);assert.equal(seed.note,note);
    assert.deepEqual(seed.data,study.data);
    new Script(html.match(/<script>(.*?)<\/script>/s)[1]);
  }
});

test('Invalid clocks, mixed-up takes and inline script boundaries are rejected before export',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'reject-study-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const file=join(dir,'bad.html');
  for(const bad of [{frames:2},{marks:[1,4,10]},{marks:[0,4,4]},{marks:[0,4.5,8]},{width:100},
                    {takes:['same','same']},{pick:2},{create:'path.js'},{create:function(){return '</script>'}}]){
    await assert.rejects(writeStudy({...study,...bad},file),err=>!err.message.includes('Output exists'));
  }
  await assert.rejects(readFile(file),{code:'ENOENT'});
  await assert.rejects(writeStudy({...study,sound:()=>new Float32Array(7)},join(dir,'bad.mp4')),/matching the film/);
});

test('The drink CLI writes a real page from a linked skill directory',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'linked-skill-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const linked=join(dir,'linked skill');
  await symlink(fileURLToPath(new URL('.',import.meta.url)),linked,process.platform==='win32'?'junction':'dir');
  const run=()=>execFileSync(process.execPath,[join(linked,'study','drinks.mjs'),'sample.html'],{cwd:dir,stdio:'pipe'});
  run();
  const page=await readFile(join(dir,'sample.html'),'utf8');
  assert.match(page,/第二杯半价/);
  assert.throws(run,/Output exists/);
});

test('The drink price and verdict never lead a changing straw, including the tie',()=>{
  const c=createCanvas(1920,1080),s=drinks.create(c,{},drinks.data);
  const visible=new Set();
  for(let f=0;f<drinks.frames;f++){
    const {row,lengths,money,result,showPrice}=s.state(f);
    if((showPrice && f>=88 && f<422) || money || result){
      assert.deepEqual(lengths,row.savings,`visible amount out of phase at frame ${f}`);
      visible.add(row.price);
    }
  }
  assert.deepEqual([...visible],[10,20,30]);
  assert.equal(s.state(201).showPrice,0);assert.equal(s.state(251).showPrice,1);
  assert.deepEqual(s.state(251).lengths,[10,10]);
  for(let cents=1000;cents<=3000;cents++){
    // Compare what would be paid, before monetary rounding, independently of the savings function.
    const a=3000*10+cents*5,b=(3000+cents)*8;
    const result=quote(cents/100);
    assert.equal(result.winner,Math.sign(b-a));
    assert.ok(Math.abs(result.gap-Math.abs(b-a)/1000)<1e-8);
  }
  const at=(i,f)=>{s.draw(i,f);return digest(c.data())};
  const middle=at(1,251);assert.notEqual(middle,at(0,251));at(1,599);at(1,0);assert.equal(middle,at(1,251));
});

test('The measured cut keeps dimension endpoints attached, including reverse travel and the narrower trial',()=>{
  const c=createCanvas(480,270),images={};
  for(const k of ['old','table','combined','shifted',...Array.from({length:4},(_,i)=>`joinery-${i+1}`),...Array.from({length:7},(_,i)=>`travel-${i+1}`)])images[k]=createCanvas(64,36);
  const cut=composeMeasure(c,images,null,Series);
  for(let f=0;f<630;f++){
    const {L,R,d}=cut.pose(f);
    assert.ok(Math.abs((R-L)*234/1024-d)<1e-8);
    assert.ok(d>=90&&d<=125);
  }
  assert.deepEqual([72,250,592].map(i=>cut.pose(i).d),[125,90,112]);
  const still=(mode,f)=>{c.getContext('2d').clearRect(0,0,c.width,c.height);cut.draw(mode,f);return digest(c.data())};
  const frames=[0,150,171,201,240,440,483,531,600];
  const forward=frames.map(i=>still(2,i));assert.match(cut.alternate(),/82.*103.*9/);
  assert.deepEqual(frames.reverse().map(i=>still(2,i)),forward.reverse());
  assert.equal(new Set([0,1,2].map(i=>still(i,250))).size,3);
});

test('Shading clips at the window, policy follows stay date, and mix affects totals',()=>{
  assert.equal(Scenes.shadeAt(80,30).percent,26);
  assert.equal(Scenes.shadeAt(80,70).covered,1.8);
  assert.equal(Scenes.shadeAt(40,70).percent,61);
  assert.equal(Scenes.rule(31).amount,500);
  assert.equal(Scenes.rule(32).amount,650);
  assert.deepEqual(Scenes.breakdown(20).map(s=>s.total),[170,220,130]);
  assert.equal(Scenes.mixStage(15,80).right.rate,22);
  assert.equal(Scenes.mixStage(15,20).right.rate,13);
  assert.equal(Scenes.mixStage(15,90).right.rate,23.5);
});

test('Both shading cuts reserve 100 percent for full coverage',()=>{
  for(let d=40;d<=120;d+=5)for(let n=300;n<=700;n++){
    const angle=n/10,shade=Scenes.shadeAt(d,angle);
    assert.equal(shade.percent===100,shade.covered===1.8,`${d} cm at ${angle} degrees`);
    assert.equal(shade.percent,Daylight.measure(d,angle).percent);
  }
});

test('A fading dining caption measures the passage, not the amount moved',()=>{
  const canvas=createCanvas(320,180),g=canvas.getContext('2d');
  const plates=Object.fromEntries(Series.files.dining.map(k=>[k,createCanvas(32,18)]));
  const film=Series.create(canvas,plates,Series.story('dining',{room:310,cabinet:35}));
  const words=[];
  g.fillText=value=>{if(String(value).includes('少了'))words.push(value)};
  for(let f=707;f<726;f++)film.draw(f);
  assert.ok(words.length>0);
  assert.deepEqual([...new Set(words)],['比 112 cm 少了 37 cm']);
});

test('The table moves only as far as both seating clearances allow',()=>{
  const example=Series.layout(Series.story('dining').values);
  assert.deepEqual([example.near,example.shift,example.far,example.clear],[90,22,88,112]);
  for(let room=300;room<=360;room++)for(let cabinet=20;cabinet<=45;cabinet++){
    const d=Series.layout({room,cabinet});
    assert.equal(d.far+d.table+d.clear+cabinet,room);
    assert.ok(d.far>=82 && d.shift>=0);
    assert.equal(d.need,Math.max(0,82+90+112+cabinet-room));
    if(d.need)assert.equal(d.far,82);
    if(d.near>=112)assert.equal(d.shift,0);
  }
});

test('Composition changes the total even with both group rates fixed',()=>{
  assert.deepEqual([Series.customers(80,true).total,Series.customers(80).total,Series.customers(20).total],[170,220,130]);
  for(let share=10;share<=90;share+=10){
    const c=Series.customers(share);
    assert.equal(c.percent,10+share*.15);
    assert.equal(Series.composition(8,share).rows,8);
    assert.equal(Series.composition(14,share).rows*100,c.returning);
    assert.equal(c.returning+c.fresh,1000);
    assert.equal(c.total,c.a+c.b);
  }
});

test('Each hotel night has its own effective date and actual-charge limit',()=>{
  const nights=Series.stay({start:31,price:600});
  assert.deepEqual(nights.nights.map(n=>n.paid),[500,600]);
  assert.equal(nights.correct,1100);assert.equal(nights.excess,100);
  for(const start of [30,31,32])for(let price=400;price<=800;price+=25){
    const s=Series.stay({start,price});
    assert.equal(s.correct,(32-start)*Math.min(500,price)+(start-30)*Math.min(650,price));
    assert.equal(s.guess,2*Math.min(price,650));
  }
});

test('Film edits reject extra fields, replay frames out of order, and have distinct scores',()=>{
  for(const name of ['toString','__proto__','model'])assert.throws(()=>Series.story(name));
  for(const edit of [{share:33},{share:20,url:'file'},{share:'20'}])assert.throws(()=>Series.story('mix',edit));
  assert.throws(()=>Series.parse({...Series.story('dining'),src:'file'}));
  const music=new Set();
  for(const name of Object.keys(Series.files)){
    const canvas=createCanvas(320,180),plates=Object.fromEntries(Series.files[name].map(n=>[n,createCanvas(64,36)]));
    const edit=Series.story(name),film=Series.create(canvas,plates,edit);
    const at=i=>{film.draw(i);return digest(canvas.data())};
    const result=at(film.result);assert.notEqual(at(film.poster),result);assert.equal(at(film.result),result);
    const pcm=film.sound(48000);assert.equal(film.frames,1200);assert.equal(pcm.length,film.frames*800);
    assert.ok(pcm.every(x=>Math.abs(x)<1));music.add(digest(pcm));
  }
  assert.equal(music.size,3);
});

test('The gallery embeds the complete local set and reopens one saved edit',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'decisions-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const pic=createCanvas(64,36);
  for(const file of Object.values(Series.files).flat())await writeFile(join(dir,file),pic.toBuffer(file.endsWith('.png')?'image/png':'image/jpeg'));
  const edit=Series.story('stay',{start:32,price:500});await writeFile(join(dir,'custom.json'),JSON.stringify(edit));
  const run=ext=>execFileSync(process.execPath,[render,'--series',dir,'custom.json','study.'+ext],{cwd:dir,stdio:'pipe'});
  run('html');run('png');assert.throws(()=>run('html'),/Output exists/);
  const html=await readFile(join(dir,'study.html'),'utf8');
  assert.doesNotMatch(html,/<script src=/);
  const seed=JSON.parse(html.match(/<script id="seed" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(seed.series,edit);
  assert.deepEqual(Object.keys(seed.plates),Object.values(Series.files).flat());
});

test('The physical section agrees with the diagram and resolves the full-shade boundary',()=>{
  const {measure,frameForAngle,degrees,beat,fps}=Daylight;
  assert.ok(Math.abs(measure(80,30).threshold-66.03751)<.00001);
  assert.equal(measure(80,66).percent,99.8);
  assert.equal(measure(80,66.1).percent,100);
  assert.equal(measure(40,70).percent,61);
  for(const a of [30,40,50,60,66.1,70]){
    const at=frameForAngle(a);
    assert.ok(Math.abs(degrees(at/fps/beat)-a)<.15);
    for(const depth of [40,80,120]){
      const expected=Scenes.shadeAt(depth,a);
      assert.ok(Math.abs(measure(depth,a).coverage*1.8-expected.covered)<1e-8);
    }
  }
  for(const value of ['80',39,120.5,121])assert.throws(()=>Daylight.depthOf(value));
});

test('The six-plate edit seeks independently of play order and cues sound only at full shade',()=>{
  const canvas=createCanvas(480,270);
  const plates=Object.fromEntries(Daylight.names.map((name,i)=>{
    const c=createCanvas(64,36),g=c.getContext('2d');
    g.fillStyle=`rgb(${i*35},90,60)`;g.fillRect(0,0,c.width,c.height);
    return [name,c];
  }));
  assert.throws(()=>Daylight.create(canvas,{...plates,model:createCanvas(2,2)}),/16:9/);
  const film=Daylight.create(canvas,plates,80);
  assert.equal(film.frames,1274);assert.equal(film.fps,60);
  function frame(i,angle){film.draw(i,angle);return digest(canvas.data())}
  const frames=[21,100,173,260,382,549,785,951,1065,1240];
  const hashes=frames.map(i=>frame(i));
  assert.equal(new Set(hashes).size,frames.length);
  assert.notEqual(frame(0,30),frame(0,70));
  assert.equal(frame(0,50),frame(709,50));
  assert.deepEqual(frames.reverse().map(i=>frame(i)),hashes.reverse());
  const score=film.sound(48000), short=Daylight.create(canvas,plates,40).sound(48000);
  assert.equal(score.length,800*film.frames);
  assert.equal(digest(score),digest(film.sound()));
  assert.ok(score.every(v=>Number.isFinite(v) && Math.abs(v)<1));
  const cue=film.frameForAngle(film.threshold)*800;
  assert.equal(digest(score.subarray(0,cue)),digest(short.subarray(0,cue)));
  assert.notEqual(digest(score.subarray(cue)),digest(short.subarray(cue)));
});

test('A local plate set makes a portable viewer, without embedding the source folder or arbitrary metadata',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'sun-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const run=name=>execFileSync(process.execPath,[render,'--daylight',dir,join(dir,name)],{cwd:dir,stdio:'pipe'});
  const config=join(dir,'geometry.json'), image=createCanvas(64,36).toBuffer('image/jpeg');
  await writeFile(config,'{"depth":0}');
  assert.throws(()=>run('bad.html'),/overhang/);
  await writeFile(config,'{"depth":80,"other":"</script>"}');
  for(const name of Daylight.names)await writeFile(join(dir,name+'.jpg'),image);
  run('viewer.html');
  const html=await readFile(join(dir,'viewer.html'),'utf8');
  assert.doesNotMatch(html,/<script src=/);assert.ok(!html.includes(dir));
  const data=JSON.parse(html.match(/<script id="seed" type="application\/json">(.*?)<\/script>/s)[1]);
  assert.deepEqual(Object.keys(data),['depth','plates']);
  assert.equal(data.depth,80);assert.deepEqual(Object.keys(data.plates),Daylight.names);
  for(const value of Object.values(data.plates))assert.equal(value,'data:image/jpeg;base64,'+image.toString('base64'));
  assert.throws(()=>run('viewer.html'),/Output exists/);
  run('still.png');
  const still=await loadImage(await readFile(join(dir,'still.png')));
  assert.deepEqual([still.width,still.height],[1920,1080]);
  await writeFile(join(dir,'model.jpg'),'not a photograph');
  assert.throws(()=>run('bad.html'),/Expected JPEG/);
});

test('Adjacent sectors meet on the same seam and approach a rectangle',()=>{
  let gap = Infinity;
  for(const n of [12,24,48,96]){
    const r=150, upper=Scenes.wedgePose(n,0,true,r), lower=Scenes.wedgePose(n,0,false,r);
    assert.ok(Math.abs(Math.hypot(upper.x-lower.x,upper.y-lower.y)-r)<1e-8);
    const newGap = Math.abs(Math.PI*r - n*(lower.x-upper.x));
    assert.ok(newGap<gap);gap=newGap;
  }
  assert.ok(gap<0.1);
});

test('Interactive examples accept only a known scene and its editable range',()=>{
  for (const key of ['constructor','toString','__proto__','missing']) assert.throws(()=>Scenes.project(key));
  for (const [name,value] of [['shade',77],['mix',0],['policy',47],['circle',12]]) assert.throws(()=>Scenes.project(name,value));
  assert.throws(()=>Scenes.parse({version:1,example:'mix',value:10,url:'invalid'}));
  for(const key of Object.keys(Scenes.catalog)){
    const canvas=createCanvas(960,540), project=Scenes.project(key), film=Scenes.create(canvas,project);
    film.draw(film.poster);const poster=digest(canvas.data());
    film.draw(1);assert.notEqual(poster,digest(canvas.data()));
    film.draw(film.poster);assert.equal(poster,digest(canvas.data()));
    assert.equal(film.frames*800,film.sound().length);
    const other=Scenes.create(canvas,Scenes.project(key,Scenes.catalog[key].max));
    other.draw(other.poster);assert.notEqual(poster,digest(canvas.data()));
  }
});

test('A saved explainer can be rendered into a self-contained editable page',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'lesson-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const project=join(dir,'edit.json'), out=join(dir,'portable.html');
  const payload={version:1,example:'policy',value:32};
  await writeFile(project,JSON.stringify(payload));
  execFileSync(process.execPath,[render,project,out],{cwd:dir});
  const html=await readFile(out,'utf8');
  assert.doesNotMatch(html,/<script src=/);
  assert.deepEqual(JSON.parse(html.match(/<script id="seed" type="application\/json">(.*?)<\/script>/s)[1]),payload);
});

test('Both examples round-trip without implicit fields',async()=>{
  for (const name of ['direct','process']) {
    const text=await readFile(new URL(`examples/${name}.json`,import.meta.url),'utf8');
    assert.deepEqual(Story.parse(text),JSON.parse(text));
  }
});

test('Reject incompatible or unsafe project fields before rendering',()=>{
  for(const input of [{title:'  '},{title:'风'.repeat(21)},{bpm:157},{bpm:'96'},{version:2},
    {subtitle:'line\nbreak'},{color:'#333'},{prompt:null},{script:'run'},
    {image:'photo.jpg'},{image:'https://example.invalid/i'},{image:'data:image/svg+xml;base64,PHN2Zz4='}]) {
    assert.throws(()=>Story.read({...Story.sample,...input}));
  }
  assert.equal(Story.read({...Story.sample,prompt:'   '}).prompt,'');
});

test('Removing the prompt shortens the opening and retains the same final artwork',()=>{
  const a=scene(Story.sample), b=scene({...Story.sample,prompt:''});
  assert.equal(a.fps,60); assert.equal(a.frames,510); assert.equal(b.frames,255);
  assert.notEqual(a.pixels(20),b.pixels(20));
  assert.equal(a.pixels(509),b.pixels(254));
  const first=a.pixels(170); a.pixels(365); a.pixels(0);
  assert.equal(first,a.pixels(170));
  assert.notEqual(first,scene({...Story.sample,prompt:'Show the sky.'}).pixels(170));
});

test('Changing the tempo keeps the synthesized sound exactly as long as the video',()=>{
  for (const [prompt,bpm,expected] of [['',96,300],['A new idea',120,480],['',156,185],['a',72,800]]) {
    const film=scene({...Story.sample,prompt,bpm});
    assert.equal(film.frames,expected);
    const pcm=film.sound(48000);
    assert.equal(pcm.length,800*expected);
    assert.ok(pcm.every(v=>Number.isFinite(v) && Math.abs(v)<1));
    assert.ok(pcm.some(v=>Math.abs(v)>.1));
    assert.equal(digest(pcm),digest(film.sound(48000)));
  }
});

test('A high-detail transparent PNG fits the exchange format and survives reopening', async()=>{
  const c = createCanvas(1920,1920), g = c.getContext('2d');
  const pixels = g.createImageData(1920,1920);
  const values = new Uint32Array(pixels.data.buffer);
  let seed = 19;
  for (let i=0; i<values.length; i++) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    values[i] = seed;
  }
  g.putImageData(pixels,0,0);
  g.clearRect(0,0,60,60);
  const image = Story.embed(c,'image/png',createCanvas);
  const text = Story.serialize({...Story.sample,image});
  assert.ok(Buffer.byteLength(text) <= Story.maxBytes);
  const reopened = Story.parse(text);
  const photo = await loadImage(Buffer.from(reopened.image.split(',')[1],'base64'));
  assert.equal(photo.width,photo.height);
  assert.ok(photo.width>=1000 && photo.width<1920);
  const probe = createCanvas(2,2).getContext('2d');
  probe.drawImage(photo,0,0);
  assert.equal(probe.getImageData(1,1,1,1).data[3],0);
});

test('A portable edit contains the chosen picture and treats caption markup as text',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'poster-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const photo=createCanvas(80,20), g=photo.getContext('2d');
  g.fillStyle='#00ee66';g.fillRect(0,0,80,20);
  const story={...Story.sample,subtitle:'</script><b>demo</b> $&',image:photo.toDataURL('image/png')};
  const project=join(dir,'test edit.json'), page=join(dir,'offline.html'), poster=join(dir,'result.png');
  await writeFile(project,JSON.stringify(story));
  const run=out=>execFileSync(process.execPath,[render,project,out],{cwd:dir,stdio:'pipe'});
  run(page);
  const html=await readFile(page,'utf8');
  assert.doesNotMatch(html,/<script src=|<\/script><b>demo/);
  const seed=html.match(/<script id="seed" type="application\/json">(.*?)<\/script>/s)[1];
  assert.deepEqual(Story.parse(seed),story);
  assert.throws(()=>run(page),/Output exists/);
  assert.equal(await readFile(page,'utf8'),html);
  run(poster);
  const image=await loadImage(await readFile(poster));
  assert.deepEqual([image.width,image.height],[1920,1080]);
  const output=createCanvas(1920,1080).getContext('2d');output.drawImage(image,0,0);
  const green=(x,y)=>{const [r,g,b]=output.getImageData(x,y,1,1).data;return r<20&&g>210&&b<125;};
  assert.ok(green(1450,535));assert.ok(green(1750,535));assert.ok(!green(1450,710));
});
