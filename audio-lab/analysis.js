"use strict";
const DNBAnalysis=(()=>{
const N=2048, rate=11025, hop=256, names=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
function fft(re,im){const n=re.length;for(let i=1,j=0;i<n;i++){let b=n>>1;for(;j&b;b>>=1)j^=b;j^=b;if(i<j){[re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]}}for(let len=2;len<=n;len*=2){const a=-2*Math.PI/len,cr=Math.cos(a),ci=Math.sin(a);for(let i=0;i<n;i+=len){let r=1,s=0;for(let j=0;j<len/2;j++){let k=i+j,l=k+len/2,x=re[l]*r-im[l]*s,y=re[l]*s+im[l]*r;re[l]=re[k]-x;im[l]=im[k]-y;re[k]+=x;im[k]+=y;const u=r*cr-s*ci;s=r*ci+s*cr;r=u}}}}
function corr(a,b){let ma=a.reduce((s,x)=>s+x,0)/a.length,mb=b.reduce((s,x)=>s+x,0)/b.length,ab=0,aa=0,bb=0;for(let i=0;i<a.length;i++){let x=a[i]-ma,y=b[i]-mb;ab+=x*y;aa+=x*x;bb+=y*y}return ab/Math.sqrt(aa*bb||1)}
async function analyze(b,alive=()=>true,pause=()=>new Promise(r=>setTimeout(r,0))){
 const secs=Math.min(48,b.duration),start=Math.max(0,(b.duration-secs)/2),len=Math.floor(secs*rate);
 if(len<rate*4)return {bpm:null,key:null,secs};
 const data=new Float32Array(len),channels=Array.from({length:b.numberOfChannels},(_,c)=>b.getChannelData(c));
 const ratio=b.sampleRate/rate; let power=0;
 for(let i=0;i<len;i++){let j=Math.floor((start*b.sampleRate)+i*ratio),v=0,n=0;for(const c of channels){for(let k=0;k<Math.max(1,Math.floor(ratio))&&j+k<c.length;k++){v+=c[j+k];n++}}data[i]=v/(n||1);power+=data[i]*data[i]}
 if(power/len<1e-8)return {bpm:null,key:null,secs};
 const re=new Float64Array(N),im=new Float64Array(N),last=new Float64Array(N/2),mag=new Float64Array(N/2),win=Float64Array.from({length:N},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(N-1))),flux=[],chroma=Array(12).fill(0);
 let frame=0;for(let pos=0;pos+N<=len;pos+=hop,frame++){
  if(frame%64===0){await pause();if(!alive())return null}
  for(let i=0;i<N;i++){re[i]=data[pos+i]*win[i];im[i]=0}fft(re,im);let f=0,max=0;
  for(let k=1;k<N/2;k++){const m=Math.hypot(re[k],im[k]);mag[k]=m;max=Math.max(max,m);let v=Math.log1p(m);if(k>3&&k<650)f+=Math.max(0,v-last[k]);last[k]=v}
  flux.push(f);
  if(frame%4===0&&max>.001)for(let k=10;k<Math.min(600,N/2-1);k++){const m=mag[k];if(m<max*.08||m<=mag[k-1]||m<mag[k+1])continue;let d=.5*(mag[k-1]-mag[k+1])/(mag[k-1]-2*m+mag[k+1]||1),freq=(k+Math.max(-.5,Math.min(.5,d)))*rate/N,midi=69+12*Math.log2(freq/440),idx=((Math.round(midi)%12)+12)%12;chroma[idx]+=Math.sqrt(m)*Math.max(0,1-Math.abs(midi-Math.round(midi))*2)}
 }
 const mean=flux.reduce((s,x)=>s+x,0)/flux.length,env=flux.map(x=>Math.max(0,x-mean*.8));env[0]=0;
 const peaks=[];for(let lag=Math.ceil(rate/hop*60/205);lag<=Math.floor(rate/hop*60/60);lag++){
 let xy=0,xx=0,yy=0;for(let i=lag;i<env.length;i++){let a=env[i],c=env[i-lag];xy+=a*c;xx+=a*a;yy+=c*c}
 let raw=xy/Math.sqrt(xx*yy||1),bpm=60*rate/hop/lag;peaks.push({lag,bpm,raw,score:raw*(bpm>=150&&bpm<=190?1.12:1)})
 }
 const local=peaks.filter((p,i)=>p.raw>=(peaks[i-1]?.raw??0)&&p.raw>=(peaks[i+1]?.raw??0)).sort((a,b)=>b.score-a.score);let best=local[0],bpm=null,alt=null;
 if(best&&best.raw>.12){let i=peaks.indexOf(best),a=peaks[i-1]?.raw??best.raw,c=peaks[i+1]?.raw??best.raw,d=.5*(a-c)/(a-2*best.raw+c||1);bpm=Math.round(60*rate/hop/(best.lag+Math.max(-.5,Math.min(.5,d))));alt=bpm>=140?Math.round(bpm/2):bpm<=100?bpm*2:null}
 const major=[6.35,2.23,3.48,2.33,4.38,4.09,2.52,5.19,2.39,3.66,2.29,2.88],minor=[6.33,2.68,3.52,5.38,2.60,3.53,2.54,4.75,3.98,2.69,3.34,3.17],scores=[];
 for(let root=0;root<12;root++)for(const [mode,profile] of [["major",major],["minor",minor]])scores.push({name:names[root]+" "+mode,score:corr(chroma,Array.from({length:12},(_,i)=>profile[(i-root+12)%12]))});
 scores.sort((a,b)=>b.score-a.score);const total=chroma.reduce((a,b)=>a+b,0),classes=chroma.filter(x=>x>total*.08).length,key=classes>=3&&scores[0].score>.35?scores[0].name:null;
 return {bpm,alt,key,keyAlt:key?scores[1].name:null,secs};
}
return {analyze};
})();
