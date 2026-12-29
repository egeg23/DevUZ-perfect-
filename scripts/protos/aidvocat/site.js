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
var IO='IntersectionObserver'in w;
function see(el,f,o){if(!el)return;if(!IO){f(true);return}new IntersectionObserver(function(es){es.forEach(function(e){f(e.isIntersecting)})},o||{}).observe(el)}
__MEDIA__;
__BUILD__;
build();
/* Высота пролёта в пикселях: в браузере Telegram vh прыгает при смене направления. */
var hs=$('.hs'),hk=0,hw=0;
if(!REDUCED)H.classList.add('st');
function hsFix(){if(REDUCED||innerWidth===hw)return;hw=innerWidth;H.style.setProperty('--H',innerHeight+'px');hs.style.height='';if(H.classList.contains('off-fly'))return;hk=innerWidth<900?11:12.8;hs.style.height=Math.round(hk*innerHeight)+'px'}
hsFix();addEventListener('resize',hsFix);
if(!PRE)__NEK_SCENE__;
$$('.rv').forEach(function(e){see(e,function(v){if(v)e.classList.add('on')},{rootMargin:'0px 0px -12% 0px'})});
var dock=$('#dock');var dt=0;function dk(){clearTimeout(dt);dock.classList.remove('on');dt=setTimeout(dk2,700)}
/* Кнопка внизу телефона молчит, пока идут сцены: она встаёт после глав. */
function dk2(){dock.classList.toggle('on',$('#production').getBoundingClientRect().top<innerHeight*.3&&$('#partners').getBoundingClientRect().top>innerHeight*.8)}
addEventListener('scroll',dk,{passive:true});
/* После титров кино закончилось: шапка фильма больше не выходит. */
var of=$('#offer');addEventListener('scroll',function(){H.classList.toggle('deal',of.getBoundingClientRect().top<innerHeight*.5)},{passive:true});
/* ── Сцены: экран липнет, прокрутка только читается ──────────────────── */
function sm3(a,b,p){var x=cl((p-a)/(b-a));return x*x*(3-2*x)}
function kf(ks,p){for(var i=1;i<ks.length;i++)if(p<ks[i][0])return ks[i-1][1]+(ks[i][1]-ks[i-1][1])*sm3(ks[i-1][0],ks[i][0],p);return ks[ks.length-1][1]}
function stage(el,draw){if(REDUCED||!el)return;var cur=-9,raf=0;
  function want(){var b=el.getBoundingClientRect();return Math.min(1.2,Math.max(-1.2,-b.top/Math.max(1,b.height-innerHeight)))}
  function go(){raf=0;var t=want(),dl=t-cur;if(cur===-9||Math.abs(dl)<.0004)cur=t;else cur+=dl*/*~*/0.2;draw(cur,el);if(cur!==t)raf=requestAnimationFrame(go)}
  function poke(){var b=el.getBoundingClientRect();if(b.bottom<-200||b.top>innerHeight+200){cur=-9;return}if(!raf)raf=requestAnimationFrame(go)}
  addEventListener('scroll',poke,{passive:true});addEventListener('resize',poke);go()}
var sg=$('.sg'),bt=$('.big');
stage(sg,function(p){sg.classList.toggle('in',sg.getBoundingClientRect().top<=1);var v=cl(p);sg.style.setProperty('--v',(.2+.58*sm3(0,.55,v)).toFixed(3));bt.style.setProperty('--q',sm3(.12,.6,v).toFixed(3))});
/* Работа съедает семью: черта 50, 66, 84, потом рассвет сдвигает её обратно; после «Наше» пауза в 0,65 экрана. */
var fam=$('#family'),la=$('.la'),lb=$('.lb'),sl=$('.sl'),one=$('.one'),fa=$$('.la .fp'),fb=$$('.lb .fp'),XX=[[0,.5],[.2,.5],[.29,.66],[.49,.66],[.58,.84],[.75,.84],[.89,-.22]],XM=[[0,.5],[.2,.5],[.29,.66],[.49,.66],[.58,.85],[.75,.85],[.89,-.22]];
stage(fam,function(p){var q=cl(p*1.232),m=innerWidth<900,x=kf(m?XM:XX,q),W=innerWidth,h=fam.firstElementChild.clientHeight,k,c;
  if(m){k=Math.tan(6*Math.PI/180)*W/2;c=x*h;la.style.clipPath='polygon(0 0,100% 0,100% '+(c-k).toFixed(1)+'px,0 '+(c+k).toFixed(1)+'px)';sl.style.setProperty('--ly',(c-1).toFixed(1)+'px')}
  else{k=Math.tan(8*Math.PI/180)*h/2;c=x*W;la.style.clipPath='polygon(0 0,'+(c+k).toFixed(1)+'px 0,'+(c-k).toFixed(1)+'px 100%,0 100%)';sl.style.setProperty('--lx',(c-1.5).toFixed(1)+'px')}
  /* Пары меняются склейкой, как в монтаже, пока черта в пути. */
  var o=[1-sm3(.232,.246,q),sm3(.24,.254,q)*(1-sm3(.522,.536,q)),sm3(.53,.544,q)];
  for(var i=0;i<3;i++){fa[i].style.setProperty('--o',o[i].toFixed(3));fb[i].style.setProperty('--o',o[i].toFixed(3))}
  lb.style.setProperty('--lb',(1-sm3(.735,.775,q)).toFixed(3));one.style.setProperty('--o',sm3(.85,.93,q).toFixed(3))});

