'use strict';

// Every cue is in seconds on the picture clock. There are no sampled recordings.
function compose(scene, seconds, hz=48000) {
  const {sin,cos,exp,PI,min,tanh}=Math, tau=2*PI;
  const pcm=new Float32Array(Math.round(seconds*hz));
  let seed=711;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2147483648-1}
  function play(time,duration,sample){
    const i0=Math.round(time*hz),n=Math.min(Math.round(hz*duration),pcm.length-i0);
    for(let i=0;i<n;i++)pcm[i0+i]+=sample(i/hz,i/n);
  }
  function note(at,n,duration,amp,warmth=.15){
    const omega=tau*440*2**((n-69)/12);
    play(at,duration,(t,u)=>{
      const v=t*omega;
      return amp*(sin(v)+warmth*sin(2.002*v)+.13*sin(3.01*v)*exp(-13*t))*(1-exp(-210*t))*exp(-4*u)*min(1,(1-u)*9);
    });
  }
  function knock(at,frequency,strength){
    play(at,.137,t=>strength*(.22*random()*exp(-240*t)+sin(tau*frequency*t+1.5*sin(76*t))*exp(-55*t))*(1-exp(-2600*t)));
  }
  function swish(at,length,level){
    let a=0,b=0;
    play(at,length,(t,u)=>{a+=.23*(random()-a);b+=.06*(a-b);return level*(.72*b+.28*a)*sin(PI*u)**3});
  }
  function ding(at,f,level){
    for(const [r,m,l] of [[1,1,2.9],[1.004,.36,2.2],[2.71,.2,1.4],[4.11,.08,.6]]){
      play(at,l,(t,u)=>level*m*(1-exp(-490*t))*sin(tau*r*f*t)*exp(-6*u)*(1-u));
    }
  }
  function chord(at,notes,len,level,step){
    notes.forEach((key,i)=>note(at+i*step,key,len,i===0?level:level*.56));
  }
  if(scene==='dining'){
    const chords=[[38,57,61,64,69],[35,54,57,62,66],[31,50,59,62,66],[33,52,55,59,64]];
    for(let i=0;i<8;i++){
      const a=2.5*i,ns=chords[i%4];
      chord(a,ns,2.93,.144,.059);
      note(a+1.25,ns[0]+12,.87,.061);
      note(a+1.87,ns[3]+12,.84,.06);
    }
    for(const at of [1.3,4.43,8.06,13.55,16.06,17.45])knock(at,218,.23);
    for(const [a,l] of [[.84,.63],[3.65,.97],[6.79,1.5],[11.82,1.93],[15.24,.97],[16.71,.94]])swish(a,l,.32);
    for(const at of [5.1,8.18,13.56])for(let i=0;i<7;i++)knock(at+i*.032,495+i*49,.06);
    ding(1.33,1080,.058);ding(13.57,881,.058);
  }else if(scene==='mix'){
    for(let i=0;i<40;i++){
      const a=i*.5;
      play(a,.33,t=>.23*(1-exp(-520*t))*exp(-14*t)*sin(tau*(48*t+1.51*(1-exp(-43*t)))));
      note(a,[38,38,45,38,41,41,36,36][i%8],.44,.111,.6);
      if(i%2===1)swish(a-.038,.17,.38);
      knock(a+.25,2190,.049);
      if(i%4===0)chord(a,[57,64,69,72],1.64,.06,.067);
    }
    for(const a of [2.78,6.25,10.67,15.13,18.12])swish(a,.79,.43);
    for(let j=0;j<10;j++)knock(6.65+j*.053,331+j*51,.129);
    for(let j=0;j<6;j++){
      const a=11.25+1.8*(j+.5)/6;
      knock(a,642-j*57,.205);note(a,[79,76,74,72,69,64][j],.36,.064);
    }
    for(const a of [3.5,4,5.5,8,13.25,16,16.5,17,17.5])knock(a,249,.20);
  }else{
    ding(.34,1061,.146);knock(.32,517,.119);
    for(let i=0;i<8;i++){
      const a=2.5*i,root=[38,34,31,33][i%4];
      chord(a,[root,root+19,root+26,root+31],2.7,.115,.064);
      note(a+1.24,root+24,.51,.085);note(a+1.6,root+31,.55,.05);
    }
    for(const a of [3.47,7.19,8.05,10.72,12.04,14.41,16.11]){
      swish(a,.56,.46);
      for(let j=0;j<9;j++)knock(a+.12+j*.016,1573+random()*621,.05);
    }
    for(const a of [4.09,7.94,8.34,11.77,12.13,15.62,16.66]){knock(a,128,.31);knock(a+.026,407,.19)}
    ding(16.66,831,.086);
  }
  for(let i=0;i<pcm.length;i++)pcm[i]=.94*tanh(2.44*pcm[i])*min(1,i/(hz*.014),(pcm.length-i-1)/(hz*.72));
  return pcm;
}
if(typeof module!=='undefined')module.exports=compose;
