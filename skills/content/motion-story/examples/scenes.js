'use strict';

function defineScenes() {
  const pi = Math.PI, tau = pi*2;
  const {sin,cos,tan,exp,round,min,max,abs}=Math;
  const clip=x=>max(0,min(1,x));
  const mix=(a,b,u)=>a+(b-a)*u;
  const step=(t,a,b)=>clip((t-a)/(b-a));
  const ease=(t,a,b)=>{const u=step(t,a,b);return u*u*(3-2*u)};
  const arrive=(t,a,b)=>1-(1-step(t,a,b))**3;
  const pct=n=>`${Number(n.toFixed(1))}%`;
  const date=day=>day<=31?`5 月 ${day} 日`:`6 月 ${day-31} 日`;
  const catalog={
    shade:{label:'建筑 · 遮阳',control:'挑檐深度',initial:80,min:40,max:120,step:5,format:v=>`${v} cm`,duration:14,poster:7.3,
      note:'改挑檐深度，观察阳光能否穿过整扇窗。仅计算阳光正对立面时的二维剖面。',
      cues:[0,1.4,2.8,5.2,7.4,9.6,11.5],root:146.83,draw:shade},
    policy:{label:'AI · 查条款',control:'入住日期',initial:18,min:10,max:46,step:1,format:date,duration:14,poster:12.9,
      note:'跨过 6 月 1 日再看答案。两条虚构条款已预先给定，演示选择依据，不连接模型或真实知识库。',
      cues:[0,.8,2.2,3.2,4.8,6.3,7.3,8.6,9.7,11.6],root:164.81,draw:policy},
    mix:{label:'数据 · 转化',control:'本期老客占比',initial:20,min:10,max:90,step:10,format:pct,duration:16,poster:14.8,
      note:'每期 1,000 位访客，每人至多买一次。把本期老客占比调回 80%，看看客群不变时的结果。',
      cues:[0,.7,1.8,2.9,4.4,5.4,7.4,8.1,8.8,9.5,10.2,10.9,12.4,13.8],root:196,draw:conversion},
    circle:{label:'数学 · 圆面积',control:'圆的半径',initial:4,min:1,max:9,step:1,format:v=>`${v} cm`,duration:16,poster:14.8,
      note:'先切成 12 份，再细分到 96 份。有限次拼接的边仍有弧度，矩形是不断细分时的极限。',
      cues:[0,1.25,2.3,3.6,5.9,7.5,8.7,9.9,11.2,12.4,13.7],root:130.81,draw:circle}
  };

  function project(example,value){
    if(!Object.hasOwn(catalog,example))throw Error('未知样片。请选择 shade、policy、mix 或 circle。');
    const spec=catalog[example];
    if(value===undefined)value=spec.initial;
    if(!Number.isInteger(value)||value<spec.min||value>spec.max||(value-spec.min)%spec.step)throw Error(`${spec.control}超出允许范围或步长。`);
    return {version:1,example,value};
  }
  function parse(data){
    if(data?.version!==1||typeof data.example!=='string'||data.value===undefined||Object.keys(data).length!==3)throw Error('请选择讲解短片的 JSON 工程。');
    return project(data.example,data.value);
  }
  function shadeAt(depth,angle){
    const drop=depth/100*tan(angle*pi/180);
    const coverage=min(1,drop/1.8);
    const percent=coverage>=1?100:coverage>=.995?min(99.9,round(1000*coverage)/10):round(100*coverage);
    return {drop,covered:min(1.8,drop),percent};
  }
  function rule(day){return day<32?{amount:500,ref:'A',start:'1 月 1 日'}:{amount:650,ref:'B',start:'6 月 1 日'}}
  function orders(share,current){
    const repeat=share*10,fresh=1000-repeat;
    const oldBuyers=repeat*(current?25:20)/100,newBuyers=fresh*(current?10:5)/100;
    const total=oldBuyers+newBuyers;
    return {share,repeat,fresh,oldBuyers,newBuyers,total,rate:total/10};
  }
  function breakdown(value){return [orders(80,false),orders(80,true),orders(value,true)]}

  const sans='Arial,"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
  const serif='"Times New Roman","Songti SC",SimSun,"Noto Serif CJK SC",serif';
  const mono='Consolas,"Courier New","Microsoft YaHei","PingFang SC",monospace';
  function tools(g){
    function txt(label,x,y,size,color,weight=400,align='left',font=sans,bound=1250){
      g.font=`${weight} ${size}px ${font}`;g.textAlign=align;g.textBaseline='alphabetic';g.fillStyle=color;g.fillText(String(label),x,y,bound);
    }
    function rect(x,y,w,h,color,r=0){g.fillStyle=color;if(!r)g.fillRect(x,y,w,h);else{g.beginPath();g.roundRect(x,y,w,h,r);g.fill()}}
    function dot(x,y,r,c){g.fillStyle=c;g.beginPath();g.arc(x,y,r,0,tau);g.fill()}
    function poly(points,c){g.beginPath();for(const [x,y] of points)g.lineTo(x,y);g.closePath();g.fillStyle=c;g.fill()}
    function line(x,y,X,Y,c,w=1,dash=[]){g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.setLineDash(dash);g.strokeStyle=c;g.lineWidth=w;g.stroke();g.setLineDash([])}
    function arc(x,y,r,a,b,c,w){g.beginPath();g.arc(x,y,r,a,b);g.strokeStyle=c;g.lineWidth=w;g.stroke()}
    function fade(u,fn){if(u<=0)return;g.save();g.globalAlpha*=clip(u);fn();g.restore()}
    function glow(x,y,r,c){const v=g.createRadialGradient(x,y,0,x,y,r);v.addColorStop(0,c);v.addColorStop(1,c.slice(0,7)+'00');rect(x-r,y-r,2*r,2*r,v)}
    function gradient(x,y,X,Y,a,b){const v=g.createLinearGradient(x,y,X,Y);v.addColorStop(0,a);v.addColorStop(1,b);return v}
    return {g,txt,rect,dot,poly,line,arc,fade,glow,gradient};
  }

  function shade({g,rect,txt,poly,line,dot,arc,glow,gradient,fade},t,depth){
    const ink='#292d30',muted='#625e53',accent='#a64220',sky='#f5f0e4',cool='#276b7b';
    const up=ease(t,4.4,9.6), angle=30+40*up, a=angle*pi/180;
    const unit=162,x=798,y=249,base=y+1.8*unit,tip=x+unit*depth/100;
    const sunX=tip+199*cos(a),sunY=y-199*sin(a);
    const {drop,percent,covered}=shadeAt(depth,angle),edge=y+drop*unit;
    const low=shadeAt(depth,30),high=shadeAt(depth,70);
    rect(0,0,1280,720,sky);
    rect(440,0,840,623,gradient(0,0,0,623,'#f8edde',sky));
    fade(up,()=>rect(440,0,840,623,gradient(0,0,0,623,'#dae9e9',sky)));
    const sun=gradient(sunX,sunY-30,sunX,sunY+30,'#ffb23d','#ef6e27');
    glow(sunX,sunY,145,'#ffc05f6b');dot(sunX,sunY,31,sun);
    for(let i=0;i<16;i++){
      const b=i*pi/8+t*.055;
      line(sunX+39*cos(b),sunY+39*sin(b),sunX+48*cos(b),sunY+48*sin(b),'#e99142',1.5);
    }
    const wall='#303b40';
    rect(440,175,358,447,gradient(450,340,798,330,'#b3a694','#e3d6be'));
    poly([[440,175],[758,175],[758,235],[440,311]],'#70685b39');
    rect(440,148,358,30,wall);rect(440,615,840,8,wall);rect(440,623,840,10,'#a79e89');
    rect(758,175,40,y-175,wall);rect(758,base,40,615-base,wall);
    rect(747,base-5,68,8,wall);rect(781,y,12,base-y,'#bac8c1');
    rect(781,y,12,covered*unit,'#397480');rect(776,y,3,base-y,'#4b6769');
    if(edge<base){
      g.save();g.beginPath();g.rect(440,y,358,615-y);g.clip();
      const near=x-(615-base)/tan(a),far=x-(615-edge)/tan(a);
      poly([[x,edge],[x,base],[near,615],[far,615]],gradient(far,615,x,edge,'#fff3b5ab','#ffda73ea'));
      rect(far,609,near-far,6,'#f4c76c');rect(781,edge,12,base-edge,'#ffce54');
      for(let k=0;k<4;k++){
        const yy=edge+(base-edge)*(k+.5)/4;
        line(x,yy,x-(614-yy)/tan(a),614,'#fff0b39f',1);
      }
      g.restore();
    }
    rect(478,251,102,134,'#f5ecd9');rect(484,257,90,122,'#a8b7af');
    dot(529,297,23,'#e8dabb');poly([[484,363],[512,318],[531,342],[571,300],[574,379],[484,379]],'#506964');
    rect(450,544,162,46,'#93613f',3);rect(442,515,161,33,'#f6ebd2',11);rect(442,455,48,83,'#d5c5a8',11);
    rect(463,588,9,27,wall);rect(586,588,9,27,wall);
    rect(640,517,91,7,'#574334');line(650,524,646,614,wall,4);line(720,524,724,614,wall,4);
    rect(670,476,34,41,'#85472d',12);
    for(let i=0;i<7;i++){
      const xx=675+16*(i-3),yy=400+7*(i%3)*3;
      line(686,485,xx,yy,'#425845',1.7);g.save();g.translate(xx,yy);g.rotate((i-3)*.38+sin(t+i)*.06);
      g.fillStyle=i%2?'#46644b':'#66724a';g.beginPath();g.ellipse(0,0,6,21,0,0,tau);g.fill();g.restore();
    }
    rect(753,y-15,tip-753,15,wall);
    for(let q=0;q<4;q++){
      const start=tip+(q+1)*29,stop=min(610,edge+tan(a)*(start-tip));
      line(start+150*cos(a),y-150*sin(a),start-(stop-y)/tan(a),stop,'#dd943654',1.3);
    }
    line(sunX-39*cos(a),sunY+39*sin(a),tip,y,'#aa581e',2.6);
    const stop=min(612,edge), trace=arrive(t,.2,1.65);
    line(tip,y,tip-(stop-y)/tan(a)*trace,mix(y,stop,trace),'#ab6127',2,[8,6]);
    dot(tip,y,5,'#c96725');
    line(tip,y,tip+147,y,'#9c8464',1.3,[4,6]);arc(tip,y,66,-a,0,accent,2);
    txt(`${round(angle)}°`,tip+93,y-16,30,accent,700);
    line(x,195,tip,195,ink,1.3);for(const z of [x,tip])line(z,188,z,224,ink,1);
    txt(`${depth} cm`,(tip+x)/2,183,22,ink,600,'center',sans,115);
    const bracket=837,end=y+covered*unit;
    line(bracket,y+3,bracket,end,cool,3);line(bracket-8,y+3,bracket+8,y+3,cool,3);line(bracket-8,end,bracket+8,end,cool,3);
    dot(x,end,5,cool);
    rect(927,430,299,118,'#fbf9f3ec',6);
    txt('窗高  1.80 m',951,466,23,ink,600);
    rect(951,491,15,15,cool);txt('阴影',978,506,21,ink);
    rect(1070,491,15,15,'#f2b735');txt('直射光',1097,506,21,ink);
    txt('建筑剖面    /    水平遮阳',59,66,21,muted,600);
    line(60,93,385,93,'#bcb4a4',1);
    txt('挑檐能挡住',54,175,53,ink,700);txt('多少阳光？',54,244,53,ink,700);
    txt('遮住了多少窗高？',60,326,24,muted);
    const rise=arrive(t,0,1.15);
    txt(`${percent}%`,51,461+12*(1-rise),135,cool,700,'left',sans,347);
    txt(`墙上投影  ${drop.toFixed(2)} m`,60,519,29,ink,600);
    txt(`${(depth/100).toFixed(2)} m × tan ${angle.toFixed(1)}°`,60,563,23,muted);
    fade(ease(t,2,3.1),()=>txt(`整窗遮阳需约 ${(Math.atan(180/depth)*180/pi).toFixed(1)}°`,60,607,22,muted));
    line(60,630,385,630,'#bcb4a4',1);
    const endTitle=high.percent===100?'高角度时，整窗进入阴影。':'高角度时，窗底仍有直射光。';
    txt(t<4.5?'低角度的阳光，能照进多深？':t<9.55?'太阳升高，阴影沿窗面下移。':endTitle,59,685,28,ink,600);
    fade(ease(t,1,2),()=>txt(t<9.55?'太阳正对立面 · 忽略挑檐厚度':'30° 遮 '+low.percent+'%     /     70° 遮 '+high.percent+'%',1212,684,24,muted,500,'right'));
  }

  function policy({g,rect,txt,line,dot,fade,glow,poly},t,day){
    const fg='#f5f7fa',soft='#acb9cb',mint='#a1f5ce',grey='#25323e',bg='#0b131e';
    const item=rule(day),first=day<32;
    rect(0,0,1280,720,bg);glow(942,500,610,'#25435a7a');
    for(let i=0;i<32;i++)for(let j=0;j<17;j++)dot(24+40*i,27+40*j,1,'#68819736');
    txt('知识库问答    /    虚构差旅制度',62,62,21,soft,600);
    txt('06.20   提交报销',1210,62,21,soft,500,'right');
    txt(`${date(day)}入住，住宿上限是多少？`,60,146,49,fg,700,'left',sans,1160);
    const filter=ease(t,6.3,8.55),show=arrive(t,9.4,10.5),tag=first?0:1;
    for(let i=0;i<2;i++){
      const u=arrive(t,1.5+i*.86,2.62+i*.86),chosen=i===tag, yy=241+174*i;
      const info=rule(i===0?1:32);
      fade(u*(chosen?1:1-.55*filter),()=>{
        g.translate(58+u*5,yy+50*(1-u));g.rotate((1-u)*-.04);
        const bright=chosen&&filter>.52;
        rect(0,0,453,147,bright?mint:'#354556',10);rect(2,2,449,143,bright?'#14332f':'#172331',9);
        rect(21,22,41,45,bright?mint:'#c4cfde',3);txt(info.ref,41,55,28,bg,700,'center',mono);
        txt(`差旅办法   ·   ${info.start}起`,79,53,24,fg,600);
        txt('住宿上限',23,112,22,soft);
        txt(`${info.amount} 元 / 晚`,427,113,32,bright?mint:fg,700,'right');
      });
    }
    fade(1-ease(t,1.6,2.8),()=>{
      for(let i=0;i<3;i++)rect(65+i*13,236+i*17,427,263,`rgba(152,174,208,${.06+.05*i})`,8);
      txt('检索「住宿上限」',114,394,34,fg,600);
      for(let i=0;i<3;i++)dot(124+i*24,441,5+2*sin(7*t-i),mint);
    });
    const pass=ease(t,4.2,5.25);
    fade((1-pass)*arrive(t,.28,1.3),()=>{
      txt('能直接引用最新版吗？',632,311,37,fg,600);
      line(636,347,636+530*arrive(t,.82,2.4),347,'#69899d',1.6);
      txt('入住日',635,403,22,soft);txt('报销日',973,403,22,soft);
      txt(date(day),632,467,40,mint,600);txt('6 月 20 日',970,467,40,fg,600);
    });
    fade(pass,()=>{
      const left=637,right=1193,axis=322,map=d=>mix(left,right,(d-1)/50);
      txt('按入住日选版本',left,232,29,fg,600);
      const cut=map(32), anchor=map(mix(51,day,filter));
      line(left,axis,right,axis,'#5f7283',2);line(cut,axis-18,cut,axis+18,'#f6c982',3);
      line(left,axis-5,left,axis+5,soft,2);line(right,axis-5,right,axis+5,soft,2);
      txt('5 月 1 日',left,366,19,soft,500);txt('6 月 1 日换版',cut,366,19,'#f6c982',500,'center');txt('6 月 20 日',right,366,19,soft,500,'right');
      const note=filter<.01?'报销日':filter<1?'核对入住日':date(day)+' 入住';
      const labelX=min(1126,max(723,anchor));
      line(anchor,axis,anchor,axis-25,mint,2);
      glow(anchor,axis,37,'#66ffcf6a');dot(anchor,axis,9,mint);dot(anchor,axis,3,bg);
      txt(note,labelX,282,22,mint,600,'center');
    });
    fade(ease(t,8.25,8.7),()=>{
      const y=tag*174+314,s=arrive(t,8.3,9.55);
      g.beginPath();g.moveTo(517,y);g.bezierCurveTo(616,y,549,478,637,478);g.strokeStyle=mint;g.lineWidth=2.5;
      g.setLineDash([s*310,400]);g.stroke();g.setLineDash([]);dot(517,y,5,mint);
      if(s>.98)poly([[643,478],[630,471],[630,485]],mint);
    });
    fade(show,()=>{
      g.translate(0,(1-show)*28);
      txt('适用上限',672,435,23,soft,600);
      txt(item.amount,664,536,108,mint,700,'left',sans);txt('元 / 晚',874,533,35,fg,600);
      txt(`依据  ${item.ref}   ·   ${item.start}起生效`,673,585,23,fg);
    });
    line(62,618,1214,618,grey,2);
    const lineText=t<4.1?'两份文件都写了住宿上限。':t<8.7?'先看制度按哪一天生效，再筛掉不适用的版本。':first?'入住早于换版日，不能直接套用最新标准。':'入住已到换版日或更晚，适用新标准。';
    txt(lineText,63,677,28,fg,600);
    const names=['检索','筛选','引用'],active=t<4.1?0:t<8.7?1:2;
    names.forEach((s,i)=>{const x=933+99*i;dot(x,667,5,i===active?mint:'#60707f');txt(s,x+14,675,20,i===active?mint:soft,600)});
  }

  const blue='#2a78d6',orange='#d96d27';
  function mixStage(t,value){
    const share=80+2*round((value-80)*ease(t,7.6,11.45)/2);
    return {left:orders(80,false),right:orders(share,true),phase:t<7.6?'假设客群不变':t<11.45?'调整客群占比':'本期'};
  }
  function conversion({g,rect,txt,dot,line,fade,arc},t,value){
    const bg='#fcfcfb',ink='#151e31',soft='#526071';
    const {left,right,phase}=mixStage(t,value);
    rect(0,0,1280,720,bg);
    txt('转化率拆解    /    模拟数据',64,57,21,soft,600);
    txt('每期 1,000 人    ·    每个符号代表 10 人',1215,57,21,soft,500,'right');
    txt('两类客人都更愿意买了，总转化率呢？',60,133,48,ink,700);
    const mark=(x,y,repeat,r)=>{if(repeat)dot(x,y,r,blue);else{rect(x-r,y-r,2*r,2*r,orange,2);line(x-r*.62,y+r*.62,x+r*.62,y-r*.62,bg,1.4)}};
    mark(78,186,true,9);txt('老客   20% → 25%',102,195,26,ink,600);
    mark(408,186,false,9);txt('新客   5% → 10%',432,195,26,ink,600);
    line(63,224,1215,224,'#c8cdd5',1.5);
    line(640,250,640,575,'#d5dae0',1.3);
    function batch(x,data,label,start){
      const u=arrive(t,start,start+.75);
      fade(u,()=>{
        g.translate(0,(1-u)*20);
        txt(label,x,292,25,ink,600);
        txt(pct(data.rate),x+516,308,74,ink,700,'right');
        for(let i=0;i<100;i++){
          const col=Math.floor(i/5),row=i%5,isOld=i<data.share;
          const sz=arrive(t,start+.05+.045*col+.02*row,start+.55+.045*col+.02*row);
          const spring=abs(value-80)>0&&start>0&&t>=7.6&&t<11.45?max(0,1-abs(i-data.share)/7)*.13:0;
          if(sz>0)mark(x+12+col*25.85,350+row*25,isOld,max(.1,8.5*sz*(1+spring)));
        }
        txt(`老客 ${data.repeat} 人`,x,508,23,ink,500);txt(`新客 ${data.fresh} 人`,x+509,508,23,ink,500,'right');
        txt(`${data.oldBuyers} + ${data.newBuyers} = ${data.total} 人购买`,x,559,30,ink,700);
      });
    }
    batch(72,left,'上期',-.6);batch(698,right,phase,3.8);
    fade(1-ease(t,3.6,4.12),()=>{txt('?',953,449,153,ink,700,'center',serif);txt('各涨 5 个百分点，合起来呢？',953,511,26,soft,500,'center')});
    rect(0,601,1280,119,'#eaeef5');
    const fixed=t<7.55,delta=(right.rate-left.rate),direction=delta<0?'下降':delta>0?'上升':'持平';
    const summary=t<3.9?'总转化率 = 购买人数 ÷ 总访客数':fixed?'老客占比不变时，总转化率会升至 22%。':`老客占比 80% → ${right.share}%，总转化率${direction}${delta===0?'':' '+pct(abs(delta)).slice(0,-1)+' 个百分点'}。`;
    txt(summary,63,657,30,ink,700,'left',sans,1165);
    txt(t<7.55?'先固定客群比例，只改变两组各自的转化率。':'比较总转化率时，还要看每类客人占多少。',65,697,22,soft);
  }

  function wedgePose(n,i,upper,r){
    const a=pi/n,d=r*sin(a),h=r*cos(a);
    return {x:640+(2*i-(n/2-.5)+(upper?0:1))*d,y:353+(upper?1:-1)*h/2,rotation:upper?-pi/2:pi/2};
  }
  function circle({g,rect,txt,dot,line,arc,fade,glow,poly},t,radius){
    const bg='#102d2b',fg='#f7f1d9',muted='#bed4c6',green='#80e1be',amber='#ffbe54';
    const R=137+radius*4;
    rect(0,0,1280,720,bg);glow(634,351,647,'#23504b83');
    for(let i=0;i<1280;i+=32)line(i,0,i,720,'#d6e3ce0c');
    for(let i=0;i<720;i+=32)line(0,i,1280,i,'#d6e3ce0c');
    txt('几何直觉    /    等面积拼接',60,56,21,muted,600);
    txt(`半径  r = ${radius} cm`,1216,56,25,fg,500,'right');
    txt('圆的面积里，为什么有 π？',60,127,48,fg,700);
    const rotate=ease(t,3.25,6.3),lift=sin(rotate*pi);
    const starts=[7.05,8.35,9.65],splits=starts.filter(at=>t>=at).length;
    const n=12*2**splits,alpha=pi/n,refine=splits?ease(t,starts[splits-1],starts[splits-1]+1):1;
    const gap=ease(t,1,2.4)*(1-ease(t,6.6,10.5));
    const explode=15*ease(t,1.3,2.7)*(1-rotate);
    for(const upper of [true,false]){
      const sign=upper?1:-1;
      for(let i=0;i<n/2;i++){
        const start=sign*(-pi+(2*i+1)*alpha);
        const goal=wedgePose(n,i,upper,R);
        let x=mix(640+explode*cos(start),goal.x,rotate),y=mix(353+explode*sin(start),goal.y,rotate)-sign*66*lift;
        let phi=mix(start,goal.rotation,rotate);
        if(splits&&refine<1){
          const prev=wedgePose(n/2,Math.floor(i/2),upper,R);
          x=mix(prev.x,goal.x,refine);y=mix(prev.y,goal.y,refine);
          phi=mix(prev.rotation+sign*(i%2?1:-1)*alpha,goal.rotation,refine);
        }
        g.save();g.translate(x,y);g.rotate(phi);
        g.beginPath();g.moveTo(0,0);g.arc(0,0,R,-alpha,alpha);g.closePath();
        g.fillStyle=upper?green:amber;g.fill();
        g.strokeStyle=gap>.01?bg:g.fillStyle;g.lineWidth=gap>.01?.6+2.1*gap:1;g.stroke();
        g.restore();
      }
    }
    fade(1-ease(t,2.35,3.4),()=>{
      const v=arrive(t,.25,1.1);dot(640,353,5,bg);line(640,353,640+v*R*cos(.53),353-v*R*sin(.53),bg,3);
      txt('r',684,308,31,bg,700,'center',serif);arc(640,353,R+27,pi,pi+pi*v,green,4);
      txt('半圆周  πr',640+R+62,294,29,green,600);
    });
    const dims=ease(t,5.85,6.75),l=640-pi*R/2,h=640+pi*R/2;
    fade(dims,()=>{
      line(l,217,h,217,fg,1.8);line(l,209,l,225,fg,2);line(h,209,h,225,fg,2);
      txt('半圆周  πr',640,199,29,fg,600,'center');
      const q=h+54;line(q,353-R/2,q,353+R/2,fg,1.8);
      for(const z of [-1,1])line(q-8,353+z*R/2,q+8,353+z*R/2,fg,2);
      txt('r',q+18,365,36,fg,600,'left',serif);
      txt(`${n} 等份`,640,508,24,muted,600,'center');
    });
    fade(ease(t,10.6,11.8),()=>{g.save();g.setLineDash([5,5]);g.strokeStyle=fg;g.lineWidth=1.6;g.strokeRect(l,353-R/2,h-l,R);g.restore()});
    const solved=ease(t,11.1,12.1);
    fade(1-solved,()=>txt(t<2.5?'把圆等分，上下两组各占半个圆周。':t<6.6?'两组扇形交错拼合，面积不变。':'切得越细，拼出的图形就越接近长方形。',640,625,37,fg,600,'center'));
    fade(solved,()=>{
      txt('S = πr × r = πr²',640,607,65,fg,600,'center',serif);
      txt(`取极限后，长为 πr，宽为 r。代入半径得 ${radius*radius===1?'':radius*radius}π cm²。`,640,672,26,muted,500,'center');
    });
  }

  function score(spec,rate){
    const pcm=new Float32Array(rate*spec.duration),notes=[1,1.5,2,2.5,3,2.5,2,1.5];
    const add=(start,len,fn)=>{const p=round(rate*start);for(let i=0;i<rate*len&&p+i<pcm.length;i++)pcm[p+i]+=fn(i/rate)};
    spec.cues.forEach((at,i)=>{
      const pitch=spec.root*notes[i%notes.length];
      add(at,1.9,t=>(1-exp(-190*t))*exp(-3.8*t)*(.21*sin(tau*pitch*t)+.08*sin(tau*pitch*2.003*t)+.045*sin(tau*pitch*3*t)));
      add(at,.32,t=>.19*exp(-14*t)*sin(tau*(58*t+1.18*(1-exp(-48*t)))));
      add(at+.21,.85,t=>.046*(1-exp(-60*t))*exp(-6*t)*sin(tau*pitch*1.5*t));
    });
    for(let p=0;p<spec.duration-1.8;p+=2){
      const f=spec.root*(p%4===0?.5:.75);
      add(p,2.1,t=>.088*sin(tau*f*t)*sin(pi*t/2.1)**2);
    }
    for(let i=0;i<pcm.length;i++)pcm[i]*=min(1,(pcm.length-1-i)/(.5*rate));
    return pcm;
  }
  function create(canvas,data){
    const {example,value}=parse(data),spec=catalog[example];
    const ctx=canvas.getContext('2d'),paint=tools(ctx),fps=60,frames=spec.duration*fps;
    return {frames,fps,poster:round(spec.poster*fps),sound:(rate=48000)=>score(spec,rate),draw(frame){
      ctx.save();ctx.scale(canvas.width/1280,canvas.height/720);
      spec.draw(paint, max(0,min(frames-1,frame))/fps,value);ctx.restore();
    }};
  }
  return {catalog,project,parse,create,shadeAt,rule,breakdown,mixStage,wedgePose};
}
const Scenes=defineScenes();
if(typeof module!=='undefined'&&module.exports)module.exports=Scenes;
