(function(){
var d=document,w=window,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};
var K=JSON.parse($('#av-k').textContent),H=d.documentElement,REDUCED=!!(w.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
H.classList.add('js');
function get(k,z){try{var v=localStorage.getItem(k);return v?JSON.parse(v):z}catch(e){return z}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function p2(n){n=String(n);return n.length<2?'0'+n:n}
function cl(x){return x<0?0:x>1?1:x}
var tt=0;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},2400)}
/* Шапка прячется при любой прокрутке и возвращается через 3 с после остановки. */
var top=$('.top'),IDLE=3000,it=0;
addEventListener('scroll',function(){clearTimeout(it);if(!top.contains(d.activeElement))top.classList.add('hide');it=setTimeout(function(){top.classList.remove('hide')},IDLE)},{passive:true});
/* Высота пролёта в пикселях: в браузере Telegram vh прыгает при смене направления. */
var hs=$('.hs'),hk=0,hw=0;
function hsFix(){if(REDUCED||innerWidth===hw)return;hw=innerWidth;hs.style.height='';if(H.classList.contains('off-fly'))return;hk=innerWidth<900?11:12.8;hs.style.height=Math.round(hk*innerHeight)+'px'}
hsFix();addEventListener('resize',hsFix);
__NEK_SCENE__;
var IO='IntersectionObserver'in w;
function see(el,f,o){if(!el)return;if(!IO){f(true);return}new IntersectionObserver(function(es){es.forEach(function(e){f(e.isIntersecting)})},o||{}).observe(el)}
$$('.rv').forEach(function(e){see(e,function(v){if(v)e.classList.add('on')},{rootMargin:'0px 0px -12% 0px'})});
var dock=$('#dock');var dt=0;function dk(){clearTimeout(dt);dock.classList.remove('on');dt=setTimeout(dk2,700)}
function dk2(){var y=pageYOffset,pt=$('#partners').getBoundingClientRect();dock.classList.toggle('on',hs.getBoundingClientRect().bottom<innerHeight*.4&&pt.top>innerHeight*.8)}
addEventListener('scroll',dk,{passive:true});
/* Склейка: линия растёт вместе с чтением и исчезает у общего кадра. */
var fam=$('#family'),cut=$('.cut'),one=$('.one');
function cutGo(){var r=cut.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;var o=one.getBoundingClientRect();cut.style.setProperty('--c',cl((innerHeight*.72-r.top)/r.height).toFixed(3));cut.style.setProperty('--co',cl((o.top-innerHeight*.42)/(innerHeight*.3)).toFixed(3))}
if(!REDUCED){addEventListener('scroll',cutGo,{passive:true});cutGo()}else cut.style.setProperty('--co','0');

/* ── Живые часы: московское время на обычной шкале и на 32/52/52 ───── */
var wt=$('#wt'),on=false,mode=0,mx=0,seen=false,ha=[0,0,0],EASE=/*~*/0.09;
function msk(){var n=Date.now()+108e5;return(n%864e5)/1000}
function set(id,a){$(id).setAttribute('transform','rotate('+a.toFixed(3)+')')}
function near(c,t){var x=(t-c)%360;if(x>180)x-=360;if(x<-180)x+=360;return c+x}
var rain=$('#rain'),rx=rain.getContext('2d'),dr=[],rf=1,rh=0,rw=0,lt=0;
function rs(){var b=rain.getBoundingClientRect(),q=Math.min(w.devicePixelRatio||1,1.5);rw=b.width;rh=b.height;rain.width=rw*q;rain.height=rh*q;rx.setTransform(q,0,0,q,0,0);dr=[];var n=Math.round(rw/7);for(var i=0;i<n;i++)dr.push([Math.random()*rw*1.1,Math.random()*rh,.5+Math.random()])}
function drops(dt){var f=mode?/*~*/0.035:1;rf+=(f-rf)*Math.min(1,dt*3.2);rx.clearRect(0,0,rw,rh);rx.lineCap='round';
  for(var i=0;i<dr.length;i++){var p=dr[i],v=(700+500*p[2])*rf;p[1]+=v*dt;p[0]-=v*dt*.07;if(p[1]>rh+40){p[1]=-40;p[0]=Math.random()*rw*1.1}
    var L=3+26*p[2]*rf;rx.strokeStyle='rgba(176,198,214,'+(.12+.2*p[2]*(1.6-rf*.8)).toFixed(3)+')';rx.lineWidth=.7+p[2]*(1.7-rf);rx.beginPath();rx.moveTo(p[0],p[1]);rx.lineTo(p[0]+L*.07,p[1]-L);rx.stroke()}}