/* ── Живые часы: московское время на обычной шкале и на 32/52/52 ───── */
var wt=$('#wt'),on=false,mode=0,mx=0,seen=false,ha=[0,0,0],EASE=/*~*/0.09;
function msk(){var n=Date.now()+108e5;return(n%864e5)/1000}
function set(id,a){$(id).setAttribute('transform','rotate('+a.toFixed(3)+')')}
function near(c,t){var x=(t-c)%360;if(x>180)x-=360;if(x<-180)x+=360;return c+x}
var rain=$('#rain'),rx=rain.getContext('2d'),dr=[],rf=1,rh=0,rw=0,lt=0;
function rs(){var b=rain.getBoundingClientRect(),q=Math.min(w.devicePixelRatio||1,1.5);rw=b.width;rh=b.height;rain.width=rw*q;rain.height=rh*q;rx.setTransform(q,0,0,q,0,0);dr=[];var n=Math.round(rw/7);for(var i=0;i<n;i++)dr.push([Math.random()*rw*1.1,Math.random()*rh,.5+Math.random()])}
function drops(dt){var f=mode?/*~*/0.035:1;rf+=(f-rf)*Math.min(1,dt*(mode?11:3));rx.clearRect(0,0,rw,rh);rx.lineCap='round';
  for(var i=0;i<dr.length;i++){var p=dr[i],v=(700+500*p[2])*rf;p[1]+=v*dt;p[0]-=v*dt*.07;if(p[1]>rh+40){p[1]=-40;p[0]=Math.random()*rw*1.1}
    var L=3+26*p[2]*rf;rx.strokeStyle='rgba(176,198,214,'+(.12+.2*p[2]*(1.6-rf*.8)).toFixed(3)+')';rx.lineWidth=.7+p[2]*(1.7-rf);rx.beginPath();rx.moveTo(p[0],p[1]);rx.lineTo(p[0]+L*.07,p[1]-L);rx.stroke()}}
function tick(t){if(!seen)return;var dt=Math.min(.05,(t-lt)/1000||0);lt=t;var s=msk(),u=s/86400*86528,h=u/2704,m=u/52%52,z=u%52;
  $('#t24').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s/60)%60)+':'+p2(Math.floor(s)%60);
  $('#t32').textContent=p2(Math.floor(h))+':'+p2(Math.floor(m))+':'+p2(Math.floor(z));
  var g=mode?[h%16/16*360,m/52*360,Math.floor(z)/52*360]:[s/3600%12/12*360,s/60%60/60*360,Math.floor(s)%60/60*360];
  for(var i=0;i<3;i++){var to=near(ha[i],g[i]);ha[i]+=(to-ha[i])*(REDUCED?1:i===2?.3:EASE)}
  set('#hh',ha[0]);set('#hm',ha[1]);set('#hs',ha[2]);if(!REDUCED){drops(dt);requestAnimationFrame(tick)}else setTimeout(function(){requestAnimationFrame(tick)},1000)}
function sm(x){var n=$('#n32');n.classList.remove('go');if(x&&!mode&&!REDUCED){void n.offsetWidth;n.classList.add('go')}mode=x;wt.classList.toggle('x',!!x);$('#m0').setAttribute('aria-pressed',String(!x));$('#m1').setAttribute('aria-pressed',String(!!x))}
$('#m0').addEventListener('click',function(){sm(0)});$('#m1').addEventListener('click',function(){sm(1)});
see($('#mode'),function(v){if(v&&!seen){seen=true;rs();lt=performance.now();requestAnimationFrame(tick)}else if(!v)seen=false});
addEventListener('resize',function(){if(seen&&Math.abs(rain.getBoundingClientRect().width-rw)>2)rs()});

