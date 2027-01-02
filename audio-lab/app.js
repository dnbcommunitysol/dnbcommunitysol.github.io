"use strict";
const $=id=>document.getElementById(id);
let english=true; const tr=(ru,en)=>english?en:ru;
let ctx,analyser,gain,buffer,source,playing=false,offset=0,started=0,looping=false,loadId=0,mode="bars",peaks=null;
let fft,raf=0,liveFilters=[],dryGain,wetGain,bypassed=false,exporting=false,transportEpoch=0;
const bands=[["low","lowshelf",80],["lowmid","peaking",250],["midEq","peaking",1000],["highmid","peaking",4000],["highEq","highshelf",10000],["boost","lowshelf",60]];
const instrumentPresets={
 kick:[[50,3],[250,-3],[3500,2]],snare:[[180,2],[500,-3],[5000,3]],
 sub:[[45,2],[150,-2],[400,-3]],reese:[[120,2],[300,-3],[1800,2]],
 neuro:[[180,2],[450,-3],[2500,3]],hat:[[250,-5],[3500,-2],[10000,2]],
 vocal:[[250,1],[3000,2],[12000,2]]
};
const zones=[
 ["Sub Bass",20,80,"Глубина и физическое ощущение баса.","Depth and physical low-end weight.","#9984ff"],
 ["Bass",80,200,"Мощность бочки и басовой линии.","Kick and bassline weight.","#6688ee"],
 ["Low Mid",200,2000,"Тембр и плотность; избыток может давать мутность.","Body and tone; excess may sound muddy.","#2de4d9"],
 ["High Mid",2000,4000,"Атака и разборчивость.","Attack and clarity.","#7bd998"],
 ["Presence",4000,6000,"Присутствие и чёткость.","Presence and definition.","#e5b05a"],
 ["Brilliance",6000,20000,"Блеск и воздух.","Brightness and air.","#dc87a8"]
];
let selectedInstrument=null,selectedGenre=null,selectedZone=0,curveDirty=true,curveContext=null;
function fxSettings(){
 const manual=bands.map(([id,type,freq])=>({type,freq,gain:Number($(id).value)}));
 const extra=instrumentPresets[selectedInstrument]||[[100,0],[1000,0],[5000,0]];
 return manual.concat(extra.map(([freq,gain])=>({type:"peaking",freq,gain})));
}
function makeFilters(context,values){return values.map(({type,freq,gain})=>{const f=context.createBiquadFilter();f.type=type;f.frequency.value=Math.min(freq,context.sampleRate*.45);f.Q.value=1;f.gain.value=gain;return f})}
function chain(first,filters,last){let node=first;for(const f of filters){node.connect(f);node=f}node.connect(last)}
function signed(v){return (v>0?"+":"")+v+" dB"}
function renderEqLabels(){
 const active=selectedInstrument&&instrumentPresets[selectedInstrument];
 $("presetDetail").textContent=active?active.map(([f,g])=>f+" Hz / "+signed(g)).join(" · ")+" · Q 1.0":tr("Выбери инструмент: стартовая точка, не универсальная коррекция.","Choose an instrument: a starting point, not a universal correction.");
 const z=zones[selectedZone];$("zoneDetail").textContent=z[0]+" · "+z[1]+"–"+z[2]+" Hz — "+tr(z[3],z[4]);
 $("eqMode").textContent=bypassed?tr("A · Оригинал (0 dB)","A · Original (0 dB)"):tr("B · Кривая фильтров","B · Filter response");
 $("spectrumSource").textContent=(bypassed?tr("A · Оригинал","A · Original"):tr("B · Обработанный сигнал","B · Processed signal"))+tr(" · До регулятора громкости · относительный уровень FFT"," · Pre-monitor volume · relative FFT level");
}
function applyFx(){
 const values=fxSettings();
 for(const [id] of bands){$(id+"Out").textContent=signed(Number($(id).value));}
 if(ctx&&liveFilters.length){values.forEach(({freq,gain},i)=>{const f=liveFilters[i];f.frequency.setTargetAtTime(Math.min(freq,ctx.sampleRate*.45),ctx.currentTime,.015);f.gain.setTargetAtTime(gain,ctx.currentTime,.015)});dryGain.gain.setTargetAtTime(bypassed?1:0,ctx.currentTime,.008);wetGain.gain.setTargetAtTime(bypassed?0:1,ctx.currentTime,.008);}
 $("compareA").setAttribute("aria-pressed",String(bypassed));$("compareB").setAttribute("aria-pressed",String(!bypassed));
 document.querySelectorAll(".instrument").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.instrument===selectedInstrument)));
 document.querySelectorAll(".preset").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.preset===selectedGenre)));
 document.querySelectorAll(".zone").forEach(b=>b.setAttribute("aria-pressed",String(Number(b.dataset.zone)===selectedZone)));
 curveDirty=true;renderEqLabels();
}
function resetManual(){for(const [id] of bands)$(id).value=0}
for(const [id] of bands)$(id).addEventListener("input",()=>{selectedGenre=null;bypassed=false;applyFx()});
$("compareA").onclick=()=>{bypassed=true;applyFx()};
$("compareB").onclick=()=>{bypassed=false;applyFx()};
$("resetFx").onclick=()=>{bypassed=false;selectedInstrument=null;selectedGenre=null;resetManual();applyFx()};
document.querySelectorAll(".instrument").forEach(b=>b.onclick=()=>{selectedInstrument=b.dataset.instrument;selectedGenre=null;bypassed=false;resetManual();applyFx()});
document.querySelectorAll(".zone").forEach(b=>b.onclick=()=>{selectedZone=Number(b.dataset.zone);applyFx()});
$("openFile").onclick=()=>$("file").click();

