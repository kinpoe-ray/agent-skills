'use strict';

function lightStudy() {
  const names=['detail','gallery','dusk','low','model','high'];
  const W=1920,H=1080,fps=60,beat=60/113,frames=Math.round(40*beat*fps);
  const {sin,cos,tan,PI:pi,min,max,exp,round}=Math;
  const clamp=x=>max(0,min(1,x)), lerp=(a,b,u)=>a+(b-a)*u;
  const unit=(x,a,b)=>clamp((x-a)/(b-a));
  const smooth=(x,a,b)=>{const t=unit(x,a,b);return t*t*(3-2*t)};
  const glide=(x,a,b)=>{const t=unit(x,a,b);return t**3*(t*(6*t-15)+10)};
  const out=(x,a,b)=>1-(1-unit(x,a,b))**4;
  const rad=d=>d*pi/180;
  const hash=i=>{const h=sin(i*412.3+.71)*9351.7;return h-Math.floor(h)};
  const meters=W/11, wall=960, head=H/2-(2.34-1.96)*meters, sill=head+1.8*meters;
  const serif='"Bodoni MT", "Baskerville Old Face", "Times New Roman", serif';
  const song='"Songti SC", STSong, SimSun, "Noto Serif CJK SC", serif';
  const sans='Arial, "Microsoft YaHei", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const chalk='#fff6df',ink='#36251c',earth='#9f441b';
  const anchors={detail:[1357,438,575],gallery:[1033,360,248],dusk:[1383,760,214],low:[1452,636,122],high:[1452,636,122],model:[665,682,73]};
  function depthOf(value) {
    if(!Number.isInteger(value)||value<40||value>120)throw Error('Expected an overhang in centimetres between 40 and 120.');
    return value;
  }
  function measure(depth,angle) {
    const slope=tan(rad(angle)),drop=depth/100*slope,coverage=min(1,drop/1.8);
    const percent=coverage>=1?100:coverage>=.995?min(99.9,round(1000*coverage)/10):round(100*coverage);
    return {slope,drop,coverage,percent,threshold:Math.atan(180/depth)*180/pi};
  }
  function degrees(b) { return 30+40*glide(b,18.3,26.7); }
  function frameForAngle(angle) {
    if(angle<=30)return round(17*beat*fps);
    if(angle>=70)return round(28*beat*fps);
    let a=18.3,b=26.7;
    for(let i=0;i<22;i++){const mid=(a+b)*.5;if(degrees(mid)<angle)a=mid;else b=mid}
    return round((a+b)*.5*beat*fps);
  }
  function create(canvas,plates,depth=80) {
    depthOf(depth);
    for(const name of names){
      const p=plates[name];
      if(!p || !p.width || !p.height || Math.abs(p.height-p.width*9/16)>.5) throw Error(`Expected a 16:9 plate: ${name}.jpg`);
    }
    const g=canvas.getContext('2d');
    const tip=wall+depth/100*meters, threshold=measure(depth,30).threshold;
    const crossing=threshold<=70 ? frameForAngle(threshold)/fps/beat : null;
    const mask=(x,y,r)=>{g.beginPath();g.arc(x,y,r,0,pi*2);g.clip()};
    function line(x,y,X,Y,col,w=1,dash=[]) {
      g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.strokeStyle=col;g.lineWidth=w;g.setLineDash(dash);g.stroke();g.setLineDash([]);
    }
    function dot(x,y,r,col){g.fillStyle=col;g.beginPath();g.arc(x,y,r,0,pi*2);g.fill()}
    function wash(x,y,X,Y,stops){
      const p=g.createLinearGradient(x,y,X,Y);for(const [u,c] of stops)p.addColorStop(u,c);return p;
    }
    function glow(x,y,r,color){
      const p=g.createRadialGradient(x,y,0,x,y,r);p.addColorStop(0,color);p.addColorStop(1,color.slice(0,7)+'00');g.fillStyle=p;g.fillRect(x-r,y-r,2*r,2*r);
    }
    function alpha(opacity,fn){if(opacity<=0)return;g.save();g.globalAlpha*=clamp(opacity);fn();g.restore()}
    function text(s,x,y,size,color=chalk,font=sans,align='left',maxWidth=1700,style='normal') {
      g.font=`${style} ${size}px ${font}`;g.textAlign=align;g.textBaseline='alphabetic';g.fillStyle=color;g.fillText(s,x,y,maxWidth);
    }
    function spaced(s,x,y,size,gap,color=chalk,font=song){
      for(const ch of s){text(ch,x,y,size,color,font);x+=g.measureText(ch).width+gap}
    }
    function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
    function plate(name,x,y,r,spin=0,parallax=0) {
      const [cx,cy,r0]=anchors[name],scale=r/r0;
      g.save();g.translate(x,y);g.rotate(spin);g.scale(scale,scale);g.translate(-cx,-cy);
      g.drawImage(plates[name],0,0,W,H);
      if(parallax>0){
        const p=plates[name],width=p.naturalWidth||p.width;
        g.drawImage(p,0,0,width*.386,p.naturalHeight||p.height,0,0,W*.386+parallax,H);
      }
      g.restore();
    }
    function dust(t,x,y,w,h,strength){
      alpha(strength,()=>{for(let i=1;i<104;i++){
        const px=x+w*hash(i)+28*sin(t*.23+i),py=y+h*((hash(311+i)+1-t*.004*(.65+hash(i+5)))%1);
        const a=.1+.24*(.5+.5*sin(t*1.6+i*4));const r=.35+1.85*hash(4*i+6)**3;
        dot(px,py,r,`rgba(255,235,185,${a})`);
      }});
    }
    function edgeShade(power=1){
      rect(0,0,W,H,wash(0,0,1130,0,[[0,`rgba(21,12,6,${.56*power})`],[.52,`rgba(21,12,6,${.25*power})`],[1,'#1c0e0500']]));
    }
    function open(b){
      if(b<2.5){
        const k=unit(b,0,2.5),q=.5*(1-(1-k)**3)+.5*k**5;
        plate('detail',lerp(1710,1374,q),lerp(524,441,q),lerp(1130,633,q),-.19*(1-q));
        glow(508+245*q,344,610,'#ffc47437');edgeShade(.56);
        const reveal=out(b,-.52,.93),leave=glide(b,1.96,2.5);
        alpha((1-leave)*reveal,()=>{
          spaced('光的尺度',105-38*leave,560+(1-reveal)*31,87,13+9*k,chalk,song);
        });
      } else if(b<4.35){
        const e=out(b,2.50,3.95),jump=glide(b,3.47,4.35);
        plate('gallery',lerp(1374,1050,e)+150*jump,lerp(441,363,e)+177*jump,lerp(633,282,e)+106*jump,.37*(1-e)+.016*(4.35-b));
      } else {
        const s=unit(b,4.35,6),e=.72*out(s,0,1)+.28*s;
        const sx=lerp(1200,1400,e),sy=lerp(540,747,e),sr=lerp(388,234,e);
        plate('dusk',sx,sy,sr);
        g.save();g.translate(sx,sy);g.scale(sr/214,sr/214);g.translate(-1383,-760);
        glow(783,641,321,'#ffffdf56');
        for(let j=1;j<58;j++){
          const x=738+(hash(j)-.5)*423+8*sin(j+b*3),y=588+hash(j+9)*189;
          const spark=max(0,sin(b*6+33*j))**3;
          if(spark>0)line(x-9*spark,y,x+9*spark,y,`rgba(255,244,221,${.8*spark})`,1.7);
        }
        g.restore();
      }
    }
    function heading(b,final){
      const onset=final?34.85:6.23, exit=final?1:1-smooth(b,10.44,11.45);
      const v=out(b,onset,onset+1.35);
      if(!exit||!v)return;
      const chars=String(final?round(threshold):depth),big=chars.length===3?338:432;
      alpha(exit,()=>{
        alpha(v,()=>spaced(final?'太阳升到约':'挑檐深度',127,320-24*v,36,8,chalk,sans));
        const bx=106,base=606;
        const adv=big*.465;
        g.save();g.beginPath();g.rect(70,309,720,335);g.clip();
        [...chars].forEach((c,i)=>{
          const raised=out(b,onset+.11*i,onset+1.24+.11*i);
          text(c,bx+i*adv,base+330*(1-raised),big,chalk,serif,'left',big*.52);
        });g.restore();
        const lineEnd=final?652:687,unit=final?'°':'cm';
        alpha(smooth(b,onset+.69,onset+1.55),()=>text(unit,bx+adv*chars.length+(final?0:24),final?460:591,final?173:103,chalk,serif,'left',163,final?'normal':'italic'));
        line(128,681,128+(lineEnd-128)*out(b,onset+.27,onset+1.78),681,'#fff3da89',1.7);
        alpha(smooth(b,onset+.77,onset+1.78),()=>{
          text(final?(threshold<=70?'挑檐就能遮住整扇窗。':'挑檐才能遮住整扇窗。'):'能遮住多少窗面？',124,761,49,chalk,song,'left',574);
          if(final)text(`窗高 1.80 m     /     檐深 ${depth} cm`,128,834,29,'#eee5d3',sans);
        });
      });
    }
    function openingRoom(b){
      const arrive=out(b,6,8.65), drift=unit(b,6,11.25),punch=glide(b,10.85,13.34);
      const x=lerp(lerp(1400,1465,arrive)-36*drift,665,punch),y=lerp(lerp(747,629,arrive)+11*drift,682,punch);
      const r=lerp(234,130,arrive)+7*drift+263*punch;
      plate('low',x,y,r,0,45*(1-drift));
      edgeShade(.87-.48*punch);glow(929,469,361,'#ffcc9016');dust(b,690,95,1080,940,1-punch);
      heading(b,false);
      return {x,y,r};
    }
    function sunlight(b,angle,manual){
      const a=rad(angle),m=measure(depth,angle),bottom=lerp(head,sill,m.coverage);
      const ray=out(b,13.04,15.53),sunRadius=356;
      const sx=tip+sunRadius*cos(a),sy=head-sunRadius*sin(a);
      const arch=out(b,13,14.95);
      alpha(arch,()=>{
        for(let i=0;i<=56;i++){
          const theta=rad(20+i),len=i%5===0?16:6;
          line(tip+(sunRadius-72)*cos(theta),head-(sunRadius-72)*sin(theta),tip+(sunRadius-72-len)*cos(theta),head-(sunRadius-72-len)*sin(theta),'#63371c80',i%5===0?1.5:.9);
        }
        glow(sx,sy,147,'#f68b3c72');
        g.save();g.translate(sx,sy);g.scale(arch,arch);
        const light=g.createRadialGradient(-18,-19,5,2,3,49);light.addColorStop(0,'#ffb350');light.addColorStop(.65,'#fe671e');light.addColorStop(1,'#c93b0c');
        dot(0,0,43,light);g.restore();
        const angleLabel=manual || angle===30 || angle===70 ? angle : angle.toFixed(1);
        text(`${angleLabel}°`,sx+73,sy+15,53,ink,serif);
      });
      const arrival=out(b,13.03,14.1);
      if(arrival>0){line(sx-cos(a)*43,sy+sin(a)*43,lerp(sx-cos(a)*43,tip,arrival),lerp(sy+sin(a)*43,head,arrival),earth,2)}
      alpha(ray,()=>{
        const floor=head+2.34*meters;
        const x1=wall-(floor-sill)/m.slope,x2=tip-(floor-head)/m.slope;
        if(m.coverage<1){
          g.save();g.beginPath();g.rect(364,head,wall-364,floor-head);g.clip();
          g.beginPath();g.moveTo(wall,bottom);g.lineTo(wall,sill);g.lineTo(x1,floor);g.lineTo(x2,floor);g.closePath();g.clip();
          g.globalCompositeOperation='screen';
          rect(300,head,710,floor-head,wash(365,0,wall,0,[[0,'#ffac3210'],[.45,'#ffaa4262'],[1,'#ffce6bb0']]));
          for(let k=0;k<12;k++){
            const y=lerp(bottom,sill,(k+.5)/12),x=wall-(floor-y)/m.slope;
            line(wall,y,x,floor,'#ffe4a444',1.2);
          }
          g.restore();
        }
        const projectedY=head+depth*.01*meters*m.slope;
        const end=lerp(head,projectedY,ray);
        line(tip,head,tip-(end-head)/m.slope,end,earth,2,[9,8]);
        line(wall,head,wall,sill,'#fff5ce',8);line(wall,head,wall,bottom,'#4e3a32',8);
        dot(tip,head,5,earth);dot(wall,bottom,7,earth);
        if(!manual && crossing!==null && b>=crossing && b<crossing+1.4){
          const u=out(b,crossing,crossing+1.4);
          g.strokeStyle=earth;g.lineWidth=2*(1-u);g.beginPath();g.arc(wall,sill,8+u*34,0,pi*2);g.stroke();
        }
        line(tip,head,tip+121,head,'#714629a6',1.3,[4,6]);
        g.strokeStyle=earth;g.lineWidth=2;g.beginPath();g.arc(tip,head,78,-a,0);g.stroke();
      });
      const dims=out(b,13.18,14.75);
      alpha(dims,()=>{
        const y=head-112;
        line(wall,y,tip,y,ink,1.4);for(const xx of [wall,tip])line(xx,y-8,xx,y+18,ink,1.4);
        text(`${depth} cm`,(wall+tip)/2,y-20,32,ink,sans,'center');
        const x=tip+51;
        line(x,head,x,sill,ink,1.4);for(const h of [head,sill])line(x-10,h,x+10,h,ink,1.4);
        line(wall+9,sill,x-10,sill,'#63371c70',1,[4,6]);
        g.save();g.translate(x+35,(head+sill)/2);g.rotate(-pi/2);text('1.80 m',0,0,31,ink,sans,'center');g.restore();
      });
      const p=out(b,14.1,15.32);
      alpha(p,()=>{
        const pct=String(m.percent);
        const size=pct.length>2?254:278;
        spaced('被遮住的窗高',1292,535+18*(1-p),32,5,ink,sans);
        const x=1280,y=752+96*(1-p);
        text(String(pct),x,y,size,ink,serif,'left',371);
        const w=min(371,g.measureText(String(pct)).width);
        text('%',x+w+6,y-9,93,ink,serif);
        line(1295,804,1295+435*p,804,'#6c4c3877',1.5);
        const digits=m.coverage<1 && m.coverage>.995 ? 3 : 2;
        text(`${(m.coverage*1.8).toFixed(digits)} m  /  1.80 m`,1292,868,39,ink,serif);
      });
      alpha(smooth(b,14.55,16),()=>text('阳光正对立面，按剖面计算',110,1007,29,'#56453b',sans));
    }
    function section(b,anchor,manual){
      const progress=glide(b,11.17,13.7),pan=manual?0:smooth(b,14,29);
      g.save();
      if(anchor && progress<1){
        const radius=anchor.r+(1650-anchor.r)*glide(b,11.56,13.55);
        mask(anchor.x,anchor.y,radius);
        g.globalAlpha=smooth(b,11.17,11.65);
        const k=lerp(anchor.r/73,1,progress);
        g.translate(anchor.x,anchor.y);g.scale(k,k);g.translate(-665,-682);
      } else if(!manual){
        g.translate(975,536);g.scale(1+.035*pan,1+.035*pan);g.translate(-975,-536);
      }
      g.drawImage(plates.model,0,0,W,H);
      sunlight(b,manual||degrees(b),manual);g.restore();
    }
    function returnRoom(b){
      const u=unit(b,29,40),k=1.14-u*.12;
      // Hold the dividing line through the sculpture for the two sun positions.
      const slide=.30*glide(b,31.1,32.55)+.70*glide(b,33.72,35.4);
      const x=1420+28*u,y=655-18*u;
      plate('high',x,y,k*122,0,u*27);
      if(slide<1){
        g.save();const edge=W-(W+300)*slide;
        g.beginPath();g.moveTo(0,0);g.lineTo(edge,0);g.lineTo(edge+300,H);g.lineTo(0,H);g.closePath();g.clip();
        plate('low',x,y,k*122,0,u*27);g.restore();
        if(slide>0){
          line(edge,0,edge+300,H,'#ffeac2dd',2.5);
          alpha(smooth(b,32.12,32.5)*(1-smooth(b,33.8,34.32)),()=>{
            text('30°',edge+176,925,64,chalk,serif,'right');
            text('70°',edge+339,925,64,chalk,serif);
          });
        }
      }
      edgeShade(.68+.32*slide);dust(b,702,32,1090,915,.92-.59*slide);
      heading(b,true);
    }
    function shutters(b) {
      const n=14,width=W/n;
      const cuts=Array.from({length:n},(_,i)=>glide(b,29+i*.068,30.42+i*.068));
      g.save();g.beginPath();cuts.forEach((p,i)=>g.rect(i*width,0,width*p+(p?1:0),H));g.clip();returnRoom(b);g.restore();
      cuts.forEach((p,i)=>{
        if(p===0||p===1)return;
        const mid=i*width+p*width,w=width*.5*sin(p*pi);
        rect(mid-w,0,w*2,H,wash(mid-w,0,mid+w,0,[[0,'#4327160a'],[.42,'#592d1bfb'],[.5,'#24150eff'],[.52,'#dea664'],[1,'#ffdcb000']]));
      });
    }
    function draw(frame,manualAngle=0) {
      const b=min(frames-1,max(0,frame))/fps/beat;
      g.save();g.scale(canvas.width/W,canvas.height/H);g.textBaseline='alphabetic';
      rect(0,0,W,H,'#27170f');
      if(manualAngle) section(25,null,max(30,min(70,manualAngle)));
      else if(b<6)open(b);
      else if(b<13.7){const a=openingRoom(b);if(b>=11.17)section(b,a)}
      else if(b<31.4){section(b);if(b>29)shutters(b)}
      else returnRoom(b);
      g.restore();
    }
    return {frames,fps,draw,sound:rate=>sound(crossing,rate),frameForAngle,threshold};
  }

  function sound(crossing,rate=48000){
    const pcm=new Float32Array(Math.round(frames/fps*rate));
    let state=1387;
    const noise=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/2147483648-1};
    function add(b,duration,f){const start=round(b*rate*beat);for(let i=0;i<rate*duration && i+start<pcm.length;i++)pcm[start+i]+=f(i/rate)}
    function key(b,midi,amplitude,length){
      const f=440*2**((midi-69)/12);
      add(b,length,t=>{
        const a=t*f*pi*2,env=(1-exp(-t*78))*exp(-t*4.1/length)*min(1,(length-t)*10);
        const body=sin(a)+.29*sin(a*2.001)+.12*sin(a*3.002)+.09*sin(a*.997);
        return amplitude*env*(body+.18*sin(a*4.017)*exp(-t*5));
      });
    }
    function air(b,duration,level){
      let low=0,mid=0;
      add(b,duration,t=>{const u=t/duration;low+=.031*(noise()-low);mid+=.12*(low-mid);return level*(low*.42+mid*.65)*sin(pi*u)**3});
    }
    function hit(b,level){add(b,.65,t=>level*exp(-9*t)*(1-exp(-500*t))*sin(pi*2*(47*t+1.7*(1-exp(-t*45)))))}
    let surf=0;
    add(0,frames/fps,t=>{surf+=.026*(noise()-surf);return .15*surf*(.65+.35*sin(1.28*t))});
    for(const [b,notes] of [[0,[38,57,64,69]],[6,[34,53,60,65]],[12,[41,57,64,72]],[18,[36,55,62,67]],[24,[34,53,60,69]],[30,[41,60,64,69]],[34.5,[38,57,64,69,76]]]){
      notes.forEach((m,i)=>key(b+i*.145,m,i===0?.169:.079,i===0?4.4:3.18));
      hit(b,.20);
    }
    for(const [b,midi] of [[2.5,76],[4.35,72],[8,69],[9.5,65],[11,64],[16,77],[20.5,72],[22.5,69],[27,81],[32,65],[33,69],[37.1,74]])key(b,midi,.085,2.5);
    if(crossing!==null){key(crossing,76,.093,2.1);key(crossing,88,.043,1.45)}
    for(const b of [2.5,4.35,5.97,30.5])air(b-.93,.83,.48);
    air(9.92,2,.5);air(27.98,1.8,.72);air(31.1,2.7,.22);
    for(let i=0;i<14;i++){
      add(29.36+i*.068,.065,t=>exp(-t*115)*(.042*noise()+.054*sin(t*(1456+i*76))));
    }
    for(let i=0;i<pcm.length;i++)pcm[i]=.94*Math.tanh(2.2*pcm[i])*min(1,i/(.031*rate),(pcm.length-i-1)/(1.25*rate));
    return pcm;
  }
  return {names,frames,fps,beat,measure,frameForAngle,degrees,depthOf,create};
}
const Daylight=lightStudy();
if(typeof module!=='undefined'&&module.exports)module.exports=Daylight;