/* ── Главы ─────────────────────────────────────────────────────────── */
var c=1,turn=0,pn='air';
function place(n){var v=K.pl[n-1],b=$('#plc');if(v===pn)return;pn=v;var g=new Image();g.alt='';g.className='in';g.onload=function(){if(pn!==v)return;b.appendChild(g);setTimeout(function(){while(b.children.length>1)b.removeChild(b.firstChild)},1150)};g.src=R(K.img+'/pl-'+v+(innerWidth<900?'-9':'-16')+'.webp')}
/* Угол ставим атрибутом: CSS-поворот текста внутри SVG Safari считает от другого центра,
   и цифры уезжали в чужие секторы (владелец, 28.12.2026, с iPhone). */
var da=null,dn=0,dtx=$$('.sct text');
function dset(a){da=a;$('#dg').setAttribute('transform','rotate('+a.toFixed(2)+')');dtx.forEach(function(t){t.setAttribute('transform','translate('+t.dataset.x+' '+t.dataset.y+') rotate('+(-a).toFixed(2)+')')})}
function spin(to,now){$('#dh').setAttribute('transform','rotate('+(innerWidth<900?180:90)+')');cancelAnimationFrame(dn);if(now||REDUCED||da===null){dset(to);return}var a0=da,t0=performance.now();
  (function go(t){var k=cl((t-t0)/850);dset(a0+(to-a0)*(1-Math.pow(1-k,4)));if(k<1)dn=requestAnimationFrame(go)})(t0)}
function chap(n,first){c=(n+11)%12+1;var x=K.ch[c-1],g=$('.sct[data-c="'+c+'"]');$$('.sct').forEach(function(e){e.classList.toggle('on',e===g)});$$('.cl button').forEach(function(e){e.classList.toggle('on',+e.dataset.c===c)});
  turn=near(turn,+g.dataset.a);spin((innerWidth<900?180:90)-turn,first);$('#c-k').textContent=x[1];$('#c-t').textContent=x[0];$('#c-d').textContent=x[2];$('#c-n').textContent=c+' / 12';
  if(first)return;place(c);var f=$('.cf'),im=new Image();im.className='fr in';im.width=412;im.height=307;im.alt='Глава '+c+'. '+x[0]+': визуальный референс проекта';im.src=R(K.img+'/f'+p2(c)+'.webp');f.appendChild(im);setTimeout(function(){while(f.children.length>1)f.removeChild(f.firstChild)},560)}
$$('.sct,.cl button').forEach(function(e){e.addEventListener('click',function(){chap(+e.dataset.c)});if(e.classList.contains('sct'))e.addEventListener('keydown',function(v){if(v.key==='Enter'||v.key===' '){v.preventDefault();chap(+e.dataset.c)}})});
$('#c-p').addEventListener('click',function(){chap(c-1)});$('#c-x').addEventListener('click',function(){chap(c+1)});chap(1,true);addEventListener('resize',function(){chap(c,true)});
var tx=0,ty=0;$('#chapters').addEventListener('touchstart',function(e){tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});$('#chapters').addEventListener('touchend',function(e){var x=e.changedTouches[0].clientX-tx,y=e.changedTouches[0].clientY-ty;if(Math.abs(x)>56&&Math.abs(x)>Math.abs(y)*1.6)chap(c+(x<0?1:-1))},{passive:true});

