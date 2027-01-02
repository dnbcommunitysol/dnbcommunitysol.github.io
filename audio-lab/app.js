"use strict";
const $=id=>document.getElementById(id);
let english=true; const tr=(ru,en)=>english?en:ru;
let ctx,analyser,gain,buffer,source,playing=false,offset=0,started=0,looping=false,loadId=0,mode="bars",peaks=null;
let fft,raf=0,liveFilters=[],bypassed=false,exporting=false,transportEpoch=0;
const bands=[["low","lowshelf",80],["lowmid","peaking",250],["midEq","peaking",1000],["highmid","peaking",4000],["highEq","highshelf",10000],["boost","lowshelf",60]];
function fxSettings(){return bands.map(([id])=>bypassed?0:Number($(id).value))}
function makeFilters(context,values){return bands.map(([id,type,freq],i)=>{const f=context.createBiquadFilter();f.type=type;f.frequency.value=Math.min(freq,context.sampleRate*.45);f.Q.value=1;f.gain.value=values[i];return f})}
function chain(first,filters,last){let node=first;for(const f of filters){node.connect(f);node=f}node.connect(last)}
function applyFx(){const values=fxSettings();for(let i=0;i<bands.length;i++){const id=bands[i][0],v=Number($(id).value);$(id+"Out").textContent=(v>0?"+":"")+v+" dB";$(id).disabled=bypassed;if(liveFilters[i])liveFilters[i].gain.setTargetAtTime(values[i],ctx.currentTime,.015)}$("bypass").setAttribute("aria-pressed",String(bypassed));DNBAnalysisLab.invalidate()}
for(const [id] of bands)$(id).addEventListener("input",applyFx);
$("bypass").onclick=()=>{bypassed=!bypassed;applyFx()};
$("resetFx").onclick=()=>{bypassed=false;for(const [id] of bands)$(id).value=0;applyFx()};
$("openFile").onclick=()=>$("file").click();

