"use strict";
// Read-only monitoring taps: the audio output route is not modified.
const DNBAnalysisLab=(()=>{
 const el=id=>document.getElementById(id);
 let nodes=[],lowNodes=[],samples=[],lowSamples=[],freq=[],context,channels=0;
 let history=document.createElement("canvas"),hg=history.getContext("2d"),lastTime=null,wasPlaying=false;
 history.width=512;history.height=144;
 let raw=null,processed=null,epoch=0,busy=false,rendering=false,progress=0,status="idle",selected="original",lastPos=0;
 const t=(ru,en)=>document.documentElement.lang==="ru"?ru:en;
 const val=(v,unit="")=>v==null?"—":Number.isFinite(v)?v.toFixed(1)+unit:"−∞"+unit;
 const colors=[[9,12,18],[35,33,66],[78,57,132],[35,117,166],[45,228,217],[236,251,255]];
 function color(db){const v=Math.max(0,Math.min(1,(db+90)/90))*5,i=Math.min(4,Math.floor(v)),f=v-i;return "rgb("+colors[i].map((x,j)=>Math.round(x+(colors[i+1][j]-x)*f)).join(",")+")"}
 function resetLive(){hg.fillStyle="#090c12";hg.fillRect(0,0,512,144);lastTime=null;wasPlaying=false;drawHistory();}
 function setup(ctx,tap){
  context=ctx;
  const max=Math.min(20000,ctx.sampleRate/2);
  for(const [id,p] of [["specTop",1],["specQ1",.75],["specQ2",.5],["specQ3",.25]]){const f=20*(max/20)**p;el(id).textContent=f>=1000?(f/1000).toFixed(f>=10000?0:2)+"k":Math.round(f);}
  const spl=ctx.createChannelSplitter(2);tap.connect(spl);
  for(let c=0;c<2;c++){
   const a=ctx.createAnalyser();a.fftSize=8192;a.smoothingTimeConstant=0;spl.connect(a,c);
   nodes.push(a);samples.push(new Float32Array(a.fftSize));freq.push(new Float32Array(a.frequencyBinCount));
   const hi=ctx.createBiquadFilter(),lo=ctx.createBiquadFilter(),low=ctx.createAnalyser();
   hi.type="highpass";hi.frequency.value=20;lo.type="lowpass";lo.frequency.value=120;hi.Q.value=lo.Q.value=.707;low.fftSize=8192;
   spl.connect(hi,c);hi.connect(lo);lo.connect(low);lowNodes.push(low);lowSamples.push(new Float32Array(low.fftSize));
  }
 }
 function paintCanvas(id){const c=el(id),r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [c.getContext("2d"),w,h]}
 function drawHistory(){const [g,w,h]=paintCanvas("sonogram");g.imageSmoothingEnabled=false;g.drawImage(history,0,0,w,h);}
 function live(playing,p){
  if(document.hidden)return;
  if(playing&&nodes.length){
   if(lastTime!==null&&(p<lastTime-.01||p-lastTime>.3))resetLive();
   if(lastTime===null||p-lastTime>=.035){
    const shift=lastTime===null?1:Math.min(8,Math.max(1,Math.round((p-lastTime)/.04)));
    for(let i=0;i<channels;i++){nodes[i].getFloatFrequencyData(freq[i]);nodes[i].getFloatTimeDomainData(samples[i]);lowNodes[i].getFloatTimeDomainData(lowSamples[i]);}
    hg.drawImage(history,shift,0,512-shift,144,0,0,512-shift,144);
    const top=Math.min(20000,context.sampleRate/2),bin=context.sampleRate/8192;
    for(let y=0;y<144;y++){
     const lo=20*(top/20)**((143-y)/144),hi=20*(top/20)**((144-y)/144);
     const a=Math.max(1,Math.floor(lo/bin)),b=Math.min(freq[0].length,Math.max(a+1,Math.ceil(hi/bin)));
     let power=0;for(let k=a;k<b;k++){let sum=0;for(let c=0;c<channels;c++)sum+=10**(freq[c][k]/10);power=Math.max(power,sum/channels);}
     hg.fillStyle=color(power>0?10*Math.log10(power):-90);hg.fillRect(512-shift,y,shift,1);
    }
    lastTime=p;drawHistory();drawStereo(true);
   }
  }else if(wasPlaying){drawStereo(false);}
  wasPlaying=playing;lastPos=p;renderValues();
 }
 function drawStereo(active){
  const [g,w,h]=paintCanvas("vectorscope");g.clearRect(0,0,w,h);const x=w/2,y=h/2,r=Math.min(w,h)*.43;
  g.strokeStyle="#334255";g.lineWidth=1;g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.moveTo(x-r,y);g.lineTo(x+r,y);g.moveTo(x,y-r);g.lineTo(x,y+r);g.moveTo(x-r*.707,y-r*.707);g.lineTo(x+r*.707,y+r*.707);g.moveTo(x-r*.707,y+r*.707);g.lineTo(x+r*.707,y-r*.707);g.stroke();
  if(!active||!channels){for(const id of ["corr","lowCorr","leftPeak","rightPeak"])el(id).textContent="—";return;}
  const l=samples[0],rt=channels===1?l:samples[1];const sr=DNBMeters.stereo(l,rt);
  const lr=channels===2?DNBMeters.stereo(lowSamples[0],lowSamples[1]).correlation:null;
  g.fillStyle="#2de4d9";for(let i=0;i<l.length;i+=8){const a=Math.max(-1,Math.min(1,(l[i]-rt[i])/Math.SQRT2)),b=Math.max(-1,Math.min(1,(l[i]+rt[i])/Math.SQRT2));g.fillRect(x+r*a,y-r*b,1.5,1.5);}
  el("corr").textContent=channels===1?"MONO":sr.correlation==null?"—":sr.correlation.toFixed(2);
  el("lowCorr").textContent=channels===1?"MONO":lr==null?"—":lr.toFixed(2);
  el("leftPeak").textContent=val(sr.left," dBFS");el("rightPeak").textContent=channels===1?"—":val(sr.right," dBFS");
 }
 function renderValues(){
  const result=selected==="original"?raw:processed;
  const j=result?Math.min(result.m.length-1,Math.floor(lastPos/result.step+1e-7)-1):-1;
  el("lufsI").textContent=val(result?.integrated);el("lufsM").textContent=val(result?.m[j]);el("lufsS").textContent=val(result?.s[j]);el("samplePeak").textContent=val(result?.peak," dBFS");
  el("originalMeasure").setAttribute("aria-pressed",String(selected==="original"));
  el("processedMeasure").setAttribute("aria-pressed",String(selected==="processed"));
  el("measureProcessed").disabled=!channels||busy||rendering||exporting||!buffer||buffer.length*buffer.numberOfChannels>24000000;
  el("processedMeasure").disabled=!processed;
  el("loudProgress").value=progress;
  const message=status==="raw"?t("Анализ исходного файла…","Analyzing original file…"):status==="processed"?t("Обработка и анализ EQ…","Rendering and measuring EQ…"):status==="error"?t("Анализ не удался.","Measurement failed."):status==="stale"?t("EQ изменён. Повтори анализ обработки.","EQ changed. Measure processed again."):raw?t("Анализ файла завершён · измеритель beta","File measurement complete · beta meter"):t("Открой аудиофайл для анализа.","Open an audio file to begin.");if(el("loudStatus").textContent!==message)el("loudStatus").textContent=message;
 }
 function clear(){epoch++;raw=null;processed=null;busy=false;progress=0;channels=0;selected="original";status="idle";lastPos=0;resetLive();drawStereo(false);renderValues();}
 async function analyze(b){const e=++epoch;channels=b.numberOfChannels;busy=true;status="raw";progress=0;renderValues();
  try{const r=await DNBMeters.measure(b,()=>epoch===e,p=>{if(epoch===e){progress=p;renderValues();}});if(epoch===e&&r){raw=r;status="ready";}}
  catch{if(epoch===e)status="error";}finally{if(epoch===e){busy=false;renderValues();}}
 }
 function invalidate(){if(processed||rendering){epoch+=rendering?1:0;processed=null;selected="original";status="stale";renderValues();}}
 async function analyzeProcessed(){
  if(!buffer||busy||rendering||exporting||buffer.length*buffer.numberOfChannels>24000000)return;
  const b=buffer,e=++epoch,settings=fxSettings();rendering=true;busy=true;progress=0;status="processed";renderValues();updateButtons();
  try{const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error("OfflineAudioContext");const off=new Offline(b.numberOfChannels,b.length,b.sampleRate),src=off.createBufferSource();src.buffer=b;chain(src,makeFilters(off,settings),off.destination);src.start();const rendered=await off.startRendering();if(e!==epoch)return;
   const result=await DNBMeters.measure(rendered,()=>e===epoch,p=>{if(e===epoch){progress=p;renderValues();}});if(e===epoch&&result){processed=result;selected="processed";status="ready";}
  }catch{if(e===epoch)status="error";}finally{rendering=false;busy=false;renderValues();updateButtons();}
 }
 function bind(){el("originalMeasure").onclick=()=>{selected="original";renderValues()};el("processedMeasure").onclick=()=>{if(processed){selected="processed";renderValues()}};el("measureProcessed").onclick=analyzeProcessed;el("clearSonogram").onclick=resetLive;resetLive();drawStereo(false);renderValues();}
 return {setup,live,clear,analyze,invalidate,bind,renderValues,resetLive,isRendering:()=>rendering};
})();