/* ── Монтажный стол: ширина плана равна его секундам, черта едет по линейке ── */
var BS=[K.sh,K.tz],bn=0,bT=0,bi=-1,sp=false,bl=0,rl=$('#rl'),hd=$('#hd'),ap=$('#a-p'),stg=$('.stg');
function tot(){return BS[bn].reduce(function(n,x){return n+x[0]},0)}
function off(i){for(var n=0,k=0;k<i;k++)n+=BS[bn][k][0];return n}
function seek(t){var T=tot(),L=BS[bn],i=0,n=0;bT=Math.max(0,Math.min(T,t));while(i<L.length-1&&bT>=n+L[i][0]){n+=L[i][0];i++}
  hd.style.transform='translateX('+(bT/T*rl.clientWidth).toFixed(1)+'px)';$('#b-t').textContent=p2(Math.floor(bT/60))+':'+p2(Math.floor(bT%60));if(i===bi)return;bi=i;
  $$('.tl.on button').forEach(function(b,j){b.classList.toggle('on',j===i)});stg.classList.toggle('txt',!!bn);
  if(bn){$('#a-k').textContent='Тизер, часть '+(i+1)+' из '+L.length;$('#a-t').textContent=L[i][1];$('#a-d').textContent='План монтажа готов, ролик в разработке.'}
  else{$('#a-i').src=R(K.img+'/s'+(i+1)+'.webp');$('#a-i').alt='План '+(i+1)+': концепт-борд';$('#a-k').textContent='План '+(i+1)+' из '+L.length;$('#a-t').textContent=L[i][1];$('#a-d').textContent=L[i][2]}}
function stop(){sp=false;$('span',ap).textContent='Смотреть по хронометражу'}
function run(t){if(!sp)return;var dt=Math.min(.1,(t-bl)/1000);bl=t;if(bT+dt>=tot()){stop();seek(0);return}seek(bT+dt);requestAnimationFrame(run)}
ap.addEventListener('click',function(){if(sp){stop();return}sp=true;$('span',ap).textContent='Остановить';bl=performance.now();requestAnimationFrame(run)});
var dg=false;function dgo(e){var b=rl.getBoundingClientRect();seek((e.clientX-b.left)/b.width*tot())}
rl.addEventListener('pointerdown',function(e){dg=true;if(rl.setPointerCapture)rl.setPointerCapture(e.pointerId);dgo(e)});rl.addEventListener('pointermove',function(e){if(dg)dgo(e)});
['pointerup','pointercancel'].forEach(function(n){rl.addEventListener(n,function(){dg=false})});
$$('.tl button').forEach(function(b){b.addEventListener('click',function(e){if(!e.detail)seek(off(+b.dataset.s))})});
$$('[data-b]').forEach(function(b){b.addEventListener('click',function(){stop();bn=+b.dataset.b;$$('[data-b]').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});$$('.tl').forEach(function(x){x.classList.toggle('on',+x.dataset.l===bn)});bi=-1;seek(0)})});
seek(0);addEventListener('resize',function(){seek(bT)});

/* ── Дневник: сверху новости, которые выпустили в панели, дальше свои ── */
var nl=$('#n-l');function agoN(t){var s=Date.now()-t;return s<36e5?'Только что':s<864e5?'Сегодня':'Недавно'}
get('av-news-1',[]).filter(function(n){return n.st==='live'}).slice(0,4).reverse().forEach(function(n){var li=d.createElement('li'),b=d.createElement('button'),s=d.createElement('small'),h=d.createElement('b'),x=d.createElement('div'),p=d.createElement('p');b.type='button';b.dataset.p=n.p;s.textContent=agoN(n.at);h.textContent=n.t;p.textContent=n.b;x.appendChild(p);b.appendChild(s);b.appendChild(h);li.appendChild(b);li.appendChild(x);nl.insertBefore(li,nl.firstChild)});
function nws(li){var b=$('button',li);$$('li',nl).forEach(function(x){x.classList.toggle('on',x===li);$('button',x).setAttribute('aria-expanded',String(x===li))});var bx=$('#n-i'),np=b.dataset.p,u=np.slice(0,2)==='m:'?MAP[np]:R(K.img+'/pl-'+np+'-16.webp'),im=new Image();if(!u){if(!nws.w){nws.w=1;mload().then(function(){nws(li)})}return}if(bx.lastChild.getAttribute('src')===u)return;im.width=1280;im.height=720;im.alt='Место действия: концепт';im.className='in';im.src=u;bx.appendChild(im);setTimeout(function(){while(bx.children.length>1)bx.removeChild(bx.firstChild)},720)}
nl.addEventListener('click',function(e){var b=e.target.closest('button');if(b)nws(b.parentNode)});nws(nl.firstElementChild);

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

