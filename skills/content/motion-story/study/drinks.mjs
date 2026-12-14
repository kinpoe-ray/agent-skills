// A non-spatial study. The input lives on the cup; equal lengths mean equal savings.
import {existsSync,realpathSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {writeStudy} from '../study.mjs';

const first=30, low=10, high=30, halfOff=50, bothOff=20; // 减免比例，百分数
const pivot=first*bothOff/(halfOff-bothOff);
export function quote(price){
  const a=price*halfOff, b=(first+price)*bothOff; // 整元示例，优惠额以分比较
  return {price, savings:[a/100,b/100],winner:Math.sign(a-b),gap:Math.abs(a-b)/100};
}
const samples=[low,pivot,high].map(quote);
const data={first,samples,offers:['第二杯半价','两杯都八折']};
const note=`虚构饮品店。第一杯 ${first} 元，第二杯原价 ${low} 至 ${high} 元。优惠只能选一个，无其他费用，按标价直接计算。\n吸管越长，省的钱越多。第二杯半价，省第二杯原价的 ${halfOff}%；两杯都八折，省两杯原价总和的 ${bothOff}%。\n${samples.map(v=>`第二杯 ${v.price} 元：半价省 ${v.savings[0]} 元，八折省 ${v.savings[1]} 元。`).join('\n')}\n第二杯每贵 1 元，半价多省 5 角，八折只多省 2 角。因此两者只在 ${pivot} 元打平。`;

function create(canvas,images,data){
  const g=canvas.getContext('2d'),{samples,first,offers}=data;
  const [low,even,high]=samples, tau=2*Math.PI;
  const ink='#251936',paper='#fff7e3',white='#fffef6',gold='#ffce39';
  const stripes=['#e94829','#008968'], lights=['#ffdbc3','#c1f1cd'];
  const clamp=t=>Math.min(1,Math.max(0,t)),mix=(a,b,u)=>a+(b-a)*u;
  function ease(x,a,b){const u=clamp((x-a)/(b-a));return u*u*(3-2*u)}
  function layer(x,y,angle,size,fn){g.save(); g.translate(x,y);g.rotate(angle);g.scale(size,size);fn();g.restore()}
  function fade(a,fn){if(a<=0)return;g.save();g.globalAlpha*=a;fn();g.restore()}
  function paint(c,w=0,edge=ink){if(c){g.fillStyle=c;g.fill()}if(w){g.lineWidth=w;g.strokeStyle=edge;g.stroke()}}
  function path(p,c,w=0,edge=ink,close=true){
    g.beginPath();g.moveTo(...p[0]);
    for(let i=1;i<p.length;i++){const a=p[i]; if(a.length===2)g.lineTo(...a);else if(a.length===4)g.quadraticCurveTo(...a);else g.bezierCurveTo(...a)}
    if(close)g.closePath();paint(c,w,edge);
  }
  function line(p,c,w){path(p,null,w,c,false)}
  function oval(x,y,rx,ry,fill,w=0,edge=ink,angle=0){g.beginPath();g.ellipse(x,y,rx,ry,angle,0,tau);paint(fill,w,edge)}
  function grad(y1,y2,cols){let z=g.createLinearGradient(0,y1,0,y2);cols.forEach((c,i)=>z.addColorStop(i/(cols.length-1),c));return z}
  function type(str,x,y,px,color=ink,align='left',max=2000,weight=900){
    g.save();g.textAlign=align;g.textBaseline='alphabetic';
    g.font=`${weight} ${px}px Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif`;
    let b=g.measureText(str);let mid=(b.actualBoundingBoxAscent-b.actualBoundingBoxDescent)/2;
    const baseline=y+(Number.isFinite(mid)?mid:px*.36);
    g.fillStyle=color;g.strokeStyle=color;g.lineWidth=px*.018;g.strokeText(str,x,baseline,max);g.fillText(str,x,baseline,max);g.restore();
  }
  function flash(x,y,r,fill=white,edge=ink){layer(x,y,.09,r/40,()=>path([[0,-53],[6,-7,40,0],[6,6,0,53],[-5,7,-40,0],[-6,-7,0,-53]],fill,4,edge))}
  function leaf(x,y,angle,s){layer(x,y,angle,s,()=>{
    path([[0,0],[-50,-95,12,-169,79,-200],[111,-111,69,-26,0,0]],'#008b63',7);
    path([[0,0],[7,-83,37,-138,79,-200],[100,-102,66,-29,0,0]],'#005e47');
    line([[0,0],[17,-87,62,-165]],'#cdeb8d',5);
    for(let n=0;n<3;n++)line([[5+n*14,-69-35*n],[19+14*n,-68-35*n],[42+12*n,-73-35*n]],'#b4e77c',3);
  })}
  function slice(x,y,r,rotation,lime){layer(x,y,rotation,r/100,()=>{
    oval(0,0,100,100,lime?'#acd447':'#ff9716',5);oval(0,0,90,90,'#fff1b2');
    for(let i=0;i<9;i++)layer(0,0,tau*i/9,1,()=>{
      path([[10,0],[72,-25],[85,-27,82,0],[83,26,71,24]],lime?(i%2?'#cede54':'#b8d53a'):(i%2?'#ffb91c':'#ffcf27'));
      line([[36,0],[70,-10]],'#fff8bd',2.8);oval(69,5,5,2,'#fff7bd');
    });oval(0,0,12,12,white);
  })}
  function ice(x,y,angle,sz){layer(x,y,angle,sz,()=>{
    path([[-46,-33],[-40,-51,-22,-50],[34,-44],[48,-41,47,-23],[39,37],[34,49,19,48],[-36,38],[-54,37,-52,21]],'#fff9db93',4,'#fffce2');
    path([[-44,-30],[-33,-44],[33,-38],[20,-24]],'#fffef7da');
    path([[21,-18],[42,-29],[34,29],[19,37]],'#fdfcee99');
    oval(-21,-12,6,4,white);
  })}
  // A paper straw in local coordinates. The open rim, not the highlight or shadow, is the measuring point.
  function straw(x,y,len,d,color,pale,outline){
    if(len<d*.27)return;
    layer(x,y,0,d/100,()=>{
      const L=len*100/d,r=Math.min(13,L*.2);
      const tube=[[r,-50],[L-r,-50],[L+r*.3,-48,L+r*.3,48,L-r,50],[r,50],[-r*.33,48,-r*.33,-48,r,-50]];
      path(tube,color);g.save();g.clip();
      for(let x=-130;x<L+90;x+=121)path([[x,-52],[x+51,-52],[x+2,52],[x-49,52]],pale);
      path([[0,25],[L,25],[L,51],[0,51]],'#2814422c');
      line([[0,-31],[L,-31]],'#fffbea70',10);g.restore();
      path(tube,null,outline);oval(L-r,0,r,49,pale,outline);oval(L-r,1,r*.61,37,ink);
    });
  }
  function cup(x,y,k,rot,lime,price,squash,t,hop){
    oval(x+21,988,253*k,41*k,'#dd8626a0');oval(x+10,982,188*k,20*k,'#9c401b80');
    layer(x,y-hop*13,rot,k,()=>{
      // Lemon wheel, mint and the long drinking straw sit behind the rim.
      layer(42,-173,-1.27-.03*hop,1,()=>straw(0,0,368,59,ink,white,9));
      leaf(-45,-244,-.35+.043*Math.sin(t*2.1),1.05);leaf(-26,-250,.35,.71);
      slice(-121,-301,149,-.45+.08*hop,lime);
      const shell=[[-257,-251],[255,-251],[197,303],[192,355,0,358],[-192,355,-197,303]];
      path(shell,white,13);
      const fluid=[[-237,-213],[237,-213],[182,293],[166,329,0,329],[-166,329,-182,293]];
      path(fluid,grad(-210,322,lime?['#cef272','#5dca85','#119874','#007960']:['#ffcf38','#ff9422','#ff6934','#e04526']));
      g.save();g.clip();
      path([[-245,236],[-129,307,5,234],[116,181,240,202],[240,390],[-245,390]],lime?'#00765a':'#d93824');
      for(let i=0;i<8;i++)oval(-197+54*i,289+(i%3)*11,23,22,lime?'#004b3f':'#8a281c');
      for(let i=0;i<49;i++){
        const ax=(i*183.67)%420-210,ay=312-((i*83+t*(12+i%6*3))%518),rad=2+((i*13)%9);
        oval(ax,ay,rad,rad,'#fffcc384',2,'#fffccd');
      }
      g.restore();
      oval(0,-212,237,38,lime?'#ace866':'#ffae23');
      g.save();path(shell,null);g.clip();
      for(let i=0;i<5;i++)ice(-197+i*100,-194+(i%2)*30+5*Math.sin(t*2.8+i)-hop*10, .34+i*.64,1.08+(i%3)*.15);
      path([[-233,-239],[-202,-230],[-160,291],[-177,280]],'#ffffff7e');
      path([[222,-233],[209,-222],[164,267],[177,254]],'#fffea873');g.restore();
      path(shell,null,12);
      path([[-272,-268],[0,-318,272,-268],[272,-239],[267,-210,0,-207],[-267,-210,-272,-239]],'#fff7d7',10);
      oval(0,-270,272,31,white,9);oval(0,-271,238,16,lime?'#71d39c':'#ffbd48');
      line([[-212,-241],[-68,-224,130,-235]],'#efb883',6);
      // Curved paper sleeve: the input stays on the actual drink, never on one of the two offers.
      const band=[[-246,-106],[-77,-134,135,-130,246,-106],[217,203],[128,242,-135,249,-217,203]];
      path(band,paper,10);
      type(lime?'第一杯':'第二杯原价',0,-43,65,ink,'center',380);
      if(squash>0)layer(0,105,0,1,()=>{
        g.scale(1,Math.max(.001,squash));
        if(price===null)type(low.price+'–'+high.price+'元',0,0,109,ink,'center',373);
        else {type(String(price),-40,1,192,ink,'center',246);type('元',123,30,80,ink,'center')}
      });
      for(const [a,b,r] of [[-192,-163,10],[198,-147,15],[148,252,10],[-119,266,7]])oval(a,b,r,r*1.25,'#fffce494',3,white);
    });
  }
  function backdrop(t,open){
    g.fillStyle=paper;g.fillRect(0,0,1920,1080);
    const edge=653+239*open;
    oval(-68,580,edge+68,815,'#ffcf35');
    // Coarse ink dots only in the shadow, held still relative to the paper.
    g.save();g.clip();
    for(let i=0;i<15;i++)for(let j=0;j<29;j++){
      const dx=j*32+16*(i%2),dy=1088-i*29;
      const r=8.8-i*.68-Math.sin(j*.21)*1.8;if(r>.35)oval(dx,dy,r,r,'#f39620');
    }g.restore();
    flash(75,364,35+3*Math.sin(3*t));flash(edge-49,192,40+5*Math.sin(3*t+2));
    flash(edge-65,841,25+4*Math.sin(2*t),white);flash(114,888,19);
  }
  function arrow(x,y,c){line([[x,y],[x+91,y]],c,11);line([[x+58,y-28],[x+91,y],[x+58,y+28]],c,11)}
  function state(f){
    const t1=ease(f,186,214), t2=ease(f,295,323);
    const index=f<185?0:f<294?1:2;
    const row=samples[index];
    const lengths=low.savings.map((n,i)=>mix(mix(n,even.savings[i],t1),high.savings[i],t2));
    const money=ease(f,107,115)*(1-ease(f,174,181)+ease(f,214,221)-ease(f,283,290)+ease(f,323,330));
    const result=ease(f,115,127)-ease(f,172,180)+ease(f,221,232)-ease(f,281,289)+ease(f,330,341);
    // Keep the price on the sleeve and both savings on the same clock.
    const showPrice=f<88||f>=422?1:money;
    return {row,lengths,money,result,showPrice};
  }
  function draw(take,f){
    g.save();g.lineJoin='round';g.lineCap='round';
    const t=f/60,open=1-ease(f,74,102),end=ease(f,409,433),inRace=ease(f,89,107),out=1-ease(f,404,419);
    const {row,lengths,money,result,showPrice}=state(f);
    backdrop(t,open);
    if(open>0)cup(mix(-335,247,open),658,.791,-.114,true,first,1,t,0);
    const flip=Math.min(...[88,185,294,422].map(b=>Math.abs(f-b)));
    const turn=ease(flip,0,8),bounce=1-ease(flip,0,15);
    cup(mix(348,639,open),mix(606,634,open),mix(.997,.867,open),mix(-.052,.111,open)+.019*bounce+.008*Math.sin(2.4*t),false,
        f<88||f>=422?null:row.price,turn*showPrice,t,bounce);
    fade(1-ease(f,73,87),()=>{
      type('哪种更省？',955,205+8*Math.sin(t*2),181,ink,'left',905);
      line([[922,106],[884,71]],stripes[0],16);line([[962,73],[949,33]],stripes[0],16);line([[893,151],[843,136]],stripes[0],16);
    });
    fade(ease(f,90,106),()=>{
      type(`第一杯 ${first} 元`,726,116,81,ink,'left',465);
      oval(1261,118,9,9,ink);type('优惠二选一',1336,116,78,ink,'left',502);
      line([[726,204],[1833,204]],ink,5);
    });
    const ox=mix(731,966,open),top=mix(435,552,open),bottom=mix(601,687,open);
    const scale=take===0?69:48;
    const ends=lengths.map(n=>n*scale*inRace);
    fade(out,()=>{
      for(let i=0;i<2;i++){
        const y=i===0?top:bottom,ly=i===0?mix(300,422,open):mix(741,832,open);
        const L=800*(1-ease(f,75,89))+ends[i];
        type(offers[i],ox,ly,mix(102,145,open),ink,'left',mix(590,840,open));
        if(L>30)straw(ox,y,L,104,stripes[i],lights[i],6.8);
        if(f>=106)fade(money,()=>{
          const win=(i===0?row.winner>=0:row.winner<=0);
          const v=row.savings[i],xc=take===0?1818:ox+L+42,yc=take===0?ly:y;
          type('省'+v+'元',xc,yc,102,win?ink:'#634f53',take===0?'right':'left',352);
        });
      }
      if(row.winner===0)fade(money,()=>{
        const x=ox+ends[0]-14;
        line([[x,top+55],[x,bottom-55]],ink,7);
      });
      if(!data.blind)fade(result,()=>{
        const msg=row.winner===0?'两种一样省':(row.winner===1?'半价':'八折')+'多省 '+row.gap+' 元';
        const w=row.winner===0?635:786;
        layer(1268,940+20*(1-result),-.023,1,()=>{
          g.save();g.beginPath();g.rect(-w/2-30,-92,(w+60)*clamp(result*1.9),190);g.clip();
          path([[-w/2-24,-39],[0,-63,w/2+14,-51],[w/2-3,-11],[w/2+23,-6],[w/2,64],[18,45,-w/2-12,67],[-w/2+2,26],[-w/2-34,20]],gold);
          g.restore();type(msg,0,0,103,ink,'center',w-10);
        });
      });
    });
    if(end>0){
      const rows=[low,even,high];
      for(let i=0;i<3;i++){
        const q=rows[i],win=q.winner;
        const phrase=win===0?'都省 '+q.savings[0]+' 元':offers[win===1?0:1];
        const a=ease(f,417+i*5,431+i*5), y=359+i*255;
        fade(a,()=>{
          layer(0,(1-a)*46,0,1,()=>{
            type(['低于','正好','高于'][i]+' '+even.price+' 元',723,y,88,ink,'left',439);
            arrow(1194,y,ink);
            type(phrase,1330,y,98,ink,'left',512);
            if(i!==1)line([[1334,y+77],[1508,y+65,1824,y+71]],stripes[win===1?0:1],12);
          });
        });
      }
    }
    g.restore();
  }
  return {draw,state};
}

export const drinks={
  title:'两杯饮品，哪种更省？',frames:600,takes:['金额靠右','金额跟随吸管'],
  marks:[153,201,251,369],pick:1,create,data,note
};

// Older Node versions need both sides resolved when the host installs a directory link.
if(import.meta.main ?? (process.argv[1] && existsSync(process.argv[1]) &&
    realpathSync(process.argv[1])===realpathSync(fileURLToPath(import.meta.url)))){
  const [file,option,...extra]=process.argv.slice(2);
  if(!file || extra.length || (option!==undefined && option!=='--solo')){
    console.error('node study/drinks.mjs <proof.png|cuts.html|clip.mp4> [--solo]');process.exitCode=1;
  }else{
    // Review with the verdict hidden. The two cuts share the price, scale per cut and clock.
    const blind=/\.png$/i.test(file);
    await writeStudy({...drinks,data:{...data,blind}},file,{compare:option!=='--solo'});
  }
}