const maxBytes=50*1024*1024, maxSeconds=480;
const fmt=t=>{t=Math.max(0,Math.floor(t||0));return String(Math.floor(t/60)).padStart(2,"0")+":"+String(t%60).padStart(2,"0")};
function message(str){$("message").textContent=str}
function init(){if(ctx)return;const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error(tr("Web Audio не поддерживается","Web Audio unavailable"));ctx=new AC();analyser=ctx.createAnalyser();analyser.fftSize=8192;analyser.minDecibels=-90;analyser.maxDecibels=0;analyser.smoothingTimeConstant=.75;liveFilters=makeFilters(ctx,fxSettings());chain(liveFilters[0],liveFilters.slice(1),analyser);gain=ctx.createGain();gain.gain.value=+$("vol").value/100;analyser.connect(gain);gain.connect(ctx.destination);fft=new Float32Array(analyser.frequencyBinCount);DNBAnalysisLab.setup(ctx,analyser)}
function position(){if(!buffer)return 0;let p=playing?offset+ctx.currentTime-started:offset;return looping?p%buffer.duration:Math.min(p,buffer.duration)}
function stopSource(){transportEpoch++;if(source){source.onended=null;try{source.stop()}catch{}source.disconnect();source=null}playing=false}
function updateButtons(){for(const id of ["play","stop","restart","loop","seek"])$(id).disabled=!buffer;$("export").disabled=!buffer||exporting||DNBAnalysisLab.isRendering();$("play").textContent=playing?"Ⅱ":"▶";$("play").setAttribute("aria-label",playing?tr("Пауза","Pause"):tr("Воспроизвести","Play"));$("loop").setAttribute("aria-pressed",String(looping));$("state").textContent=playing?tr("ВОСПРОИЗВЕДЕНИЕ","PLAYING"):buffer?tr("ГОТОВО","READY"):tr("ОЖИДАНИЕ","WAITING")}
async function play(){if(!buffer||playing)return;const epoch=++transportEpoch;try{init();await ctx.resume();if(!buffer||playing||epoch!==transportEpoch)return;if(offset>=buffer.duration-.015)offset=0;const s=ctx.createBufferSource();s.buffer=buffer;s.loop=looping;s.connect(liveFilters[0]);source=s;started=ctx.currentTime;playing=true;s.onended=()=>{if(source!==s)return;stopSource();offset=buffer.duration;updateButtons()};s.start(0,offset);updateButtons()}catch(e){stopSource();updateButtons();message(tr("Не удалось воспроизвести: ","Playback failed: ")+e.message)}}
function pause(){offset=position();stopSource();updateButtons()}
function seek(p){if(!buffer)return;DNBAnalysisLab.resetLive();const was=playing;stopSource();offset=Math.min(Math.max(0,p),buffer.duration);if(was&&offset<buffer.duration)play();updateButtons()}
$("play").onclick=()=>playing?pause():play();
$("restart").onclick=()=>seek(0);
$("stop").onclick=()=>{stopSource();offset=0;DNBAnalysisLab.resetLive();updateButtons()};
$("loop").onclick=()=>{const p=position();looping=!looping;if(source){source.loop=looping;offset=p;started=ctx.currentTime}updateButtons()};
$("vol").oninput=()=>{const v=+$("vol").value;$("volValue").textContent=v+"%";if(gain)gain.gain.setTargetAtTime(v/100,ctx.currentTime,.015)};
$("seek").oninput=()=>{if(buffer)seek(+$("seek").value/1000*buffer.duration)};
function measurePeaks(b){const n=1400,out=new Float32Array(n);let step=Math.max(1,Math.floor(b.length/n));for(let c=0;c<b.numberOfChannels;c++){const d=b.getChannelData(c);for(let i=0;i<n;i++){let p=0;const start=Math.floor(i*d.length/n),end=Math.min(d.length,start+step);for(let j=start;j<end;j+=Math.max(1,Math.floor(step/100)))p=Math.max(p,Math.abs(d[j]));out[i]=Math.max(out[i],p)}}return out}
let decoding=false;async function load(file){if(!file)return;if(decoding||exporting||DNBAnalysisLab.isRendering()){message(tr("Дождись завершения текущей операции.","Wait for the current operation."));return;}if(file.size>maxBytes){message(tr("Файл больше 50 МБ. Выбери файл меньшего размера.","File exceeds 50 MB. Choose a smaller file."));return}decoding=true;const id=++loadId;DNBAnalysisLab.clear();clearAnalysis();stopSource();buffer=null;peaks=null;offset=0;updateButtons();$("empty").hidden=false;$("trackName").textContent=file.name;$("meta").textContent=tr("Декодирование на устройстве…","Decoding on device…");$("state").textContent=tr("ЗАГРУЗКА","LOADING");message(tr("Открываем файл…","Opening file…"));try{init();const raw=await file.arrayBuffer();if(id!==loadId)return;const decoded=await ctx.decodeAudioData(raw);if(id!==loadId)return;if(decoded.duration>maxSeconds||decoded.length*decoded.numberOfChannels>48000000)throw Error(tr("Максимум 8 минут и 48 млн аудиосэмплов","Maximum 8 minutes and 48 million samples"));if(decoded.numberOfChannels>2)throw Error(tr("Поддерживаются только mono и stereo","Only mono and stereo are supported"));if(!decoded.duration||!Number.isFinite(decoded.duration))throw Error(tr("Файл пуст","Empty file"));buffer=decoded;peaks=measurePeaks(decoded);runAnalysis(decoded,id);DNBAnalysisLab.analyze(decoded);$("empty").hidden=true;$("meta").textContent=(file.size/1048576).toFixed(1)+tr(" МБ · "," MB · ")+(decoded.sampleRate/1000).toFixed(1)+" kHz · "+decoded.numberOfChannels+tr(" кан. · "," ch · ")+fmt(decoded.duration);for(let i=0;i<5;i++)$("time"+i).textContent=fmt(decoded.duration*i/4);message(tr("Готово. Нажми ▶ для воспроизведения.","Ready. Press ▶ to play."));updateButtons()}catch(e){if(id!==loadId)return;$("trackName").textContent=tr("Не удалось открыть аудио","Could not open audio");$("meta").textContent=tr("Выбери поддерживаемый аудиофайл","Choose a supported audio file");message(tr("Ошибка: ","Error: ")+e.message);updateButtons()}finally{decoding=false}}
$("file").onchange=e=>{load(e.target.files[0]);e.target.value=""};
const drop=$("drop");drop.addEventListener("dragover",e=>{e.preventDefault();drop.classList.add("drag")});drop.addEventListener("dragleave",()=>drop.classList.remove("drag"));drop.addEventListener("drop",e=>{e.preventDefault();drop.classList.remove("drag");load(e.dataTransfer.files[0])});drop.onclick=e=>{if(!buffer){$("file").click();return}const r=drop.getBoundingClientRect();seek((e.clientX-r.left)/r.width*buffer.duration)};drop.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();if(!buffer)$("file").click();else playing?pause():play()}};
$("mode").onclick=()=>{mode=mode==="bars"?"line":"bars";$("mode").textContent=mode==="bars"?tr("Бары","Bars"):tr("Линия","Line")};
function canvas(id){const c=$(id),r=c.getBoundingClientRect(),d=Math.min(devicePixelRatio||1,2),w=Math.max(1,Math.round(r.width*d)),h=Math.max(1,Math.round(r.height*d));if(c.width!==w||c.height!==h){c.width=w;c.height=h}return [c.getContext("2d"),w,h]}
function drawWave(p){const [g,w,h]=canvas("wave");g.clearRect(0,0,w,h);g.strokeStyle="#263443";g.lineWidth=1;g.beginPath();for(let x=0;x<=w;x+=w/8){g.moveTo(x,0);g.lineTo(x,h)}for(let y=h/4;y<h;y+=h/4){g.moveTo(0,y);g.lineTo(w,y)}g.stroke();if(!peaks)return;const n=Math.max(1,Math.min(700,Math.floor(w/3))),played=p/buffer.duration*w;for(let i=0;i<n;i++){const idx=Math.floor(i/n*peaks.length),a=Math.max(1,peaks[idx]*h*.44);let x=i/n*w;g.fillStyle=x<=played?"#2de4d9":"#527c93";g.fillRect(x,h/2-a,Math.max(1,w/n*.62),a*2)}g.strokeStyle="#f1fbff";g.lineWidth=2;g.beginPath();g.moveTo(played,0);g.lineTo(played,h);g.stroke()}
function dbRange(lo,hi){if(!playing||!fft)return -90;const bin=ctx.sampleRate/analyser.fftSize;let a=Math.max(1,Math.ceil(lo/bin)),b=Math.min(fft.length,Math.max(a+1,Math.ceil(hi/bin))),s=0,n=0;for(let i=a;i<b;i++){s+=Number.isFinite(fft[i])?Math.pow(10,fft[i]/10):0;n++}return n?Math.max(-90,10*Math.log10(s/n||1e-9)):-90}
function drawSpectrum(){const [g,w,h]=canvas("spectrum");g.clearRect(0,0,w,h);g.strokeStyle="#263443";g.lineWidth=1;g.beginPath();for(let i=0;i<4;i++){let y=i*(h-1)/3;g.moveTo(0,y);g.lineTo(w,y)}for(let i=0;i<8;i++){let x=i*w/8;g.moveTo(x,0);g.lineTo(x,h)}g.stroke();if(playing&&fft)analyser.getFloatFrequencyData(fft);const n=64,max=ctx?Math.min(20000,ctx.sampleRate/2):20000,ratio=max/20,grad=g.createLinearGradient(0,h,0,0);grad.addColorStop(0,"#226f9b");grad.addColorStop(.55,"#26ddd6");grad.addColorStop(1,"#a18aff");g.fillStyle=grad;g.strokeStyle="#2de4d9";g.lineWidth=2;g.beginPath();for(let i=0;i<n;i++){let a=20*Math.pow(ratio,i/n),b=20*Math.pow(ratio,(i+1)/n),v=Math.min(1,Math.max(0,(dbRange(a,b)+90)/90)),x=(i+.5)*w/n,y=h-2-v*(h-4);if(mode==="bars")g.fillRect(x-w/n*.34,y,w/n*.68,Math.max(2,h-y));else if(i===0)g.moveTo(x,y);else g.lineTo(x,y)}if(mode==="line")g.stroke();for(const [id,a,b] of [["sub",20,60],["bass",60,250],["mid",250,4000],["high",4000,20000]]){const db=dbRange(a,b);$(id).style.width=Math.min(100,Math.max(0,(db+90)/90*100))+"%";$(id+"Val").textContent=playing?Math.round(db)+" dBFS":"—"}}
let previous=0;function frame(ts){raf=requestAnimationFrame(frame);if(ts-previous<40)return;previous=ts;const p=position();$("current").textContent=fmt(p);$("duration").textContent=fmt(buffer?.duration);$("seek").value=buffer?Math.round(p/buffer.duration*1000):0;drawWave(p);drawSpectrum();DNBAnalysisLab.live(playing,p)}updateButtons();raf=requestAnimationFrame(frame);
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
 if(!buffer||exporting||DNBAnalysisLab.isRendering())return;const b=buffer,settings=fxSettings(),name=$("trackName").textContent.replace(/\.[^.]+$/,"").replace(/[^\p{L}\p{N} _.-]/gu,"_").slice(0,100)||"audio";
 exporting=true;updateButtons();DNBAnalysisLab.renderValues();$("exportStatus").textContent=tr("Локальный рендеринг WAV…","Rendering WAV locally…");
 try{
  const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)throw Error(tr("OfflineAudioContext недоступен в этом браузере","OfflineAudioContext unavailable in this browser"));
  const offline=new Offline(b.numberOfChannels,b.length,b.sampleRate),src=offline.createBufferSource();src.buffer=b;chain(src,makeFilters(offline,settings),offline.destination);src.start();
  const result=await offline.startRendering(),{blob,scale}=encodeWav(result);
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=name+"-DNB-Lab.wav";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
  $("exportStatus").textContent=tr("WAV готов · ","WAV ready · ")+(blob.size/1048576).toFixed(1)+tr(" МБ"," MB")+(scale<1?tr(" · Пик скорректирован для защиты от клиппинга."," · Peak reduced to prevent clipping."):".");
 }catch(e){$("exportStatus").textContent=tr("Ошибка экспорта: ","Export error: ")+e.message}finally{exporting=false;updateButtons();DNBAnalysisLab.renderValues()}
};


