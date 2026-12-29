(function(){
var d=document,w=window,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};
var K=JSON.parse($('#kt-k').textContent),H=d.documentElement,REDUCED=!!(w.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
H.classList.add('js');
function get(k,z){try{var v=localStorage.getItem(k);return v?JSON.parse(v):z}catch(e){return z}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function p2(n){n=String(n);return n.length<2?'0'+n:n}
function cl(x){return x<0?0:x>1?1:x}
function sm3(a,b,p){var x=cl((p-a)/(b-a));return x*x*(3-2*x)}
var tt=0;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},2600)}
/* Шапка прячется при любой прокрутке и возвращается через 3 с после остановки. */
var top=$('.top'),IDLE=3000,it=0;
addEventListener('scroll',function(){clearTimeout(it);if(!top.contains(d.activeElement))top.classList.add('hide');it=setTimeout(function(){top.classList.remove('hide')},IDLE)},{passive:true});
/* Высоты сцен в пикселях: в браузере Telegram vh прыгает при смене направления. */
var hs=$('.hs'),hw=0;if(!REDUCED)H.classList.add('st');
function hsFix(){if(REDUCED||innerWidth===hw)return;hw=innerWidth;H.style.setProperty('--H',innerHeight+'px');hs.style.height='';if(!H.classList.contains('off-fly'))hs.style.height=Math.round((innerWidth<900?8.5:9.5)*innerHeight)+'px'}
hsFix();addEventListener('resize',hsFix);
__NEK_SCENE__;
var dp=$('.dp');addEventListener('scroll',function(){var r=hs.getBoundingClientRect(),s=r.height-innerHeight;if(K.hub&&s>0&&-r.top>s*.85)try{sessionStorage.setItem('kt-fly','1')}catch(e){}if(r.bottom>0&&s>0)dp.style.setProperty('--dp',cl(-r.top/s).toFixed(3))},{passive:true});
function see(el,f,o){if(!el)return;if(!('IntersectionObserver'in w)){f(true);return}new IntersectionObserver(function(es){es.forEach(function(e){f(e.isIntersecting)})},o||{}).observe(el)}
$$('.rv').forEach(function(e){see(e,function(v){if(v)e.classList.add('on')},{rootMargin:'0px 0px -10% 0px'})});
/* Экран липнет, прокрутка только читается. */
function stage(el,draw){if(REDUCED||!el)return;var cur=-9,raf=0;
  function want(){var b=el.getBoundingClientRect();return cl(-b.top/Math.max(1,b.height-innerHeight))}
  function go(){raf=0;var t=want(),dl=t-cur;if(cur===-9||Math.abs(dl)<.0004)cur=t;else cur+=dl*/*~*/0.18;draw(cur);if(cur!==t)raf=requestAnimationFrame(go)}
  function poke(){var b=el.getBoundingClientRect();if(b.bottom<-200||b.top>innerHeight+200){cur=-9;return}if(!raf)raf=requestAnimationFrame(go)}
  addEventListener('scroll',poke,{passive:true});addEventListener('resize',poke);go()}

/* ── Лампа: круг едет, картинка внутри едет обратно, поэтому стоит на месте ── */
var box=$('#box'),beam=$('#beam'),bi=$('img',beam),bw=0,bh=0,D=0,bx=.3,by=.4,tx=.3,ty=.4,own=false,vis=false,braf=0,lamp=true;
function bsize(){bw=box.clientWidth;bh=box.clientHeight;D=beam.clientWidth;beam.style.setProperty('--W',bw+'px');beam.style.setProperty('--Hh',bh+'px')}
function bset(){var x=bx*bw-D/2,y=by*bh-D/2;beam.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px)';bi.style.transform='translate('+(-x).toFixed(1)+'px,'+(-y).toFixed(1)+'px)'}
function bgo(t){braf=0;if(!vis||!lamp)return;if(!own&&!REDUCED){var q=t/1000;tx=.5+.33*Math.sin(q*.42);ty=.5+.24*Math.sin(q*.67+1)}bx+=(tx-bx)*/*~*/0.09;by+=(ty-by)*/*~*/0.09;bset();if(!REDUCED||Math.abs(tx-bx)+Math.abs(ty-by)>.001)braf=requestAnimationFrame(bgo)}
function bpoke(){if(!braf&&vis&&lamp)braf=requestAnimationFrame(bgo)}
function bat(e){var r=box.getBoundingClientRect();own=true;tx=cl((e.clientX-r.left)/r.width);ty=cl((e.clientY-r.top)/r.height);bpoke()}
box.addEventListener('pointermove',bat);box.addEventListener('pointerdown',bat);
function light(on){lamp=on;box.classList.toggle('lampon',on);$('#l1').setAttribute('aria-pressed',String(on));$('#l0').setAttribute('aria-pressed',String(!on));bpoke()}
$('#l1').addEventListener('click',function(){light(true)});$('#l0').addEventListener('click',function(){light(false)});
addEventListener('resize',function(){bsize();bset()});
see(box,function(v){vis=v;if(v){bsize();bset();bpoke()}});
var lit=false;see(box,function(v){if(v&&!lit){lit=true;setTimeout(function(){if(lamp)light(true)},350)}},{threshold:.35});