function tick(t){if(!seen)return;var dt=Math.min(.05,(t-lt)/1000||0);lt=t;var s=msk(),u=s/86400*86528,h=u/2704,m=u/52%52,z=u%52;
  $('#t24').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s/60)%60)+':'+p2(Math.floor(s)%60);
  $('#t32').textContent=p2(Math.floor(h))+':'+p2(Math.floor(m))+':'+p2(Math.floor(z));
  var g=mode?[h%16/16*360,m/52*360,Math.floor(z)/52*360]:[s/3600%12/12*360,s/60%60/60*360,Math.floor(s)%60/60*360];
  for(var i=0;i<3;i++){var to=near(ha[i],g[i]);ha[i]+=(to-ha[i])*(REDUCED?1:i===2?.3:EASE)}
  set('#hh',ha[0]);set('#hm',ha[1]);set('#hs',ha[2]);if(!REDUCED){drops(dt);requestAnimationFrame(tick)}else setTimeout(function(){requestAnimationFrame(tick)},1000)}
function sm(x){mode=x;wt.classList.toggle('x',!!x);$('#m0').setAttribute('aria-pressed',String(!x));$('#m1').setAttribute('aria-pressed',String(!!x))}
$('#m0').addEventListener('click',function(){sm(0)});$('#m1').addEventListener('click',function(){sm(1)});
see($('#mode'),function(v){if(v&&!seen){seen=true;rs();lt=performance.now();requestAnimationFrame(tick)}else if(!v)seen=false});
addEventListener('resize',function(){if(seen&&Math.abs(rain.getBoundingClientRect().width-rw)>2)rs()});

/* ── Главы ─────────────────────────────────────────────────────────── */
var c=1,turn=0;
function chap(n,first){c=(n+11)%12+1;var x=K.ch[c-1],g=$('.sct[data-c="'+c+'"]');$$('.sct').forEach(function(e){e.classList.toggle('on',e===g)});$$('.cl button').forEach(function(e){e.classList.toggle('on',+e.dataset.c===c)});
  turn=near(turn,+g.dataset.a);$('#dhand').style.transform='rotate('+turn+'deg)';$('#c-k').textContent=x[1];$('#c-t').textContent=x[0];$('#c-d').textContent=x[2];$('#c-n').textContent=c+' / 12';
  if(first)return;var f=$('.cf'),im=new Image();im.className='fr in';im.width=412;im.height=307;im.alt='Глава '+c+'. '+x[0]+': визуальный референс проекта';im.src=K.img+'/f'+p2(c)+'.webp';f.appendChild(im);setTimeout(function(){while(f.children.length>1)f.removeChild(f.firstChild)},560)}
$$('.sct,.cl button').forEach(function(e){e.addEventListener('click',function(){chap(+e.dataset.c)});if(e.classList.contains('sct'))e.addEventListener('keydown',function(v){if(v.key==='Enter'||v.key===' '){v.preventDefault();chap(+e.dataset.c)}})});
$('#c-p').addEventListener('click',function(){chap(c-1)});$('#c-x').addEventListener('click',function(){chap(c+1)});chap(1,true);

/* ── Аниматик: планы идут по их хронометражу ───────────────────────── */
var si=0,sp=false,st=0,sb=$$('#tl button'),ap=$('#a-p');
function shot(i){si=i;var s=K.sh[i];$('#a-i').src=K.img+'/s'+(i+1)+'.webp';$('#a-i').alt='План '+(i+1)+': концепт-борд';$('#a-t').textContent=s[1];$('#a-d').textContent=s[2];sb.forEach(function(b,j){b.classList.toggle('on',j===i);$('i',b).style.transform='scaleX('+(j<i?1:0)+')'});var tl=$('#tl');if(tl.scrollWidth>tl.clientWidth)tl.scrollLeft=sb[i].offsetLeft-tl.offsetLeft-20}
function run(t){if(!sp)return;var k=(t-st)/1000/K.sh[si][0];if(k>=1){if(si===7){stop();shot(0);return}shot(si+1);st=t;k=0}$('i',sb[si]).style.transform='scaleX('+k.toFixed(3)+')';requestAnimationFrame(run)}
function stop(){sp=false;$('span',ap).textContent='Смотреть по хронометражу'}
ap.addEventListener('click',function(){if(sp){stop();return}sp=true;$('span',ap).textContent='Остановить';if(si===7)shot(0);st=performance.now();requestAnimationFrame(run)});
sb.forEach(function(b,i){b.addEventListener('click',function(){shot(i);st=performance.now()})});shot(0);

