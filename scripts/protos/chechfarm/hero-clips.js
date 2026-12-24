/* ── Первый экран боевого сайта: свайп проигрывает этап настоящим видео ──
   Владелец DevUz, 24.12.2026: «сделай плавную скролл анимацию а не как
   сейчас». Раньше телефон перематывал один ролик по кадру (currentTime) и на
   каждом кадре сдвигал страницу — рывками. Теперь у этапа свой ролик 60 к/с,
   вперёд и назад (clips/, scene-clips.py): страница его просто проигрывает,
   разгон и торможение — внутри кадров. Пока этап идёт, страница стоит, её
   место поправляется один раз в конце, под липкой сценой это не видно.
   Один жест — один этап; за краями сцены прокрутка обычная.

   Три <video>: на экране — тот, что доиграл (стоит на последнем кадре), в двух
   других уже лежат следующий этап и возврат на прошлый. Первый кадр ролика
   равен последнему кадру соседнего, поэтому смены не видно. Ролик ещё не
   пришёл или телефон отказал в play() — этап идёт плавной сменой постеров.
   Вставляет gen.mjs на место __NEK_SCENE__ в premium.js (видны hs, $, $$, K,
   W, d, root, REDUCED, cl); подписи и точки двигает W.cfHs. */
(function(){
var C=W.cfClips;if(!hs||!hs.classList.contains('hs-clips')||!C)return;
if(REDUCED)return;
var N=5,GLIDE=1500,pos=0,busy=null,front=null,raf=0,refused=false,settleT=0,free=false,touching=false,after=0,run=0;
var vs=$$('.hs-vs video',hs).map(function(el){return{el:el,name:''}});
function box(){var r=hs.getBoundingClientRect();return{off:-r.top,span:r.height-innerHeight,top:W.scrollY+r.top}}
function locked(){return d.body.style.overflow==='hidden'||root.classList.contains('cfi')}
function show(p){W.cfHs(p);hs.classList.toggle('moved',p>.015);hs.classList.toggle('end',p>.985)}
/* Сверху — один ролик; прошлый остаётся под ним, пока новый не показал кадр. */
function raise(s){if(front===s)return;vs.forEach(function(x){x.el.classList.toggle('on',x===s);x.el.classList.toggle('was',!!s&&x===front)});front=s;hs.classList.toggle('vid',!!s)}
/* В свободные два — следующий этап и возврат. */
function prep(){if(busy)return;var need=[];if(pos<N)need.push((pos+1)+'f');if(pos>0)need.push(pos+'r');
  need.forEach(function(k){if(!C.url[k]||vs.some(function(s){return s.name===k&&s!==front}))return;
    var s=vs.filter(function(x){return x!==front&&need.indexOf(x.name)<0})[0];if(!s)return;
    s.name=k;s.el.src=C.url[k];s.el.preload='auto';s.el.load()})}
C.on=prep;
/* Новый жест, пока этап доигрывает (вторая половина), не теряется: этап в ту же
   сторону пойдёт следом без остановки. */
function ask(way){if(!busy)go(way);else if(busy.p>.4)after=way}
function go(way){after=0;var to=pos+way,k=way>0?to+'f':pos+'r',s=vs.filter(function(x){return x.name===k&&x!==front})[0];
  clearTimeout(settleT);free=false;
  var b=busy={from:pos,to:to,s:s,p:0,seen:false,t:performance.now(),at:0,moved:performance.now()};
  if(!s)glide(b);
  else{if(s.el.requestVideoFrameCallback)s.el.requestVideoFrameCallback(function(){b.seen=true});
    var p;try{if(s.el.currentTime)s.el.currentTime=0;p=s.el.play()}catch(e){glide(b)}
    if(p&&p.catch)p.catch(function(){if(busy===b&&b.s){refused=true;glide(b)}})}
  if(!raf)raf=requestAnimationFrame(tick)}
/* Запасной ход: постеры перетекают один в другой по времени, с того места, где встали. */
function glide(b){if(b.s)try{b.s.el.pause()}catch(e){}b.s=null;b.g0=b.p;b.t=performance.now();raise(null)}
function tick(now){raf=0;var b=busy;if(!b)return;
  if(b.s){var v=b.s.el,t=v.currentTime,D=v.duration;
    if(t>b.at){b.at=t;b.moved=now}
    if(front!==b.s&&t>0&&(b.seen||now-b.t>250))raise(b.s);
    if(D>0)b.p=cl(t/D);
    if(v.ended)b.p=1;else if(now-b.moved>1500)glide(b)}
  else{var u=cl((now-b.t)/GLIDE);b.p=b.g0+(1-b.g0)*u*u*(3-2*u);if(u>=1)b.p=1}
  show((b.from+(b.to-b.from)*b.p)/N);
  if(b.p>=1&&(!b.s||front===b.s)){busy=null;pos=b.to;park();prep();var nx=after;after=0;if(nx&&pos+nx>=0&&pos+nx<=N&&!locked())go(nx)}else raf=requestAnimationFrame(tick)}
/* Место страницы под этапом: ставим разом, сцена липкая и не двигается. */
function park(){var x=box();if(x.off<-1||x.off>x.span+1)return;var y=Math.round(x.top+pos/N*x.span);if(Math.abs(y-W.scrollY)>1)W.scrollTo({top:y,behavior:'instant'})}
/* Берёт ли сцена этот жест: да, пока есть куда идти или этап ещё играет. */
function mine(way,px){if(locked())return false;var x=box();
  if(x.span<=0||x.off<-1&&x.off+px<0||x.off>x.span+1&&x.off+px>x.span)return false;
  if(x.off<-1||x.off>x.span+1){pos=x.off<0?0:N;W.scrollTo({top:Math.round(x.top+(x.off<0?0:x.span)),behavior:'instant'})}
  /* Листали полосой и сразу жест: идём от места, где страница, а не от прошлого этапа. */
  if(free)pos=Math.round(cl(x.off/x.span)*N);
  return !!busy||pos+way>=0&&pos+way<=N}
/* Прокрутка не нашим жестом (ссылка «Пропустить», полоса, инерция снизу):
   постеры идут за ней, встала — доводим до ближайшего этапа. */
function scrolled(){var x=box(),y=x.top+pos/N*x.span;
  if(x.off>=x.span-1||x.off<=1){var e=x.off<=1?0:N;if(busy&&Math.abs(W.scrollY-y)<40)return;clearTimeout(settleT);
    if(busy||free||pos!==e){if(busy||pos!==e||!front){busy=null;pos=e;raise(null)}free=false;show(e/N);prep()}return}
  if(!free&&Math.abs(W.scrollY-y)<(busy?40:2))return;
  busy=null;run++;if(!free){free=true;raise(null)}
  show(cl(x.off/x.span));clearTimeout(settleT);settleT=setTimeout(settle,160)}
function settle(){if(!free)return;if(touching){settleT=setTimeout(settle,160);return}
  var x=box(),a=cl(x.off/x.span),t0=performance.now(),me=++run;pos=Math.round(a*N);
  (function f(now){if(!free||me!==run)return;var u=cl((now-t0)/420);show(a+(pos/N-a)*u*u*(3-2*u));if(u<1)requestAnimationFrame(f);else{free=false;park();prep()}})(t0)}
addEventListener('scroll',scrolled,{passive:true});
var wide=innerWidth;addEventListener('resize',function(){if(innerWidth===wide)return;wide=innerWidth;if(!busy)park()});

/* Колесо и трекпад: непрерывный хвост жеста соседний этап не запускает. */
var wheelT=-1e9,wheelOurs=false;
addEventListener('wheel',function(e){
  if(e.ctrlKey||!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY)||e.defaultPrevented)return;
  var tail=e.timeStamp-wheelT<180;wheelT=e.timeStamp;
  if(tail&&wheelOurs){if(e.cancelable)e.preventDefault();return}
  var way=e.deltaY>0?1:-1,px=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?innerHeight:1);
  wheelOurs=e.cancelable&&mine(way,px);if(!wheelOurs)return;
  e.preventDefault();ask(way)},{passive:false});