/* ── Стеклянная форма: капля перетекает к выбранному формату, блик проходит один раз ── */
var thb=$('#thb'),chp=$('.chp'),thr=null;
function drop(mv){var l=$('input:checked',chp).parentNode,n={x:l.offsetLeft,y:l.offsetTop,w:l.offsetWidth,h:l.offsetHeight},o=thr;if(!n.w)return;thb.style.width=n.w+'px';thb.style.height=n.h+'px';var to='translate('+n.x+'px,'+n.y+'px)';thb.style.transform=to;thr=n;
  if(mv&&o&&!REDUCED&&thb.animate)thb.animate([{transform:'translate('+o.x+'px,'+o.y+'px) scale('+o.w/n.w+','+o.h/n.h+')'},{offset:.62,transform:'translate('+(n.x+(n.x-o.x)*.035)+'px,'+(n.y+(n.y-o.y)*.035)+'px) scale(1.035,.95)'},{transform:to}],{duration:430,easing:'cubic-bezier(.22,.8,.24,1)'})}
chp.addEventListener('change',function(){drop(true)});addEventListener('resize',function(){drop()});drop();if(d.fonts&&d.fonts.ready)d.fonts.ready.then(function(){drop()});
see($('#fm'),function(v){if(v)$('#fm').classList.add('lit')},{threshold:.2});

/* ── Обращение: письмо собирается здесь, уходит из чата самим человеком ── */
$('#fm').addEventListener('submit',function(e){e.preventDefault();var f=e.target,o=f.org.value.trim(),k=f.contact.value.trim(),m=f.msg.value.trim(),er=$('#fe');
  if(!o||k.length<4){er.textContent=!o?'Напишите организацию или имя':'Оставьте телефон, почту или ник, чтобы автор мог ответить';(o?f.contact:f.org).focus();return}er.textContent='';
  var L=get('av-leads-1',[]);L.unshift({id:Date.now(),at:Date.now(),role:f.role.value,org:o,contact:k,msg:m,st:0});put('av-leads-1',L.slice(0,20));
  var t='Здравствуйте, Игорь! Пишу по проекту «AIДВОКАТ».\nФормат: '+f.role.value+'\nКто: '+o+'\nСвязь: '+k+(m?'\n'+m:'');
  w.open('https://t.me/'+K.tg+'?text='+encodeURIComponent(t),'_blank','noopener');toast('Письмо готово: нажмите «Отправить» в Telegram')});

/* ── Визит для «Статистики» панели: только этот браузер, наружу ничего ── */
if(!PRE&&w.self===w.top){var V={at:Date.now(),s:[]};$$('main>section[id]').forEach(function(e){see(e,function(v){if(!v||V.s.indexOf(e.id)>=0)return;V.s.push(e.id);var L=get('av-vis-1',[]).filter(function(x){return x.at!==V.at});V.t=Date.now()-V.at;L.unshift(V);put('av-vis-1',L.slice(0,20))},{rootMargin:'-30% 0px -30% 0px'})})}

/* ── Конструктор DevUz ─────────────────────────────────────────────── */
var cfg=get('av-cfg-1',{});if(PRE)cfg.fly=false;var bx=$$('[data-add]');function mo(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' $'}
function ap2(){var s=0,n=0;bx.forEach(function(b){var id=b.getAttribute('data-add'),v=cfg[id]!==false;b.checked=v;H.classList.toggle('off-'+id,!v);if(v){n++;s+=K.add.filter(function(a){return a.id===id})[0].p}});$('#adds').textContent=mo(s);$('#addn').textContent='('+n+')';$('#total').textContent=mo(K.base+s);if(!PRE)put('av-cfg-1',cfg)}
bx.forEach(function(b){b.addEventListener('change',function(){var y=b.getBoundingClientRect().top;cfg[b.getAttribute('data-add')]=b.checked;ap2();if(b.getAttribute('data-add')==='cms')build();hw=0;hsFix();var z=b.getBoundingClientRect().top;if(Math.abs(z-y)>1)scrollBy(0,z-y)})});
$('#allon').addEventListener('click',function(){cfg={};ap2();hw=0;hsFix()});ap2();
$('#copy').addEventListener('click',function(){var a=[K.baseT+': '+mo(K.base)];K.add.forEach(function(x){if(cfg[x.id]!==false)a.push(x.t+': '+mo(x.p))});a.push('Итого: '+$('#total').textContent);var ok=function(){toast('Выбор скопирован')};if(navigator.clipboard)navigator.clipboard.writeText(a.join('\n')).then(ok,ok);else ok()});
var t0=get('av-offer-1',0);if(!t0){t0=Date.now();put('av-offer-1',t0)}
(function cd(){var s=Math.max(0,Math.floor((t0+K.hours*36e5-Date.now())/1000));$('#cd').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s/60)%60)+':'+p2(s%60);if(s)setTimeout(cd,1000)})();
})();