/* ── Рассвет и голос: файлы под шифром, ключ отдаёт только открытый макет ── */
function open(f,type){return Promise.all([fetch(K.img+'/'+f+'.bin').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}),fetch(K.root+'/promo/scene',{credentials:'same-origin'}).then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()})]).then(function(a){return crypto.subtle.importKey('raw',a[1],'AES-GCM',false,['decrypt']).then(function(k){return crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(a[0],0,12)},k,new Uint8Array(a[0],12))})}).then(function(x){return URL.createObjectURL(new Blob([x],{type:type}))})}
var dv=$('#dawn'),dq=0,save=navigator.connection&&navigator.connection.saveData;
if(!REDUCED&&!save&&w.crypto&&crypto.subtle)see($('#partners'),function(v){if(v&&!dq){dq=1;open('dawn','video/mp4').then(function(u){dv.src=u;var p=dv.play();if(p&&p.then)p.then(function(){dv.parentNode.classList.add('on')},function(){})}).catch(function(){})}},{rootMargin:'400px 0px'});
var au=null,vp=$('#v-p'),vr=$('#v-r'),sy=$('.sy'),PL=vp.innerHTML,PS='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>',lastP=null;
function ms(s){s=Math.floor(s||0);return Math.floor(s/60)+':'+p2(s%60)}
function mark(t){var hit=null;K.syn.forEach(function(s,i){s.forEach(function(x,j){if(t>=x)hit=[i,j]})});if(!hit)return;var e=$$('#sy'+hit[0]+' p')[hit[1]];if(e===lastP)return;if(lastP)lastP.classList.remove('now');lastP=e;if(e){$('#sy'+hit[0]).open=true;e.classList.add('now')}}
function voice(){if(au)return Promise.resolve(au);$('#v-s').textContent='Загружаю запись';return open('voice','audio/mpeg').then(function(u){au=new Audio(u);au.addEventListener('timeupdate',function(){if(au.duration){vr.value=Math.round(au.currentTime/au.duration*1000);$('#v-t').textContent=ms(au.currentTime)}mark(au.currentTime)});
  au.addEventListener('play',function(){vp.innerHTML=PS;vp.setAttribute('aria-label','Пауза');sy.classList.add('pl')});au.addEventListener('pause',function(){vp.innerHTML=PL;vp.setAttribute('aria-label','Слушать синопсис');sy.classList.remove('pl')});$('#v-s').textContent='Читают сейчас: абзац подсвечен в тексте';return au})}
vp.addEventListener('click',function(){voice().then(function(a){if(a.paused)return a.play();a.pause()}).catch(function(){$('#v-s').textContent='Запись не загрузилась, обновите страницу'})});
vr.addEventListener('change',function(){voice().then(function(a){var go=function(){a.currentTime=vr.value/1000*a.duration};if(a.duration)go();else a.addEventListener('loadedmetadata',go,{once:true})}).catch(function(){})});

/* ── Обращение: письмо собирается здесь, уходит из чата самим человеком ── */
$('#fm').addEventListener('submit',function(e){e.preventDefault();var f=e.target,o=f.org.value.trim(),k=f.contact.value.trim(),m=f.msg.value.trim(),er=$('#fe');
  if(!o||k.length<4){er.textContent=!o?'Напишите организацию или имя':'Оставьте телефон, почту или ник, чтобы автор мог ответить';(o?f.contact:f.org).focus();return}er.textContent='';
  var L=get('av-leads-1',[]);L.unshift({id:Date.now(),at:Date.now(),role:f.role.value,org:o,contact:k,msg:m,st:0});put('av-leads-1',L.slice(0,20));
  var t='Здравствуйте, Игорь! Пишу по проекту «AIДВОКАТ».\nФормат: '+f.role.value+'\nКто: '+o+'\nСвязь: '+k+(m?'\n'+m:'');
  w.open('https://t.me/'+K.tg+'?text='+encodeURIComponent(t),'_blank','noopener');toast('Письмо готово: нажмите «Отправить» в Telegram')});

/* ── Конструктор DevUz ─────────────────────────────────────────────── */
var cfg=get('av-cfg-1',{}),bx=$$('[data-add]');function mo(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' $'}
function ap2(){var s=0,n=0;bx.forEach(function(b){var id=b.getAttribute('data-add'),v=cfg[id]!==false;b.checked=v;H.classList.toggle('off-'+id,!v);if(v){n++;s+=K.add.filter(function(a){return a.id===id})[0].p}});$('#adds').textContent=mo(s);$('#addn').textContent='('+n+')';$('#total').textContent=mo(K.base+s);put('av-cfg-1',cfg)}
bx.forEach(function(b){b.addEventListener('change',function(){var y=b.getBoundingClientRect().top;cfg[b.getAttribute('data-add')]=b.checked;ap2();hw=0;hsFix();var z=b.getBoundingClientRect().top;if(Math.abs(z-y)>1)scrollBy(0,z-y)})});
$('#allon').addEventListener('click',function(){cfg={};ap2();hw=0;hsFix()});ap2();
$('#copy').addEventListener('click',function(){var a=[K.baseT+': '+mo(K.base)];K.add.forEach(function(x){if(cfg[x.id]!==false)a.push(x.t+': '+mo(x.p))});a.push('Итого: '+$('#total').textContent);var ok=function(){toast('Выбор скопирован')};if(navigator.clipboard)navigator.clipboard.writeText(a.join('\n')).then(ok,ok);else ok()});
var t0=get('av-offer-1',0);if(!t0){t0=Date.now();put('av-offer-1',t0)}
(function cd(){var s=Math.max(0,Math.floor((t0+K.hours*36e5-Date.now())/1000));$('#cd').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s/60)%60)+':'+p2(s%60);if(s)setTimeout(cd,1000)})();
})();
