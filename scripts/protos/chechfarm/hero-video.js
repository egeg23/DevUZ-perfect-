/* ── Первый экран боевого сайта: путь препарата видео, без прокрутки ──
   Владелец DevUz, 12.12.2026: «замени скролл анимацию на видео 40-50
   кадров в секунду. Не нравится им прокрутка». Вставляет gen.mjs на место
   __NEK_SCENE__ в premium.js (видны hs, $, $$, K, W, d, root, REDUCED, cl);
   сцена по прокрутке (nek/land.js) — в архиве, CF_HERO=scroll.

   Ролик (vid/d.bin компьютеру, vid/m.bin телефону: H.264 48 к/с, AES-GCM,
   ключ — /promo/scene) качается целиком с настоящим ходом загрузки для
   заставки (cfPre), потом идёт сам из памяти, без звука, один раз. Подписи,
   точки и постеры — те же, что у сцены по прокрутке: их двигает
   premium.js (W.cfHs) по доле прошедшего времени. В конце — последний кадр,
   полка с брендом и «Запустить бренд», кнопка — «Смотреть снова». Ждёт
   3D-заставку и заставку загрузки, вне экрана и на скрытой вкладке стоит.
   iPhone отказал в play() без нажатия (энергосбережение) — первый кадр и
   «Смотреть». Видео не пришло — те же шесть ключевых кадров сменой по
   времени. */
(function(){
var V=K.video;if(!hs||!V||!hs.classList.contains('hs-vid'))return;
var vd=$('video',hs),pp=$('.hs-pp',hs),bar=$('.hs-bar u',hs),ld=$('#hs-load'),hn=$('#hs-n'),hb=$('#hs-b');
var SET=W.matchMedia&&matchMedia('(max-width: 899px), (orientation: portrait)').matches?'m':'d';
var DUR=V.dur||30,mode='',st='',auto=false,vis=true,raf=0,clockAt=0,clockT=0,closed=false;
W.cfHs(0);
if(REDUCED){ld.classList.add('ok');return}
function show(k){hn.textContent=Math.floor(k*100);hb.style.transform='scaleX('+k.toFixed(3)+')';if(W.cfPre)W.cfPre(k)}
function close(ok){if(closed)return;closed=true;ld.classList.add('ok');if(W.cfPreEnd)W.cfPreEnd(ok)}
function set(s){st=s;pp.setAttribute('data-st',s);pp.setAttribute('aria-label',V.say[s==='pause'?'pause':s==='again'?'again':'play'])}
/* Ход ролика или часов → подписи, постеры, полоса. */
function now(){return mode==='vid'?(vd.duration?vd.currentTime/vd.duration:0):cl(clockT/DUR)}
function tick(){raf=0;var p=now();W.cfHs(p);bar.style.transform='scaleX('+p.toFixed(4)+')';hs.classList.toggle('moved',p>.015);
  if(mode==='clock'&&st==='pause'){var t=performance.now();clockT+=(t-clockAt)/1e3;clockAt=t;if(clockT>=DUR){clockT=DUR;end();return}}
  if(st==='pause')raf=requestAnimationFrame(tick)}
function run(){if(!raf)raf=requestAnimationFrame(tick)}
function end(){hs.classList.add('end');set('again');W.cfHs(1);bar.style.transform='scaleX(1)'}
function play(){hs.classList.remove('end');
  if(mode==='clock'){if(st==='again')clockT=0;clockAt=performance.now();set('pause');run();return}
  if(st==='again')vd.currentTime=0;
  var p;try{p=vd.play()}catch(e){p=null}
  set('pause');run();
  if(p&&p.then)p.then(function(){hs.classList.add('live','vid')},function(){set('play')});else hs.classList.add('live','vid')}
function pause(){if(mode==='vid')try{vd.pause()}catch(e){}set('play');W.cfHs(now())}
pp.addEventListener('click',function(){auto=false;if(st==='pause')pause();else play()});
/* Вне экрана и на скрытой вкладке — стоп, вернулись — дальше, если стопили мы. */
function seen(){var go=vis&&!d.hidden;if(!go&&st==='pause'){auto=true;pause()}else if(go&&auto&&st==='play'){auto=false;play()}}
if('IntersectionObserver' in W)new IntersectionObserver(function(es){vis=es[0].isIntersecting;seen()},{threshold:.2}).observe(hs);
d.addEventListener('visibilitychange',seen);
/* Старт — когда сайт открыт: нет 3D-заставки и заставки загрузки. */
function whenFree(go){(function w(){if(root.classList.contains('cfi')||root.classList.contains('cf-wait'))return setTimeout(w,150);go()})()}
function start(){whenFree(function(){if(vis&&!d.hidden)play();else{auto=true;set('play')}})}
function clock(){if(mode)return;mode='clock';close(true);start()}
vd.addEventListener('ended',function(){end()});
/* Ключ и ролик спрашиваем до трёх раз: один отказ (502 во время выкатки,
   обрыв) не должен оставить сайт без сцены. */
function again(f,n){return f().catch(function(e){if(n>0)return new Promise(function(ok){setTimeout(ok,900)}).then(function(){return again(f,n-1)});throw e})}
function key(){return again(function(){return fetch(K.base+'/promo/scene',{credentials:'same-origin'}).then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()})},2)}
function file(){return again(function(){return fetch(K.img+'/vid/'+SET+'.bin?v='+V.v).then(function(r){if(!r.ok)throw 0;var len=+r.headers.get('content-length')||0;
  if(!r.body||!r.body.getReader||!len)return r.arrayBuffer();
  var rd=r.body.getReader(),parts=[],got=0;
  return(function pump(){return rd.read().then(function(x){if(x.done)return new Blob(parts).arrayBuffer();parts.push(x.value);got+=x.value.length;show(got/len*.98);return pump()})})()})},2)}
if(!W.crypto||!crypto.subtle||!W.fetch||!W.Blob||!vd.canPlayType||vd.canPlayType('video/mp4; codecs="avc1.640029"')===''){clock();return}
Promise.all([key(),file()]).then(function(x){return crypto.subtle.importKey('raw',x[0],'AES-GCM',false,['decrypt']).then(function(k){var b=x[1];return crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(b,0,12)},k,new Uint8Array(b,12))})})
.then(function(x){
  var t=setTimeout(clock,30000);
  vd.addEventListener('loadeddata',function(){if(mode)return;clearTimeout(t);mode='vid';show(1);close(true);start()},{once:true});
  vd.addEventListener('error',function(){clearTimeout(t);clock()},{once:true});
  vd.preload='auto';vd.src=URL.createObjectURL(new Blob([x],{type:'video/mp4'}));vd.load()})
.catch(clock);
})()