const maxBytes=50*1024*1024, maxSeconds=480;
const fmt=t=>{t=Math.max(0,Math.floor(t||0));return String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0")};
function message(str){$("message").textContent=str}
function init(){if(ctx)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error(tr("Web Audio не поддерживается","Web Audio unavailable"));ctx=new AC();analyser=ctx.createAnalyser();analyser.fftSize=8192;analyser.minDecibels=-90;analyser.maxDecibels=0;analyser.smoothingTimeConstant=.75;liveFilters=makeFilters(ctx,fxSettings());dryGain=ctx.createGain();wetGain=ctx.createGain();dryGain.gain.value=bypassed?1:0;wetGain.gain.value=bypassed?0:1;chain(liveFilters[0],liveFilters.slice(1),wetGain);dryGain.connect(analyser);wetGain.connect(analyser);curveDirty=true;gain=ctx.createGain();gain.gain.value=+$("vol").value/100;analyser.connect(gain);gain.connect(ctx.destination);fft=new Float32Array(analyser.frequencyBinCount)}
function position(){if(!buffer)return 0;let p=playing?offset+ctx.currentTime-started:offset;return looping?p%buffer.duration:Math.min(p,buffer.duration)}
function stopSource(){transportEpoch++;if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null}playing=false}
function updateButtons(){for(const id of ["play","stop","restart","loop","seek"])$(id).disabled=!buffer;$("export").disabled=!buffer||exporting;$("play").textContent=playing?"Ⅱ":"▶";$("play").setAttribute("aria-label",playing?tr("Пауза","Pause"):tr("Воспроизвести","Play"));$("loop").setAttribute("aria-pressed",String(looping));$("state").textContent=playing?tr("ВОСПРОИЗВЕДЕНИЕ","PLAYING"):buffer?tr("ГОТОВО","READY"):tr("ОЖИДАНИЕ","WAITING")}
async function play(){if(!buffer||playing)return;const epoch=++transportEpoch;try{init();await ctx.resume();if(!buffer||playing||epoch!==transportEpoch)return;if(offset>=buffer.duration-.015)offset=0;const s=ctx.createBufferSource();s.buffer=buffer;s.loop=looping;s.connect(liveFilters[0]);s.connect(dryGain);source=s;started=ctx.currentTime;playing=true;s.onended=()=>{if(source!==s)return;stopSource();offset=buffer.duration;updateButtons()};s.start(0,offset);updateButtons()}catch(e){stopSource();updateButtons();message(tr("Не удалось воспроизвести: ","Playback failed: ")+e.message)}}
function pause(){offset=position();stopSource();updateButtons()}
function seek(p){if(!buffer)return;const was=playing;stopSource();offset=Math.min(Math.max(0,p),buffer.duration);if(was&&offset<buffer.duration)play();updateButtons()}
$("play").onclick=()=>playing?pause():play();
$("restart").onclick=()=>seek(0);
$("stop").onclick=()=>{stopSource();offset=0;updateButtons()};
$("loop").onclick=()=>{const p=position();looping=!looping;if(source){source.loop=looping;offset=p;started=ctx.currentTime}updateButtons()};
$("vol").oninput=()=>{const v=+$("vol").value;$("volValue").textContent=v+"%";if(gain)gain.gain.setTargetAtTime(v/100,ctx.currentTime,.015)};
$("seek").oninput=()=>{if(buffer)seek(+$("seek").value/1000*buffer.duration)};
function measurePeaks(b){const n=1400,out=new Float32Array(n);let step=Math.max(1,Math.floor(b.length/n));for(let c=0;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++){let p=0;const start=Math.floor(i*d.length/n),end=Math.min(d.length,start+step);for(let j=start;j<end;j+=Math.max(1,Math.floor(step/100)))p=Math.max(p,Math.abs(d[j]));out[i]=Math.max(out[i],p)}}return out}
async function load(file){if(!file)return;if(file.size>maxBytes){message(tr("Файл больше 50 МБ. Выбери файл меньшего размера.","File exceeds 50 MB. Choose a smaller file."));return}const id=++loadId;clearAnalysis();stopSource();buffer=null;peaks=null;offset=0;updateButtons();$("empty").hidden=false;$("trackName").textContent=file.name;$("meta").textContent=tr("Декодирование на устройстве…","Decoding on device…");$("state").textContent=tr("ЗАГРУЗКА","LOADING");message(tr("Открываем файл…","Opening file…"));try{init();const raw=await file.arrayBuffer();if(id!==loadId)return;const decoded=await ctx.decodeAudioData(raw);if(id!==loadId)return;if(decoded.duration>maxSeconds||decoded.length*decoded.numberOfChannels>48000000)throw Error(tr("Максимум 8 минут и 48 млн аудиосэмплов","Maximum 8 minutes and 48 million samples"));if(decoded.numberOfChannels>2)throw Error(tr("Поддерживаются только mono и stereo","Only mono and stereo are supported"));if(!decoded.duration||!Number.isFinite(decoded.duration))throw Error(tr("Файл пуст","Empty file"));buffer=decoded;peaks=measurePeaks(decoded);runAnalysis(decoded,id);$("empty").hidden=true;$("meta").textContent=(file.size/1048576).toFixed(1)+tr(" МБ · "," MB · ")+(decoded.sampleRate/1000).toFixed(1)+" kHz · "+decoded.numberOfChannels+tr(" кан. · "," ch · ")+fmt(decoded.duration);for(let i=0;i<5;i++)$("time"+i).textContent=fmt(decoded.duration*i/4);message(tr("Готово. Нажми ▶ для воспроизведения.","Ready. Press ▶ to play."));updateButtons()}catch(e){if(id!==loadId)return;$("trackName").textContent=tr("Не удалось открыть аудио","Could not open audio");$("meta").textContent=tr("Выбери поддерживаемый аудиофайл","Choose a supported audio file");message(tr("Ошибка: ","Error: ")+e.message);updateButtons()}}
$("file").onchange=e=>{load(e.target.files[0]);e.target.value=""};
const drop=$("drop");drop.addEventListener("dragover",e=>{e.preventDefault();drop.classList.add("drag")});drop.addEventListener("dragleave",()=>drop.classList.remove("drag"));drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("drag");load(e.dataTransfer.files[0])});drop.onclick=e=>{if(!buffer){$("file").click();return}const r=drop.getBoundingClientRect();seek((e.clientX-r.left)/r.width*buffer.duration)};drop.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();if(!buffer)$("file").click();else playing?pause():play()}};
$("mode").onclick=()=>{mode=mode==="bars"?"line":"bars";$("mode").textContent=mode==="bars"?tr("Бары","Bars"):tr("Линия","Line")};
function canvas(id){const c=$(id),r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [c.getContext("2d"),w,h]}
function drawWave(p){const [g,w,h]=canvas("wave");g.clearRect(0,0,w,h);g.strokeStyle="#263443";g.lineWidth=1;g.beginPath();for(let x=0;x<=w;x+=w/8){g.moveTo(x,0);g.lineTo(x,h)}for(let y=h/4;y<h;y+=h/4){g.moveTo(0,y);g.lineTo(w,y)}g.stroke();if(!peaks)return;const n=Math.max(1,Math.min(700,Math.floor(w/3))),played=p/buffer.duration*w;for(let i=0;i<n;i++){const idx=Math.floor(i/n*peaks.length),a=Math.max(1,peaks[idx]*h*.44);let x=i/n*w;g.fillStyle=x<=played?"#2de4d9":"#527c93";g.fillRect(x,h/2-a,Math.max(1,w/n*.62),a*2)}g.strokeStyle="#f1fbff";g.lineWidth=2;g.beginPath();g.moveTo(played,0);g.lineTo(played,h);g.stroke()}
function formatHz(f){return f>=1000?(f/1000)+"k":String(f)}
function logX(f,max,left,width){return left+Math.log(f/20)/Math.log(max/20)*width}
function drawEq(){
 const c=$("eqCurve"),oldW=c.width,oldH=c.height,[g,w,h]=canvas("eqCurve");
 if(!curveDirty&&w===oldW&&h===oldH)return;
 curveDirty=false;g.clearRect(0,0,w,h);
 const d=Math.min(devicePixelRatio||1,2),left=34*d,right=12*d,top=10*d,bottom=22*d,pw=Math.max(1,w-left-right),ph=Math.max(1,h-top-bottom);
 const sr=ctx?.sampleRate||48000,max=Math.min(20000,sr/2),z=zones[selectedZone];
 const xx=f=>logX(f,max,left,pw);
 if(z[1]<max){g.globalAlpha=.17;g.fillStyle=z[5];g.fillRect(xx(z[1]),top,Math.max(0,xx(Math.min(max,z[2]))-xx(z[1])),ph);g.globalAlpha=1}
 let response=new Float32Array(200);
 if(!bypassed){
  try{
   const OC=window.OfflineAudioContext||window.webkitOfflineAudioContext;
   if(!ctx&&OC&&!curveContext)curveContext=new OC(1,1,48000);
   const context=ctx||curveContext;
   if(!context)throw Error("Web Audio unavailable");
   if(context){
    const freq=Float32Array.from(response,(_,i)=>20*Math.pow(max/20,i/(response.length-1)));
    const mag=new Float32Array(freq.length),phase=new Float32Array(freq.length);
    for(const f of makeFilters(context,fxSettings())){f.getFrequencyResponse(freq,mag,phase);for(let i=0;i<mag.length;i++)response[i]+=Number.isFinite(mag[i])?20*Math.log10(Math.max(1e-8,mag[i])):0}
   }
  }catch{g.fillStyle="#9ba9bc";g.font=(12*d)+"px system-ui";g.fillText(tr("Кривая недоступна","Response unavailable"),left,top+14*d);return}
 }
 let maxAbs=Math.max(12,...Array.from(response,Math.abs));const range=Math.ceil(maxAbs/6)*6,yy=v=>top+ph*(1-v/range)/2;
 g.font=(10*d)+"px system-ui";g.textBaseline="middle";
 for(let i=-2;i<=2;i++){let v=i*range/2,y=yy(v);g.strokeStyle=i===0?"#64798b":"#263443";g.beginPath();g.moveTo(left,y);g.lineTo(w-right,y);g.stroke();g.fillStyle="#9ba9bc";g.textAlign="right";g.fillText((v>0?"+":"")+v,left-4*d,y)}
 g.textBaseline="top";for(const f of [20,100,1000,10000,20000].filter(f=>f<=max)){const x=xx(f);g.strokeStyle="#263443";g.beginPath();g.moveTo(x,top);g.lineTo(x,top+ph);g.stroke();g.fillStyle="#9ba9bc";g.textAlign=f===20?"left":f===20000?"right":"center";g.fillText(formatHz(f),x,top+ph+5*d)}
 g.beginPath();g.lineWidth=2*d;g.strokeStyle=bypassed?"#9ba9bc":"#2de4d9";response.forEach((v,i)=>{const x=left+pw*i/(response.length-1),y=yy(v);i?g.lineTo(x,y):g.moveTo(x,y)});g.stroke();
}
function dbRange(lo,hi){if(!playing||!fft)return -90;const bin=ctx.sampleRate/analyser.fftSize;if(lo>=ctx.sampleRate/2)return -90;let a=Math.max(1,Math.ceil(lo/bin)),b=Math.min(fft.length,Math.max(a+1,Math.ceil(hi/bin))),s=0,n=0;for(let i=a;i<b;i++){s+=Number.isFinite(fft[i])?Math.pow(10,fft[i]/10):0;n++}return n?Math.max(-90,10*Math.log10(s/n||1e-9)):-90}
function drawSpectrum(){
 const [g,w,h]=canvas("spectrum"),d=Math.min(devicePixelRatio||1,2),plot=Math.max(1,h-18*d),max=ctx?Math.min(20000,ctx.sampleRate/2):20000,ratio=max/20;
 g.clearRect(0,0,w,h);g.strokeStyle="#263443";g.lineWidth=1;g.beginPath();for(let i=0;i<4;i++){let y=i*(plot-1)/3;g.moveTo(0,y);g.lineTo(w,y)}
 const ticks=[20,100,1000,10000,20000].filter(f=>f<=max);
 for(const f of ticks){let x=logX(f,max,0,w);g.moveTo(x,0);g.lineTo(x,plot)}g.stroke();
 if(playing&&fft)analyser.getFloatFrequencyData(fft);
 const n=64,grad=g.createLinearGradient(0,plot,0,0);grad.addColorStop(0,"#226f9b");grad.addColorStop(.55,"#26ddd6");grad.addColorStop(1,"#a18aff");g.fillStyle=grad;g.strokeStyle="#2de4d9";g.lineWidth=2*d;g.beginPath();
 for(let i=0;i<n;i++){let a=20*Math.pow(ratio,i/n),b=20*Math.pow(ratio,(i+1)/n),v=Math.min(1,Math.max(0,(dbRange(a,b)+90)/90)),x=(i+.5)*w/n,y=plot-2-v*(plot-4);if(mode==="bars")g.fillRect(x-w/n*.34,y,w/n*.68,Math.max(2,plot-y));else if(i===0)g.moveTo(x,y);else g.lineTo(x,y)}if(mode==="line")g.stroke();
 g.font=(10*d)+"px system-ui";g.textBaseline="top";g.fillStyle="#9ba9bc";for(const f of ticks){g.textAlign=f===20?"left":f===20000?"right":"center";g.fillText(formatHz(f),logX(f,max,0,w),plot+4*d)}
 for(const [id,a,b] of [["sub",20,60],["bass",60,250],["mid",250,4000],["high",4000,20000]]){const db=dbRange(a,b);$(id).value=Math.min(100,Math.max(0,(db+90)/90*100));$(id+"Val").textContent=playing?Math.round(db)+" dB":"—"}
}
let previous=0;function frame(ts){raf=requestAnimationFrame(frame);if(ts-previous<40)return;previous=ts;const p=position();$("current").textContent=fmt(p);$("duration").textContent=fmt(buffer?.duration);$("seek").value=buffer?Math.round(p/buffer.duration*1000):0;drawWave(p);drawSpectrum();drawEq()}updateButtons();raf=requestAnimationFrame(frame);
window.addEventListener("pagehide",()=>{stopSource();updateButtons()});
function encodeWav(b){
 const channels=b.numberOfChannels,frames=b.length,rate=b.sampleRate,arrays=Array.from({length:channels},(_,i)=>b.getChannelData(i));
 let peak=0;for(const a of arrays)for(let i=0;i<frames;i++)if(Number.isFinite(a[i]))peak=Math.max(peak,Math.abs(a[i]));
 const scale=peak>1?0.98/peak:1;const bytes=frames*channels*2,ab=new ArrayBuffer(44+bytes),v=new DataView(ab);
 const str=(at,word)=>{for(let i=0;i<word.length;i++)v.setUint8(at+i,word.charCodeAt(i))};
 str(0,"RIFF");v.setUint32(4,36+bytes,true);str(8,"WAVE");str(12,"fmt ");v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,channels,true);v.setUint32(24,rate,true);v.setUint32(28,rate*channels*2,true);v.setUint16(32,channels*2,true);v.setUint16(34,16,true);str(36,"data");v.setUint32(40,bytes,true);
 let pos=44;for(let i=0;i<frames;i++)for(let c=0;c<channels;c++){let a=arrays[c][i]*scale;if(!Number.isFinite(a))a=0;a=Math.max(-1,Math.min(1,a));v.setInt16(pos,Math.round(a*(a<0?32768:32767)),true);pos+=2}
 return {blob:new Blob([ab],{type:"audio/wav"}),scale};
}
$("export").onclick=async()=>{
 if(!buffer||exporting)return;const b=buffer,settings=bypassed?[]:fxSettings(),name=$("trackName").textContent.replace(/\.[^.]+$/,"").replace(/[^\p{L}\p{N} _.-]/gu,"_").slice(0,100)||"audio";
 exporting=true;updateButtons();$("exportStatus").textContent=tr("Локальный рендеринг WAV…","Rendering WAV locally…");
 try{
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error(tr("OfflineAudioContext недоступен в этом браузере","OfflineAudioContext unavailable in this browser"));
  const offline=new Offline(b.numberOfChannels,b.length,b.sampleRate),src=offline.createBufferSource();src.buffer=b;chain(src,makeFilters(offline,settings),offline.destination);src.start();
  const result=await offline.startRendering(),{blob,scale}=encodeWav(result);
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name+"-DNB-Lab.wav";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  $("exportStatus").textContent=tr("WAV готов · ","WAV ready · ")+(blob.size/1048576).toFixed(1)+tr(" МБ"," MB")+(scale<1?tr(" · Пик скорректирован для защиты от клиппинга."," · Peak reduced to prevent clipping."):".");
 }catch(e){$("exportStatus").textContent=tr("Ошибка экспорта: ","Export error: ")+e.message}finally{exporting=false;updateButtons()}
};