const translations={
"История спектра в реальном времени · низкие частоты снизу":"Live spectrum history · low frequencies at the bottom",
"Очистить":"Clear",
"−1: противофаза · 0: нет корреляции · +1: одинаковая фаза":"−1: opposite phase · 0: uncorrelated · +1: in phase",
"Анализ EQ":"Measure EQ",
"M/S по позиции трека · до громкости прослушивания · Sample Peak, не True Peak. Анализ EQ до коррекции экспорта (до 24 млн сэмплов).":"M/S at playhead · before monitor volume · sample peak, not true peak. EQ measurement before export peak scaling (up to 24M samples).",

"Локальная обработка звука, эквалайзер и спектральный анализ.":"Local audio editing, equalizer and spectrum analysis.",
"＋   Открыть аудио":"＋ Open audio","Нет аудиофайла":"No audio loaded",
"WAV, MP3 и другие форматы браузера · до 50 МБ, 8 минут":"WAV, MP3 and browser-supported formats · up to 50 MB, 8 minutes",
"Перетащи аудиофайл сюда":"Drop audio here","или нажми «Открыть аудио»":"or press Open audio",
"Громкость":"Volume","Автоматический анализ при загрузке · приблизительная оценка":"Automatic on load · approximate estimates",
"Повторить анализ":"Analyze again","KEY / ТОНАЛЬНОСТЬ":"KEY",
"Настрой звук в реальном времени. Нажми «Bypass» для сравнения с оригиналом.":"Adjust the sound live. Use Bypass to compare with the original.",
"Сброс":"Reset","Скачать WAV":"Download WAV",
"PCM 16-bit · исходная частота декодирования · mono/stereo. Громкость прослушивания не меняет экспорт. При перегрузке автоматически снижается пик.":"PCM 16-bit · decoded sample rate · mono/stereo. Monitor volume does not affect export. Peaks are reduced if needed.",
"Файлы остаются на устройстве · Без кошелька · Без внешних библиотек":"Files stay on your device · No wallet · No external libraries"
};
const staticNodes=[];
const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);while(walker.nextNode()){const n=walker.currentNode,v=n.nodeValue.trim();if(translations[v])staticNodes.push([n,v,translations[v]])}
function localize(){document.documentElement.lang=english?"en":"ru";for(const [n,ru,en] of staticNodes){if(n.nodeValue.trim()===ru||n.nodeValue.trim()===en)n.nodeValue=english?en:ru} $("lang").textContent=english?"RU":"EN";$("mode").textContent=mode==="bars"?tr("Бары","Bars"):tr("Линия","Line");updateButtons();renderAnalysis();DNBAnalysisLab.renderValues();}
$("lang").onclick=()=>{english=!english;localize()};
const presets={neuro:[3,-2,-1,2,1,3],dark:[4,1,-2,2,-1,4],jungle:[2,-1,0,3,2,1],liquid:[1,-1,0,1,2,1]};
document.querySelectorAll(".preset").forEach(btn=>btn.onclick=()=>{bypassed=false;const values=presets[btn.dataset.preset];bands.forEach(([id],i)=>$(id).value=values[i]);applyFx()});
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
DNBAnalysisLab.bind();localize();
