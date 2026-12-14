'use strict';

function decisionFilms(music){
  const {min,max,abs,round,floor,cos,sin,PI}=Math;
  const w=1600,h=900,fps=60,seconds=20;
  const titles={dining:'餐桌之外',mix:'消失的转化率',stay:'两晚的账单'};
  const files={dining:['breakfast.jpg','chair.jpg','table.png','aisle.jpg','moved.jpg'],mix:['keys.png','switchboard.jpg'],stay:['bell.jpg','concierge.jpg']};
  // [label, min, max, step, initial, unit]
  const fields={
    dining:{room:['餐厅净宽',300,360,1,325,'cm'],cabinet:['柜体总深',20,45,1,35,'cm']},
    mix:{share:['本期老客占比',10,90,10,20,'%']},
    stay:{start:['第一晚',30,32,1,31,''],price:['每晚实付',400,800,25,600,'元']}
  };
  function story(name,values){
    if(!Object.hasOwn(fields,name)||typeof name!=='string')throw Error('Unknown short film');
    const spec=fields[name];
    if(values===undefined)values=Object.fromEntries(Object.entries(spec).map(([k,s])=>[k,s[4]]));
    if(!values||typeof values!=='object'||Object.keys(values).length!==Object.keys(spec).length)throw Error('Unexpected input fields');
    const result={};
    for(const [k,[,lo,hi,step]] of Object.entries(spec)){
      const n=values[k];
      if(!Number.isInteger(n)||n<lo||n>hi||(n-lo)%step)throw Error(`Invalid value: ${k}`);
      result[k]=n;
    }
    return {version:1,film:name,values:result};
  }
  function parse(data){
    if(data?.version!==1||!data.values||Object.keys(data).length!==3)throw Error('Expected a film, version and values');
    return story(data.film,data.values);
  }
  const date=n=>n<32?`5 月 ${n} 日`:`6 月 ${n-31} 日`;
  function layout({room,cabinet}){
    // Measure from the table, not the chair. Round the two reference distances up to whole cm.
    const table=90,initial=110,walk=112,seat=82;
    const wall=room-initial-table,near=wall-cabinet;
    const shift=min(initial-seat,max(0,walk-near)),far=initial-shift,clear=near+shift;
    const need=max(0,walk-clear),minimum=walk+table+cabinet+seat;
    return {room,cabinet,initial,table,wall,near,shift,far,clear,need,minimum,walk,seat};
  }
  function customers(share,base=false){
    const returning=share*10,fresh=1000-returning;
    const oldRate=base?20:25,newRate=base?5:10;
    const a=returning*oldRate/100,b=fresh*newRate/100,total=a+b;
    return {share,returning,fresh,oldRate,newRate,a,b,total,percent:total/10};
  }
  function composition(t,share){
    const progress=min(1,max(0,(t-11.25)/1.8)),n=abs(8-share/10);
    return {progress,n,rows:8+Math.sign(share-80)*round(n*progress)};
  }
  function stay({start,price}){
    const nights=[start,start+1].map(day=>{
      const cap=day<32?500:650;
      return {day,cap,paid:min(price,cap)};
    });
    const correct=nights[0].paid+nights[1].paid,guess=min(650,price)*2;
    return {nights,price,correct,guess,excess:guess-correct};
  }
  const ui='"Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const song='"Songti SC", STSong, SimSun, "Noto Serif CJK SC", serif';
  const book='"Bodoni MT", "Times New Roman", serif';
  const condensed='"Helvetica Neue Extra Black Cond", Impact, "Arial Narrow", sans-serif';
  const sans='"Helvetica Neue", Arial, sans-serif';
  const mono='Consolas, "Courier New", monospace';
  const ivory='#fff8e8',ink='#172e2b',red='#ae351c',night='#101016',white='#f6f6f3';
  const clip=v=>min(1,max(0,v)),lerp=(a,b,p)=>a+(b-a)*p;
  const scale=(t,a,b)=>clip((t-a)/(b-a));
  const move=(t,a,b)=>{const u=scale(t,a,b);return u*u*u*(10-15*u+6*u*u)};
  const settle=(t,a,b)=>1-(1-scale(t,a,b))**4;
  const rand=i=>{const n=sin(i*7.472+3.188)*42871.14;return n-floor(n)};
  const sign=x=>x>=0?`+${x}`:`−${-x}`;
  function create(canvas,images,project){
    const {film:name,values}=parse(project);
    const ctx=canvas.getContext('2d');
    for(const file of files[name]){
      const im=images[file];
      if(!im?.width||!im.height)throw Error(`Missing image: ${file}`);
    }
    function group(fn){ctx.save();fn();ctx.restore()}
    function alpha(a,fn){if(a>0)group(()=>{ctx.globalAlpha*=clip(a);fn()})}
    function place(x,y,angle,k,fn){group(()=>{ctx.translate(x,y);ctx.rotate(angle);ctx.scale(k,k);fn()})}
    function rect(x,y,a,b,color){ctx.fillStyle=color;ctx.fillRect(x,y,a,b)}
    function crop(x,y,a,b,fn){if(a>0&&b>0)group(()=>{ctx.beginPath();ctx.rect(x,y,a,b);ctx.clip();fn()})}
    function line(x,y,X,Y,c,s=2,dash=[]){ctx.strokeStyle=c;ctx.lineWidth=s;ctx.setLineDash(dash);ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(X,Y);ctx.stroke();ctx.setLineDash([])}
    function disc(x,y,r,c){ctx.fillStyle=c;ctx.beginPath();ctx.arc(x,y,r,0,PI*2);ctx.fill()}
    function type(str,x,y,size,c=ink,f=ui,limit=1450,align='left',weight='normal'){
      ctx.font=`${weight} ${size}px ${f}`;ctx.fillStyle=c;ctx.textAlign=align;ctx.textBaseline='alphabetic';ctx.fillText(String(str),x,y,limit);
    }
    function rise(str,x,base,size,c,font,maxWidth,p,weight='normal'){
      crop(x-9,base-size-14,maxWidth+29,size*1.25+14,()=>type(str,x,base+(1-p)*size*1.35,size,c,font,maxWidth,'left',weight));
    }
    function ramp(x,y,X,Y,stops){const g=ctx.createLinearGradient(x,y,X,Y);for(const [a,c] of stops)g.addColorStop(a,c);return g}
    function shade(a,b){rect(0,0,w,h,ramp(0,0,w,0,[[0,a],[.61,b],[1,'#00000000']]))}
    function plate(file,k=1,fx=.5,fy=.5,spin=0){
      place(fx*w,fy*h,spin,k,()=>ctx.drawImage(images[file+'.jpg'],-w*fx,-h*fy,w,h));
    }
    function caption(str,x,y,col=ink,len=690){type(str,x,y,38,col,ui,len)}
    function dim(x1,x2,y,label,c){
      line(x1,y,x2,y,c,2);for(const x of [x1,x2])line(x,y-10,x,y+10,c,2.4);
      type(label,(x1+x2)/2,y-18,36,c,mono,x2-x1-4,'center','bold');
    }
    function ruler(y,c){for(let i=0;i<122;i++){const x=i*13.5;line(x,y,x,y+(i%10?i%5?9:17:30),c,i%10?1.4:2.6)}}
    function dining(t){
      const d=layout(values),original=d.room===325&&d.cabinet===35;
      if(t<4.7){
        if(t<1.33){
          plate('chair',1.03+.38*move(t,0,1.45),.64,.46);
          rect(0,0,w,h,ramp(0,510,0,900,[[0,'#15241f00'],[1,'#0d1d17c4']]));
          rise('坐下之后',76,791,91,ivory,song,510,settle(t,-.12,.66));
        }else{
          const u=scale(t,1.32,4.68);
          plate('breakfast',1.37-.27*settle(u,0,.61)-.076*u,.74,.59);
          shade('#071e18e3','#001b1420');
          rise('桌子放得下，',85,362,83,ivory,song,623,settle(t,1.45,2.12));
          rise('人呢？',71,565,184,ivory,song,615,settle(t,1.83,2.53));
          alpha(move(t,2.1,2.72),()=>caption('餐桌旁，留一条过道。',88,690,ivory));
        }
      }
      if(t>=3.68&&t<16.1){
        const into=move(t,3.68,4.67),exit=move(t,15.21,16.06);
        const cut=1-into;
        place(0,cut*980,0,1,()=>{
          rect(0,0,w,h,'#f5efde');ruler(0,'#46605a99');
          const board=move(t,6.92,8.1),travel=move(t,11.9,13.56);
          const x=75,span=862,m=span/d.room,right=x+span;
          const left=d.initial-travel*d.shift,border=right-m*d.cabinet*board;
          const a=x+m*left,b=a+m*d.table,tc=(a+b)/2,cy=451;
          const old=1-move(t,6.56,7.18),last=move(t,11.51,12.09);
          group(()=>{
            ctx.translate(tc,cy);ctx.scale(1+.66*cut,1+.66*cut);ctx.rotate(.24*cut);ctx.translate(-tc,-cy);
            crop(x,148,span,588,()=>{
              const tile=m*40.5;
              for(let i=0;i<10;i++)for(let j=0;j<8;j++)rect(x+i*tile,148+j*tile,tile+1,tile+1,(i+j)%2?'#e7ddc6':'#d3d8c5');
              rect(x,148,span,588,ramp(x,575,right,261,[[0,'#f7df9624'],[.49,'#fffcca40'],[.5,'#00402c13'],[1,'#1b423c21']]));
              if(board>0){
                rect(border-22,148,27,588,ramp(border-22,0,border,0,[[0,'#4c331800'],[1,'#35260d4a']]));
                rect(border,148,right-border,588,'#a06a3a');
                for(let i=0;i<51;i++)line(border+3,150+i*12,right,152+i*12,'#fbc68047',1+rand(i)*2);
                for(let j=1;j<4;j++)line(border,148+j*147,right,148+j*147,'#60361c',3);
                for(let j=0;j<4;j++)line(border+5,200+j*147,border+5,239+j*147,'#ffe9ba',4);
              }
              const gap=border-b,guide=b+(gap+m*49)*.5;
              const free=round((border-b)/m)>=d.walk;
              const guideColor=free?'#245641':'#ad391e';
              alpha(move(t,7.84,8.56),()=>{
                rect(b,148,gap,588,free?'#3887602b':'#e2632133');
                for(let i=-1;i<12;i++){
                  const y=148+((i+1)*58+(t*53)%58)-71;
                  line(guide-9,y+9,guide,y,guideColor,3);line(guide+9,y+9,guide,y,guideColor,3);
                }
              });
              if(travel>0&&d.shift){
                line(b+travel*d.shift*m,151,b+travel*d.shift*m,733,'#683d33ac',2,[8,10]);
              }
              const tw=212*m,th=tw/1.07;
              group(()=>{
                ctx.shadowColor='#2417035f';ctx.shadowBlur=19;ctx.shadowOffsetX=-7;ctx.shadowOffsetY=13;
                ctx.drawImage(images['table.png'],tc-tw/2,cy-th/2,tw,th);
              });
            });
            rect(x-14,148,14,588,ink);rect(right,148,14,588,ink);
            alpha(move(t,4.4,4.9),()=>{
              dim(x,right,122,`${d.room} cm`,ink);
              dim(x,a,811,`${round(left)}`,ink);dim(a,b,811,90,ink);
              dim(b,border,811,`${round((border-b)/m)}`,board>0&&round((border-b)/m)<112?red:ink);
              if(board>.91)dim(border,right,811,String(d.cabinet),ink);
              type('无需通行',x+5,860,29,ink,ui);type('桌宽',tc,860,29,ink,ui,130,'center');
              type('过道侧',b+3,860,29,ink,ui,148);if(board>.91)type('柜',(border+right)/2,860,26,ink,ui,52,'center');
            });
          });
          const label=t<6.89?'量到墙面':t<11.81?'量到柜门':d.shift?'餐桌向左移':'无需移动';
          const number=t<6.89?d.wall:t<11.81?round(d.wall-d.cabinet*board):d.shift?round(d.shift*travel):0;
          const color=t>7.2&&t<11.65&&d.near<112?red:ink;
          const show=settle(t,4.48,5.04)*(1-Math.sin(PI*move(t,11.41,12.03)));
          alpha(show,()=>{
            type(label,1016,227,50,ink,song,476);
            type(number,1002,433,206,color,book,363);
            const offset=min(363,ctx.measureText(String(number)).width);
            type('cm',1026+offset,429,69,color,book,132);
            line(1017,475,1518,475,'#27312766',1.6);
          });
          alpha(old*move(t,4.84,5.29),()=>{
            caption(`${d.room} − 110 − 90 = ${d.wall}`,1015,554,ink,509);
            caption('还没算餐边柜。',1015,627,ink,512);
          });
          alpha((1-old)*(1-last),()=>{
            caption(`扣掉柜深 ${d.cabinet} cm`,1015,550,ink,494);
            const delta=d.walk-round((border-b)/m);
            alpha(move(t,7.85,8.24),()=>caption(delta>0?`比 112 cm 少了 ${delta} cm`:'已达到 112 cm 参考值',1015,620,color,506));
            alpha(move(t,8.68,9.42),()=>{
              type('有人从椅背后走过，',1016,721,33,ink,ui,512);type('从桌边算，已包含座椅。',1016,772,33,ink,ui,512);
            });
          });
          alpha(last,()=>{
            caption(`另一侧留 ${round(left)} cm`,1016,550,ink,493);
            caption(`过道侧留 ${round((border-b)/m)} cm`,1016,615,ink,493);
            alpha(move(t,13.23,13.66),()=>type(d.need?`净宽还差 ${d.need} cm`:'两侧都够了。',1016,737,51,d.need?red:ink,song,498));
          });
          type('试摆参考：不通行侧 82 cm，通行侧 112 cm',1016,856,25,ink,ui,521);
          if(exit>0)rect(0,0,w,h,`rgba(44,31,14,${.17*exit})`);
        });
      }
      if(t>=15.21){
        const u=move(t,15.21,16.06),after=move(t,16.65,17.49);
        crop(0,0,w*u,h,()=>{
          if(original){
            const z=1.11-.10*scale(t,15.21,20);
            plate('aisle',z,.54,.56);
            crop(0,0,w*after,h,()=>plate('moved',z,.54,.56));
            if(after>0&&after<1)rect(w*after,0,5,h,ivory);
          }else plate('breakfast',1.19-.16*scale(t,15,20),.8,.47);
          shade('#061c17ee','#061c1716');
          if(original)alpha(1-move(t,17.55,17.93),()=>{
            type('过道侧',84,300,45,ivory,ui);
            type(round(lerp(d.near,d.clear,after))+' cm',72,522,166,ivory,book,638);
          });
          const show=original?17.76:15.82;
          alpha(settle(t,show,show+.44),()=>{
            type(d.need?'净宽还差':original?'别量到墙。':'按这套摆法',78,346,80,ivory,song,689);
            type(d.need?d.need+' cm':original?'量到柜门。':`至少 ${d.minimum} cm`,73,496,123,ivory,song,723);
            caption(d.need?'换浅柜或窄桌，再试摆。':'先贴出桌边，拉开椅子走一遍。',82,654,ivory,724);
            type('规划参考，非无障碍或法定净宽。',83,827,29,ivory,ui);
          });
        });
      }
    }
    function key(i,x,y,size,spin=0,squash=1){
      const im=images['keys.png'],a=im.width*.5;
      place(x,y,spin,1,()=>{ctx.scale(1,squash);ctx.drawImage(im,i*a,0,a,im.height,-size/2,-size/2,size,size)});
    }
    const tones=['#4288ef','#dc7125'];
    function tinyKey(i,x,y,size=22){
      if(!i){disc(x,y,size/2,tones[i]);disc(x,y,size*.11,night)}
      else{rect(x-size/2,y-size/2,size,size,tones[i]);for(let k=-1;k<2;k++)line(x+k*size*.23,y-size*.3,x+k*size*.23,y+size*.3,night,2)}
    }
    function mix(t){
      const baseline=customers(80,true),same=customers(80),real=customers(values.share);
      const count=baseline.total-real.total;
      rect(0,0,w,h,night);
      if(t<3.62){
        plate('switchboard',1.04+.4*(1-settle(t,0,3.9)),.68,.65,.032*(1-scale(t,0,3.7)));
        shade('#050615eb','#06060d61');
        const intro=settle(t,.03,.61),change=move(t,.9,1.6);
        alpha(intro,()=>{
          type('每期 1,000 人访问',76,203,43,white,ui);
          crop(40,224,820,354,()=>{
            type(`${baseline.percent}%`,53,563-change*383,390,white,condensed,778);
            type(`${real.percent}%`,53,563+(1-change)*383,390,white,condensed,778);
          });
          type(t<1.26?'上期转化率':'本期转化率',82,642,48,white,ui);
        });
        alpha(move(t,1.47,1.92),()=>caption(count?`下单的人${count>0?'少':'多'}了 ${abs(count)} 个，为什么？`:'转化率没变，真没变化吗？',82,741,white));
        rect(0,h*(1-move(t,2.70,3.25)),w,h,night);
      }
      if(t>2.95&&t<7.18){
        const u=move(t,6.07,6.47);
        alpha(settle(t,3.21,3.75)*(1-u),()=>{
          type('拆开看，两组都涨了。',80,152,68,white,ui,1280,'left','bold');
          line(82,216,1518,216,'#ffffff45');
          for(let i=0;i<2;i++){
            const p=settle(t,3.21+i*.28,4.06+i*.28),x=78+i*772;
            key(i,x+167,488+(1-p)*672,325*p,-(1-p)*2.34+.07*sin(t*1.92+i));
            alpha(p,()=>{
              const q=move(t,4.15+i*.3,5.14+i*.3);
              type(i?'新客':'老客',x+363,361,50,white,ui);
              type(i?'5%':'20%',x+365,452,64,'#c2c5d2',sans);
              type('上期',x+525,445,27,'#c2c5d2',ui);
              alpha(q,()=>type('本期',x+369,699,29,white,ui));
              rise(`${i?10:25}%`,x+355,640,172,white,condensed,319,settle(t,4.21+i*.3,5.12+i*.3));
            });
          }
          alpha(move(t,5.34,5.75),()=>type('各提高 5 个百分点',800,787,42,white,ui,1220,'center'));
        });
      }
      if(t>=6.21&&t<16.25){
        const arrive=move(t,6.45,7.48),exit=move(t,15.07,15.8);
        const {progress,n,rows}=composition(t,values.share),groupStats=customers(rows*10);
        const v=move(t,10.77,11.31);
        alpha(1-exit,()=>{
          for(let r=0;r<10;r++)for(let j=0;j<10;j++){
            const k=settle(t,6.36+r*.051+j*.024,7.12+r*.051+j*.024);
            if(!k)continue;
            const face=r>=rows?1:0;
            const order=values.share<80?7-r:r-8;
            const flip=order>=0&&order<n?max(.06,abs(1-2*move(n*progress,order+.16,order+.84))):1;
            const dx=109+j*70,dy=126+r*70;
            const leave=move(t,14.86+(j+r)*.017,15.53+(j+r)*.017);
            key(face,dx+(1-k)*(j-2)*219,dy+(1-k)*546-leave*768,68*(1+(1-k)*1.3),(1-k)*2.24+leave*2.2,flip);
          }
          alpha(arrive,()=>{
            type('一枚代表 10 位访客',80,835,29,'#c6c7d4',ui);
            type(v<.5?'沿用上期客群占比':'换回本期客群占比',875,196,53,white,ui,637);
            type(`${groupStats.percent}%`,851,460,263,white,condensed,658);
            type(`${groupStats.total} 人下单`,880,533,44,white,ui,574);
            for(const [i,label,num,rate,units] of [[0,'老客',groupStats.returning,25,groupStats.a],[1,'新客',groupStats.fresh,10,groupStats.b]]){
              const y=646+i*86;
              line(875,y-54,1514,y-54,'#ffffff38',1.5);
              tinyKey(i,891,y-13,29);type(label,927,y,36,white,ui);
              type(`${num} × ${rate}% = ${units}`,1058,y,42,white,mono,455);
            }
            type(v<.5?'老客仍占 80% · 只换转化率':'老客占比  80% → '+groupStats.share+'%',878,835,34,'#d3d4de',ui,634);
          });
        });
      }
      if(t>15.6){
        const a=settle(t,15.6,16.16);
        alpha(a,()=>{
          alpha(.26,()=>plate('switchboard',1.9-.064*(t-15.6),.13,.18));
          rect(0,0,w,h,ramp(0,126,0,758,[[0,'#1010163b'],[.51,'#101016eb'],[1,'#101016bb']]));
          type('下单人数，分两步算。',76,190,68,white,ui,1350,'left','bold');
          const columns=[[baseline.total,'上期下单'],[sign(same.total-baseline.total),'只换转化率'],[sign(real.total-same.total),'再换客群占比'],[real.total,'本期下单']];
          columns.forEach(([num,label],i)=>{
            const x=[70,424,779,1220][i],u=settle(t,15.69+i*.36,16.31+i*.36);
            crop(x-5,289,328,236,()=>type(num,x,508+(1-u)*254,185,white,condensed,290));
            alpha(u,()=>type(label,x+7,611,41,white,ui,306));
          });
          alpha(move(t,16.61,17.12),()=>type('=',1107,477,105,white,sans));
          line(81,675,1519,675,'#ffffff70');
          alpha(move(t,17.22,17.85),()=>type('先按相同占比复算，别只凭总数改页面。',80,792,52,white,ui,1377));
        });
      }
      type('模拟数据',1511,72,28,white,ui,200,'right');
    }
    const ox='#8f2019',print='#2c201b',paper='#fff4d9';
    function slip(x,y,angle,k,width,height,paint){
      place(x,y,angle,k,()=>{
        const l=-width/2,r=width/2,top=-height/2,base=height/2;
        group(()=>{
          ctx.beginPath();ctx.moveTo(l,top);
          const teeth=round(width/15),step=width/teeth;
          for(let i=0;i<teeth;i++){ctx.lineTo(l+(i+.5)*step,top+8);ctx.lineTo(l+(i+1)*step,top)}
          ctx.lineTo(r,base);
          for(let i=0;i<teeth;i++){ctx.lineTo(r-(i+.5)*step,base-8);ctx.lineTo(r-(i+1)*step,base)}
          ctx.closePath();ctx.shadowColor='#270d08a6';ctx.shadowBlur=35;ctx.shadowOffsetX=8;ctx.shadowOffsetY=26;
          ctx.fillStyle=ramp(l,top,r,base,[[0,'#eeddb7'],[.31,paper],[.475,'#f4e9ca'],[.48,'#fff9e4'],[.83,'#fff3d7'],[1,'#ecddbc']]);ctx.fill();
        });
        for(let i=1;i<height/4;i++)rect(l,top+4*i,width,.63,i%3?'#6a441409':'#ffffff2a');
        for(let i=0;i<height/21;i++)for(const s of [-1,1])disc(s*(width/2-19),top+15+i*21,3.5,'#72553f34');
        paint();
      });
    }
    function scrawl(x,y,rx,ry,p,color=ox){
      if(!p)return;
      ctx.beginPath();ctx.strokeStyle=color;ctx.lineWidth=6;ctx.lineCap='round';
      for(let j=0;j<=round(p*128);j++){
        const a=j*.055-.72;
        const X=x+rx*cos(a)+1.2*sin(7*a),Y=y+ry*sin(a)-rx*.094*cos(a)+2*cos(4*a)+j*.045;
        if(!j)ctx.moveTo(X,Y);else ctx.lineTo(X,Y);
      }
      ctx.stroke();ctx.lineCap='butt';
    }
    function hotel(t){
      const v=stay(values),a=v.nights[0],b=v.nights[1];
      if(t<1.19){
        plate('bell',1.28-.26*scale(t,0,1.2),.5,.23);
        const bell=move(t,.32,.9);
        if(bell>0)alpha(1-bell,()=>{ctx.strokeStyle=ivory;ctx.lineWidth=3;ctx.beginPath();ctx.arc(833,96,474*bell,0,2*PI);ctx.stroke()});
      }else{
        const drift=scale(t,1.18,20);
        plate('concierge',1.05+.063*drift,.73,.6);
        shade('#460604bc','#6a120b20');
      }
      if(t>=1.18&&t<4.3){
        const p=1-move(t,3.36,4.03);
        alpha(p,()=>{
          rise('AI 引了原文，',81,352,84,ivory,song,733,settle(t,1.23,1.93));
          rise('就算对了？',70,525,133,ivory,song,719,settle(t,1.52,2.13));
          alpha(move(t,1.97,2.37),()=>caption('一趟出差，连住两晚。',87,664,ivory));
        });
      }
      const bg=move(t,3.44,4.19)*(1-move(t,14.23,15.34));
      alpha(bg,()=>{
        rect(0,0,w,h,ramp(0,0,w,780,[[0,'#5c120d'],[.46,'#a32213'],[1,'#6a100e']]));
        for(let i=0;i<10;i++){
          const x=210*i-620+7*t;line(x,0,x+508,900,'#300f0c17',85);
        }
      });
      if(t>3.42&&t<8.46){
        const p=settle(t,3.42,4.18),off=move(t,7.22,8.33);
        slip(453+off*282,447+950*(1-p)-off*1280,.16*(1-p)-.047+.27*off,1,630,753,()=>{
          type('旅 店 结 算 单',0,-257,49,print,song,468,'center','bold');
          line(-241,-211,241,-211,print,2.2,[7,9]);
          for(const [i,n] of v.nights.entries()){
            const y=-115+i*94;
            type(date(n.day),-239,y,41,print,ui);type(`¥ ${v.price}`,235,y,53,print,mono,192,'right');
          }
          line(-239,39,239,39,print,2,[6,8]);
          type('实付合计',-235,125,41,print,ui);type(`¥${2*v.price}`,238,134,84,print,book,253,'right');
          for(let i=0;i<95;i++)rect(-234+i*5,211,1+rand(i)*3.7,63,print);
        });
        alpha(move(t,3.85,4.43)*(1-move(t,7.01,7.68)),()=>{
          type('AI 按 6 月 20 日报销日算',846,229,45,ivory,ui,680);
          type('“6 月起，每晚限 650 元。”',841,346,49,ivory,song,687);
          type('两晚可报',851,499,44,ivory,ui);
          rise(`¥${v.guess}`,828,692,192,ivory,book,639,settle(t,4.78,5.48));
          scrawl(1122,624,328,113,move(t,5.56,6.01),'#ffd690');
          alpha(move(t,5.98,6.45),()=>type('该看报销日，还是住宿日？',845,807,43,ivory,song,667));
        });
      }
      if(t>=7.17&&t<15.66){
        const arrive=settle(t,7.98,8.56),zoom=move(t,10.63,11.59),off=move(t,14.33,15.57);
        alpha(arrive*(1-off),()=>{
          type('条款写的是：按每晚住宿日期，分别限额。',800,145,56,ivory,song,1395,'center');
          rect(576,171,455*settle(t,8.38,9.09),6,'#ffc76d');
        });
        for(let i=0;i<2;i++){
          const n=v.nights[i],side=i*2-1;
          const k=settle(t,7.37+i*.31,8.15+i*.31);
          if(!k)continue;
          const tx=800+side*(346+34*zoom+off*1085);
          slip(tx,506+850*(1-k)+off*321,side*(.073-.061*zoom+off*.38),.87+.13*zoom,690,584,()=>{
            type(i?'第 二 晚':'第 一 晚',0,-206,33,print,ui,476,'center');
            type(date(n.day),0,-93,72,print,song,512,'center','bold');
            const u=settle(t,8.66+i*.34,9.31+i*.34);
            rect(-240,-53,480*u,64,'#efb8408c');
            type(n.day<32?'5 月 · 上限 500 元':'6 月起 · 上限 650 元',0,-5,39,print,ui,497,'center');
            line(-264,57,264,57,print,1.8,[7,7]);
            alpha(1-move(t,10.63,11.08),()=>type(`该晚实付  ¥${v.price}`,0,177,48,print,song,540,'center'));
            alpha(move(t,11.08,11.53),()=>{
              type(`实付 ${v.price}，限额 ${n.cap}`,0,125,32,print,ui,484,'center');
              type(`¥${n.paid}`,0,231,105,ox,book,508,'center','bold');
            });
          });
        }
        alpha(move(t,9.32,9.91)*(1-off),()=>type('每一晚，都取实付和上限里较小的数。',800,856,38,ivory,ui,1219,'center'));
      }
      if(t>=14.85){
        const show=settle(t,14.85,15.75);
        slip(442-890*(1-show),444,-.05+.22*(1-show),1,693,732,()=>{
          type('逐 夜 复 核',0,-249,46,print,song,530,'center');
          type(`${a.paid} + ${b.paid}`,0,-142,59,print,mono,540,'center');
          line(-263,-82,263,-82,print,2,[7,8]);
          type(`¥${v.correct}`,0,85,151,print,book,521,'center','bold');
          scrawl(0,35,276,101,move(t,16.09,16.7));
          type(v.excess?`原回答多算 ${v.excess} 元`:'金额相同，选日期的依据仍错',0,236,41,ox,ui,557,'center','bold');
        });
        alpha(move(t,16.35,17.16),()=>{
          group(()=>{ctx.globalCompositeOperation='source-over';
            const fall=ctx.createRadialGradient(1253,814,148,1253,814,579);
            fall.addColorStop(0,'#250600eb');fall.addColorStop(.65,'#270700ad');fall.addColorStop(1,'#30050200');
            ctx.beginPath();ctx.moveTo(792,0);ctx.lineTo(848,h);ctx.lineTo(w,h);ctx.lineTo(w,0);ctx.clip();rect(0,0,w,h,fall);
          });
          type('核对 AI 的引用',1210,675,56,ivory,song,686,'center');
          type('先看哪天适用，再逐晚核价。',1210,775,48,ivory,ui,662,'center');
        });
      }
      type('虚构制度 · AI 回答示例',1533,61,26,ivory,ui,452,'right');
    }
    const poster={dining:2.97,mix:2.5,stay:2.79}[name];
    function draw(frame){
      const t=min(seconds-1/fps,max(0,frame/fps));
      group(()=>{
        ctx.scale(canvas.width/w,canvas.height/h);
        rect(0,0,w,h,night);
        if(name==='dining')dining(t);else if(name==='mix')mix(t);else hotel(t);
      });
    }
    return {frames:fps*seconds,fps,poster:round(fps*poster),result:({dining:14.35,mix:14.1,stay:18.1})[name]*fps,draw,sound:rate=>music(name,seconds,rate)};
  }
  return {story,parse,layout,stay,customers,composition,create,titles,fields,files,date};
}
const Series=decisionFilms(typeof module!=='undefined'&&module.exports?require('./score.js'):compose);
if(typeof module!=='undefined')module.exports=Series;