const translations={
"Жанровые пресеты":"Genre presets","Пресеты инструментов":"Instrument presets",
"Ручная настройка · снижайте громкость при сильном усилении. A/B не выравнивает громкость.":"Manual EQ · reduce monitor volume for strong boosts. A/B is not loudness matched.",
"Локальная обработка звука, эквалайзер и спектральный анализ.":"Local audio editing, equalizer and spectrum analysis.",
"＋   Открыть аудио":"＋ Open audio","Нет аудиофайла":"No audio loaded",
"WAV, MP3 и другие форматы браузера · до 50 МБ, 8 минут":"WAV, MP3 and browser-supported formats · up to 50 MB, 8 minutes",
"Перетащи аудиофайл сюда":"Drop audio here","или нажми «Открыть аудио»":"or press Open audio",
"Громкость":"Volume","Автоматический анализ при загрузке · приблизительная оценка":"Automatic on load · approximate estimates",
"Повторить анализ":"Analyze again","KEY / ТОНАЛЬНОСТЬ":"KEY",
"Настрой звук в реальном времени и сравни A/B.":"Adjust the sound live and compare A/B.",
"Сброс":"Reset","Скачать WAV":"Download WAV",
"PCM 16-bit · исходная частота декодирования · mono/stereo. Экспортируется выбранный режим A/B. Громкость прослушивания не меняет экспорт. При перегрузке автоматически снижается пик.":"PCM 16-bit · decoded sample rate · mono/stereo. Exports the selected A/B mode. Monitor volume does not affect export. Peaks are reduced if needed.",
"Файлы остаются на устройстве · Без кошелька · Без внешних библиотек":"Files stay on your device · No wallet · No external libraries"
};
const staticNodes=[];
const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode,v=n.nodeValue.trim();if(translations[v])staticNodes.push([n,v,translations[v]])}
function localize(){document.documentElement.lang=english?"en":"ru";for(const [n,ru,en] of staticNodes){if(n.nodeValue.trim()===ru||n.nodeValue.trim()===en)n.nodeValue=english?en:ru} $("lang").textContent=english?"RU":"EN";$("mode").textContent=mode==="bars"?tr("Бары","Bars"):tr("Линия","Line");updateButtons();renderAnalysis();renderEqLabels();}
$("lang").onclick=()=>{english=!english;localize()};
const presets={neuro:[3,-2,-1,2,1,3],dark:[4,1,-2,2,-1,4],jungle:[2,-1,0,3,2,1],liquid:[1,-1,0,1,2,1]};
document.querySelectorAll(".preset").forEach(btn=>btn.onclick=()=>{bypassed=false;selectedInstrument=null;selectedGenre=btn.dataset.preset;const values=presets[btn.dataset.preset];bands.forEach(([id],i)=>$(id).value=values[i]);applyFx()});
let analysisResult=null,analysisBusy=false,analysisEpoch=0,analysisError=false;
function clearAnalysis(){analysisEpoch++;analysisResult=null;analysisBusy=false;analysisError=false;renderAnalysis()}
function renderAnalysis(){
 $("analyzeAgain").disabled=!buffer||analysisBusy;
 $("bpmResult").textContent=analysisResult?.bpm??"—";
 $("keyResult").textContent=analysisResult?.key??"—";
 $("bpmAlternate").textContent=analysisResult?.alt?tr("Альтернатива: ","Alternative: ")+analysisResult.alt:"";
 $("keyAlternate").textContent=analysisResult?.keyAlt?tr("Возможна: ","Possible: ")+analysisResult.keyAlt:"";
 $("analysisStatus").textContent=analysisBusy?tr("Анализируем звук на устройстве…","Analyzing audio on your device…"):analysisError?tr("Анализ не удался.","Analysis failed."):analysisResult?tr("Оценка по центральному фрагменту: ","Estimate from middle excerpt: ")+Math.round(analysisResult.secs)+tr(" с. Не результат профессиональной разметки."," s. Not verified beat/key metadata."):"";
}
async function runAnalysis(b,id){const epoch=++analysisEpoch;analysisBusy=true;analysisResult=null;analysisError=false;renderAnalysis();try{const r=await DNBAnalysis.analyze(b,()=>id===loadId&&epoch===analysisEpoch);if(id!==loadId||epoch!==analysisEpoch)return;analysisResult=r}catch(e){if(id===loadId&&epoch===analysisEpoch)analysisError=true}finally{if(id===loadId&&epoch===analysisEpoch){analysisBusy=false;renderAnalysis()}}}
$("analyzeAgain").onclick=()=>{if(buffer)runAnalysis(buffer,loadId)};
localize();
applyFx();