/* ── 300 000 м: лента керна едет, в щели посередине она же под лампой ── */
$('#rep').addEventListener('click',function(){H.classList.remove('off-fly','seen');hw=0;hsFix();scrollTo(0,2)});
var r1=$('#rl'),r2=$('#rl2'),slot=$('.slot'),mn=$('#mn'),sep=K.l==='ru'?'\u00a0':',';
stage($('#met'),function(p){var q=.1+.9*sm3(0,.9,p),x=(r1.scrollWidth-innerWidth)*q;r1.style.transform='translate3d('+(-x).toFixed(1)+'px,0,0)';r2.style.transform='translate3d('+(-x-slot.offsetLeft).toFixed(1)+'px,0,0)';mn.textContent=String(Math.round(q*300)*1000).replace(/\B(?=(\d{3})+(?!\d))/g,sep);$('#mb').style.setProperty('--p',q.toFixed(3))});

/* ── Путь металла ── */
var mg=$('#mg'),ar=$$('.it article'),nb=$$('.nv button'),ci=0;
function item(i){if(i===ci)return;ci=i;ar.forEach(function(a,k){a.classList.toggle('on',k===i)});nb.forEach(function(b,k){if(k===i)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current')})}
stage(mg,function(p){item(Math.min(ar.length-1,Math.floor(p*ar.length)))});
nb.forEach(function(b,i){b.addEventListener('click',function(){var r=mg.getBoundingClientRect(),s=r.height-innerHeight;if(s>0)scrollTo(0,pageYOffset+r.top+s*(i+.5)/ar.length);else item(i)})});

/* ── Обращение: письмо собирается здесь, отправляет человек ── */
var fm=$('#fm');$$('[name=role]').forEach(function(r){r.addEventListener('change',function(){$('#ml').textContent=r.dataset.h})});
$$('a[href="#contact"]').forEach(function(a){a.addEventListener('click',function(){var r=$('[value=inv]',fm);r.checked=true;$('#ml').textContent=r.dataset.h})});
fm.addEventListener('submit',function(e){e.preventDefault();var o=fm.org.value.trim(),k=fm.contact.value.trim(),m=fm.msg.value.trim(),er=$('#fe'),i=K.roles.indexOf(fm.role.value);
  if(!o||!/(@.+\.)|(\d.*){7}/.test(k)){er.textContent=!o?K.tx.e1:K.tx.e2;(o?fm.contact:fm.org).focus();return}er.textContent='';
  var L=get('kt-leads-1',[]);L.unshift({id:Date.now(),at:Date.now(),role:fm.role.value,org:o,contact:k,msg:m,st:0});put('kt-leads-1',L.slice(0,20));
  location.href='mailto:'+K.mail+'?subject='+encodeURIComponent(K.rn[i]+': '+o)+'&body='+encodeURIComponent((m?m+'\n\n':'')+o+'\n'+k);toast(K.tx.ok)});

/* ── Конструктор DevUz ── */
var of=$('#offer');addEventListener('scroll',function(){H.classList.toggle('deal',of.getBoundingClientRect().top<innerHeight*.5)},{passive:true});
var cfg=get('kt-cfg-1',{}),bxs=$$('[data-add]');function mo(n){return String(n).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' $'}
function ap2(){var s=0,n=0;bxs.forEach(function(b){var id=b.getAttribute('data-add'),v=cfg[id]!==false;b.checked=v;H.classList.toggle('off-'+id,!v);if(v){n++;s+=K.add.filter(function(a){return a.id===id})[0].p}});$('#adds').textContent=mo(s);$('#addn').textContent='('+n+')';$('#total').textContent=mo(K.base+s);put('kt-cfg-1',cfg)}
bxs.forEach(function(b){b.addEventListener('change',function(){var y=b.getBoundingClientRect().top;cfg[b.getAttribute('data-add')]=b.checked;ap2();hw=0;hsFix();var z=b.getBoundingClientRect().top;if(Math.abs(z-y)>1)scrollBy(0,z-y)})});
$('#allon').addEventListener('click',function(){cfg={};ap2();hw=0;hsFix()});ap2();
$('#copy').addEventListener('click',function(){var a=[K.baseT+': '+mo(K.base)];K.add.forEach(function(x){if(cfg[x.id]!==false)a.push(x.t+': '+mo(x.p))});a.push('Итого: '+$('#total').textContent);var ok=function(){toast('Выбор скопирован')};if(navigator.clipboard)navigator.clipboard.writeText(a.join('\n')).then(ok,ok);else ok()});
var t0=get('kt-offer-1',0);if(!t0){t0=Date.now();put('kt-offer-1',t0)}
(function cd(){var s=Math.max(0,Math.floor((t0+K.hours*36e5-Date.now())/1000));$('#cd').textContent=p2(Math.floor(s/3600))+':'+p2(Math.floor(s/60)%60)+':'+p2(s%60);if(s)setTimeout(cd,1000)})();
})();