/* Палец: Safari отдаёт жест странице только с первого движения. Ждать шесть
   точек без отмены нельзя — он уже начнёт прокрутку сам и её не остановить. */
var from=null,ours=0;
addEventListener('touchstart',function(e){from=e.touches.length===1?{x:e.touches[0].clientX,y:e.touches[0].clientY}:null;ours=0;touching=true},{passive:true});
addEventListener('touchmove',function(e){
  if(!from||e.touches.length!==1||ours<0)return;
  if(ours){if(e.cancelable)e.preventDefault();return}
  var dy=from.y-e.touches[0].clientY,dx=from.x-e.touches[0].clientX,ay=Math.abs(dy),ax=Math.abs(dx);
  if(!ay&&!ax)return;
  if(ax>ay){if(ax>6)ours=-1;return}
  var way=dy>0?1:-1;if(!e.cancelable||!mine(way,0)){ours=-1;return}
  e.preventDefault();if(ay<6)return;
  ours=1;ask(way)},{passive:false});
/* Телефон не дал играть без нажатия (энергосбережение): конец касания —
   нажатие, с него разрешаем все три <video>, дальше идут ролики. */
function lift(){touching=false;if(!refused)return;refused=false;vs.forEach(function(s){if(!s.name||busy&&busy.s===s)return;var p;try{p=s.el.play()}catch(e){return}
  if(p&&p.then)p.then(function(){if(!(busy&&busy.s===s))s.el.pause()},function(){refused=true})})}
addEventListener('touchend',lift,{passive:true});addEventListener('touchcancel',function(){touching=false},{passive:true});

/* Клавиши: стрелки, Page Up / Page Down и пробел — тоже по этапу. */
addEventListener('keydown',function(e){
  if(e.defaultPrevented||e.altKey||e.ctrlKey||e.metaKey)return;
  var k=e.key,way=k==='ArrowDown'||k==='PageDown'||k===' '&&!e.shiftKey?1:k==='ArrowUp'||k==='PageUp'||k===' '?-1:0;
  if(!way||e.target.closest&&e.target.closest('input,textarea,select,[role="tab"],[role="dialog"],[contenteditable]'+(k===' '?',a,button':'')))return;
  if(!mine(way,0))return;e.preventDefault();ask(way)});

show(0);scrolled();prep();
})()
