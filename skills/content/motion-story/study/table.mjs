// A common 10.5 second clock for the original middle shot and the two proofs.
export function composeMeasure(canvas, assets, data, series) {
  const ctx=canvas.getContext('2d'), W=1024,H=576, fps=60,offset=282,n=630;
  const cm=W/234, origin=97.5*cm, wall=origin+125*cm;
  const old=series.create(canvas,Object.fromEntries(series.files.dining.map(k=>[k,assets.old])),series.story('dining'));
  const clip=x=>Math.max(0,Math.min(x,1));
  function ease(t,a,b){const u=clip((t-a)/(b-a));return u*u*u*(10+u*(6*u-15))}
  function pose(frame){
    const t=Math.max(0,Math.min(n-1,frame))/fps;
    const join=ease(t,2.22,3.40),slide=ease(t,7.20,8.86);
    return {t,join,slide,L:origin-22*cm*slide,R:wall-35*cm*join,d:125-35*join+22*slide};
  }
  function box(x,y,w,h,fill){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h)}
  function save(fn){ctx.save();fn();ctx.restore()}
  function crop(x,y,w,h,fn){save(()=>{ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();fn()})}
  function fade(a,fn){if(a>0)save(()=>{ctx.globalAlpha*=clip(a);fn()})}
  function line(x,y,X,Y,c,s=1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.strokeStyle=c;ctx.lineWidth=s;ctx.stroke()}
  function ramp(x,y,X,Y,stops){const g=ctx.createLinearGradient(x,y,X,Y);for(const [a,c] of stops)g.addColorStop(a,c);return g}
  const rand=i=>{const k=Math.sin(7.472*i+3.188)*42871.14;return k-Math.floor(k)};
  // Recompose the existing plan (same table cutout, floor, cabinet and palette).
  function plan({L,R}) {
    const tile=40.5*cm,x0=origin-200*cm,y0=H/2-110.85*cm;
    for(let i=0;i<10;i++)for(let j=0;j<8;j++)box(x0+i*tile,y0+j*tile,tile+1,tile+1,(i+j)%2?'#e7ddc6':'#d3d8c5');
    box(0,0,W,H,ramp(x0,H-28,wall,0,[[0,'#f7df9624'],[.49,'#fffcca40'],[.5,'#00402c13'],[1,'#1b423c21']]));
    if(R<wall){
      box(R-30,0,40,H,ramp(R-30,0,R,0,[[0,'#4c331800'],[1,'#35260d4a']]));box(R,0,wall-R,H,'#a06a3a');
      for(let j=0;j<31;j++)line(R+4,20*j,wall,20*j+3,'#fbc68047',1.5+rand(j)*3);
      for(let j=-1;j<=1;j++){const y=H/2+244*j;line(R,y,wall,y,'#60361c',5);line(R+10,y+86,R+10,y+152,'#ffe9ba',5)}
    }
    box(wall,0,W-wall,H,'#172e2b');
    save(()=>{ctx.shadowColor='#2417035f';ctx.shadowOffsetX=-6;ctx.shadowOffsetY=10;ctx.shadowBlur=13;
      const tw=212*cm, th=tw/1.07;
      ctx.drawImage(assets.old,L-45*cm-tw/2,H/2-th/2,tw,th)})
  }
  // The stills sample real translations and lighting. Interpolate in object space so edges stay sharp.
  function photo({join,slide}) {
    function plate(k,x=0){ctx.drawImage(assets[k],x,0,W,H)}
    if(!join){plate('table');return}
    if(slide===1){plate('shifted');return}
    if(join<1){
      // The rigid cabinet enters behind the fixed wall. Sample the changing light
      // separately from its silhouette so the wall cannot double during travel.
      const v=5*join, R=wall-35*cm*join;
      const keys=[0,1,2,3,4,5];
      const ix=keys.findIndex(q=>q>=v),a=keys[ix-1],b=keys[ix];
      const key=i=>i===5?'combined':i===0?'table':'joinery-'+i;
      plate('table');
      const tx=(1-join)*35*cm;
      // Use the real plate on the floor until the edge of the penumbra.
      // Project just the shadow, not a second moving copy of the floor joint.
      const far=wall-b*7*cm-42;
      crop(0,0,far,H,()=>{plate(key(a));fade((v-a)/(b-a),()=>plate(key(b))) });
      const fill=ramp(R-43,0,R,0,[[0,'#20171100'],[.17,'#20171109'],[.31,'#201711bf'],[.90,'#201711c3'],[1,'#201711de']]);
      fade(ease(v,0,.38),()=>box(R-43,0,43,H,fill));
      fade(ease(join,.91,1),()=>crop(0,0,R-.4,H,()=>plate('combined')));
      crop(R-.5,0,wall-R+.5,H,()=>plate('combined',tx));
      return;
    }
    plate('combined');
    if(slide>0){
      const step=1;
      const v=8*slide,lo=Math.floor(v/step)*step,hi=Math.min(8,lo+step),mix=(v-lo)/step;
      function draw(i){
        const k=i===0?'combined':i===8?'shifted':'travel-'+i;
        const tx=(i-v)*2.75*cm;
        crop(0,0,659,H,()=>plate(k,tx));
      }
      draw(lo);fade(mix,()=>draw(hi));
    }
  }
  const ink='#251b13';
  const roman='"Bodoni MT","Bodoni 72","Times New Roman",serif';
  const body='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  function words(s,x,y,size,maxWidth){
    ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.fillStyle=ink;
    ctx.font=`500 ${size}px ${body}`;ctx.fillText(s,x,y,maxWidth);
  }
  function readout(s,x,y){
    const h=s==='125'?128:s==='112'?133:136;
    ctx.textAlign='left';ctx.textBaseline='alphabetic';ctx.fillStyle=ink;
    const font=`${h}px ${roman}`;ctx.font=font;
    const widths=[...s].map(c=>ctx.measureText(c).width),space=-h*(s==='112'?.102:.048);
    const span=widths.reduce((a,b)=>a+b,0)+(s.length-1)*space;
    ctx.font=`italic 42px ${roman}`;const unit=ctx.measureText('cm').width;
    const total=span+10+unit;let left=-total/2;
    save(()=>{ctx.translate(x,y);ctx.scale(Math.min(1,(s.length===2?219:271)/total),1);
      ctx.font=font;
      for(let i=0;i<s.length;i++){ctx.fillText(s[i],left,0);left+=widths[i]+space}
      ctx.font=`italic 42px ${roman}`;ctx.fillText('cm',left-space+10,-1)
    })
  }
  function marks({t,join,slide,L,R}){
    const mid=(L+R)/2,center=mid+18+36*join-21*slide;
    const y=312, end=L+(R-L)*ease(t,0,.61);
    const lineInk='#211a12';
    fade(ease(t,0,.18),()=>{
      line(L,y,end,y,lineInk,2.6);
      for(const x of [L,end]){
        line(x-6,y+11,x+6,y-11,'#fff6d9',7);line(x-6,y+11,x+6,y-11,lineInk,3.7)
      }
    });
    function number(s,a,start,end,exit){
      const enter=ease(t,a,start),leave=ease(t,end,exit);
      if(leave===1||enter===0)return;
      crop(442-120*slide,136,585,163,()=>fade((1-leave)*Math.min(1,enter*2.6),()=>readout(s,center,287+114*(1-enter)-4*leave)))
    }
    number('125',.27,.87,1.98,2.22);number('90',3.33,3.85,6.94,7.20);number('112',8.80,9.26,11,12);
    const label=(s,a,b,c,e)=>fade(ease(t,a,b)*(1-ease(t,c,e)),()=>words(s,mid+9,355,35,298));
    label('桌边到墙面',.45,.84,2.04,2.24);
    label('放入 35 cm 深柜',2.28,2.52,3.17,3.41);
    label('桌边到柜门',3.45,3.75,4.85,5.09);
    label('通行参考 112 cm',5.12,5.41,6.85,7.14);
    label('餐桌左移 22 cm',7.18,7.49,11,12);
    if(join>0&&join<1||slide>0&&slide<1){
      const start=slide>0?7.2:2.22, stop=slide>0?8.86:3.40;
      const a=ease(t,start,start+.17)*(1-ease(t,stop-.16,stop));
      fade(a,()=>{
        const x=slide>0?L:R,s=slide>0?-1:1;
        for(let i=0;i<3;i++)line(x+s*(i*7+15),y-7,x+s*(i*7+15),y+7,'#fff4dc',2.3)
      });
    }
  }
  function draw(mode,frame){
    const f=Math.round(Math.min(n-1,Math.max(0,frame)));
    if(mode===0){old.draw(f+offset);return}
    const p=pose(f);
    save(()=>{ctx.scale(canvas.width/W,canvas.height/H);ctx.imageSmoothingEnabled=true;
      if(mode===1)plan(p);else photo(p);marks(p)})
  }
  // Alternate action after playback. The crop follows the cabinet; the other wall is off-screen.
  function alternate(){
    const trial=series.layout({room:310,cabinet:35});
    const slide=(trial.clear-90)/22, L=origin-22*cm*slide, R=wall-35*cm;
    save(()=>{
      ctx.scale(canvas.width/W,canvas.height/H);
      photo({join:1,slide});ctx.textBaseline='alphabetic';
      line(L,312,R,312,ink,2.6);
      for(const x of [L,R]){line(x-6,323,x+6,301,'#fff6d9',7);line(x-6,323,x+6,301,ink,3.7)}
      readout(String(trial.clear),(L+R)/2+58,287);
      words('通行还差 '+trial.need+' cm',(L+R)/2+9,355,35,298);
    });
    return `左侧 ${trial.far} cm，右侧 ${trial.clear} cm，还差 ${trial.need} cm。`;
  }
  return {draw,pose,alternate};
}
