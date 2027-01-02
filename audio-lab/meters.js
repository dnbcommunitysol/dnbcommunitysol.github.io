"use strict";
// Original DNB mono/stereo file meter. ITU-R BS.1770 K weighting and gated energy.
const DNBMeters=(()=>{
 const db=e=>e>0?-0.691+10*Math.log10(e):-Infinity;
 const peakDb=p=>p>0?20*Math.log10(p):-Infinity;
 function coefficients(rate,shelf){
  const k=Math.tan(Math.PI*(shelf?1681.974450955533:38.13547087602444)/rate);
  const q=shelf?.7071752369554196:.5003270373238773, a=1+k/q+k*k;
  let b;
  if(shelf){const h=10**(3.999843853973347/20), m=h**.4996667741545416;
   b=[(h+m*k/q+k*k)/a,2*(k*k-h)/a,(h-m*k/q+k*k)/a];
  }else b=[1,-2,1];
  return [...b,2*(k*k-1)/a,(1-k/q+k*k)/a];
 }
 function filter(c){let z1=0,z2=0;return x=>{const y=c[0]*x+z1;z1=c[1]*x-c[3]*y+z2;z2=c[2]*x-c[4]*y;return y}}
 function gated(blocks){
  const a=blocks.filter(e=>db(e)>-70);
  if(!a.length)return -Infinity;
  const gate=db(a.reduce((s,e)=>s+e,0)/a.length)-10;
  const b=a.filter(e=>db(e)>gate);
  return b.length?db(b.reduce((s,e)=>s+e,0)/b.length):-Infinity;
 }
 async function measure(b,alive=()=>true,progress=()=>{},pause=()=>new Promise(r=>setTimeout(r,0))){
  const n=b.numberOfChannels,rate=b.sampleRate,step=Math.round(rate/10);
  if(n<1||n>2||!Number.isFinite(rate)||rate<8000||rate>192000||!b.length)throw Error("Unsupported PCM");
  const data=Array.from({length:n},(_,i)=>b.getChannelData(i));
  const filters=data.map(()=>[filter(coefficients(rate,true)),filter(coefficients(rate,false))]);
  const energies=[],m=[],s=[],blocks=[];let peak=0, sum=0,count=0, deadline=performance.now()+8;
  for(let i=0;i<b.length;i++){
   for(let c=0;c<n;c++){let x=data[c][i];if(!Number.isFinite(x))x=0;peak=Math.max(peak,Math.abs(x));const y=filters[c][1](filters[c][0](x));sum+=y*y;}
   if(++count===step){
    energies.push(sum/step);sum=0;count=0;
    const j=energies.length; if(j>=4){let z=0;for(let k=j-4;k<j;k++)z+=energies[k];blocks.push(z/4);m.push(db(z/4));} else m.push(null);
    if(j>=30){let z=0;for(let k=j-30;k<j;k++)z+=energies[k];s.push(db(z/30));}else s.push(null);
   }
   if((i&2047)===0&&performance.now()>deadline){progress(i/b.length);await pause();if(!alive())return null;deadline=performance.now()+8;}
  }
  if(!alive())return null;progress(1);
  return {integrated:gated(blocks),peak:peakDb(peak),m,s,step:step/rate};
 }
 function stereo(l,r){
  let ll=0,rr=0,lr=0,pl=0,pr=0;const n=Math.min(l.length,r.length);
  for(let i=0;i<n;i++){const a=l[i],b=r[i];ll+=a*a;rr+=b*b;lr+=a*b;pl=Math.max(pl,Math.abs(a));pr=Math.max(pr,Math.abs(b));}
  return {correlation:ll>1e-10&&rr>1e-10?Math.max(-1,Math.min(1,lr/Math.sqrt(ll*rr))):null,
   left:peakDb(pl),right:peakDb(pr),rmsL:peakDb(Math.sqrt(ll/n)),rmsR:peakDb(Math.sqrt(rr/n))};
 }
 return {measure,stereo,gated,db};
})();
if(typeof module!=="undefined")module.exports=DNBMeters;
