/* ── Конструктор: порядок, тексты, свои разделы и кадры из панели. ?preview=1 показывает черновик ── */
var PRE=/[?&]preview=1/.test(location.search),SK=PRE?'av-site-d':'av-site-1',main=$('main'),DEF=K.secs.filter(function(s){return!s.fix}).map(function(s){return s.id}),bt9=0;
if(PRE)H.classList.add('pre');
function EH(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
/* Раздел, которого нет в сохранённом порядке, встаёт за своим соседом по умолчанию. */
function order(o,own){var all=DEF.concat(own),r=(o||DEF).filter(function(x,i,a){return all.indexOf(x)>=0&&a.indexOf(x)===i});DEF.forEach(function(x,i){if(r.indexOf(x)<0){var p=i?r.indexOf(DEF[i-1]):-1;r.splice(p+1,0,x)}});own.forEach(function(x){if(r.indexOf(x)<0)r.splice(Math.max(0,r.indexOf('partners')),0,x)});return r}
function fig(m,alt){if(!m)return'';if(m.slice(0,2)==='m:')return'<div class="mm" data-m="'+EH(m)+'" data-alt="'+EH(alt)+'"></div>';return'<img src="'+EH(mref(m))+'" loading="lazy" alt="'+EH(alt)+'">'}
function ownSec(x){var e=d.createElement('section'),m=(x.m||[]).slice(0,x.l==='grid'?8:1),t='<div class="ot">'+(x.k?'<p class="k">'+EH(x.k)+'</p>':'')+'<h2>'+EH(x.h||'Новый раздел')+'</h2>'+String(x.p||'').split(/\n{2,}/).filter(Boolean).map(function(p){return'<p>'+EH(p)+'</p>'}).join('')+(x.b?'<a class="btn r" href="#partners">Обсудить участие</a>':'')+'</div>',f=m.length?'<div class="om">'+m.map(function(y){return fig(y,x.h||'')}).join('')+'</div>':'';
  e.id=x.id;e.className='sec own l-'+(m.length?x.l||'right':'text')+(x.th==='p'?' pap':'');e.innerHTML=x.l==='bg'&&f?f+'<div class="w">'+t+'</div>':'<div class="w">'+(x.l==='left'?f+t:t+f)+'</div>';return e}
function build(){var S=(get('av-cfg-1',{}).cms===false?null:get(SK,null))||{},own=S.own||[],nav=$('.top nav');
  $$('.own',main).forEach(function(e){main.removeChild(e)});$$('[data-own]',nav).forEach(function(e){nav.removeChild(e)});RP=S.r||{};
  K.secs.forEach(function(s){var e=d.getElementById(s.id);e.classList.toggle('gone',!!(S.h&&S.h[s.id]));['h','p'].forEach(function(k){var x=s[k]&&$(s[k],e);if(!x)return;if(x.dataset.o0==null)x.dataset.o0=x.innerHTML;var v=S.t&&S.t[s.id]&&S.t[s.id][k];if(v)x.textContent=v;else if(x.innerHTML!==x.dataset.o0)x.innerHTML=x.dataset.o0})});
  own.forEach(function(x){var e=ownSec(x);if(S.h&&S.h[x.id])e.classList.add('gone');main.appendChild(e);if(x.nav){var a=d.createElement('a');a.href='#'+x.id;a.dataset.own='1';a.textContent=(x.h||'Раздел').slice(0,18);nav.appendChild(a)}});
  order(S.o,own.map(function(x){return x.id})).forEach(function(id){main.insertBefore(d.getElementById(id),$('#titles'))});
  $$('a',nav).forEach(function(a){var t=d.getElementById(a.getAttribute('href').slice(1));a.classList.toggle('gone',!t||t.classList.contains('gone'))});
  if(JSON.stringify(S).indexOf('m:')>0||Object.keys(RP).length||(get('av-news-1',[])||[]).some(function(n){return/^m:/.test(n.p)}))mload().then(paint);else paint()}
/* Кадры: замены на сайте и файлы своих разделов. */
function paint(){$$('img,source',main).forEach(function(e){if(e.closest('.own'))return;var a=e.tagName==='SOURCE'?'srcset':'src',u=e.dataset.s0||e.getAttribute(a)||'';if(!mkey(u))return;var v=R(u);if(v!==u||e.dataset.s0){e.dataset.s0=u;if(e.getAttribute(a)!==v)e.setAttribute(a,v)}});
  $$('.mm',main).forEach(function(b){var m=b.dataset.m,u=MAP[m],x;if(!u||b.firstChild)return;x=d.createElement(TY[m]==='v'?'video':'img');x.src=u;if(TY[m]==='v'){x.muted=true;x.loop=true;x.playsInline=true;x.controls=!b.closest('.l-bg');x.setAttribute('playsinline','');see(x,function(v){if(v&&!REDUCED){var p=x.play();if(p&&p.catch)p.catch(function(){})}else x.pause()})}else x.alt=b.dataset.alt;b.appendChild(x)})}
addEventListener('storage',function(e){if(e.key!==SK)return;clearTimeout(bt9);bt9=setTimeout(function(){build();dispatchEvent(new Event('resize'))},60)});
addEventListener('message',function(e){if(e.origin!==location.origin||!e.data||!e.data.av)return;var x=d.getElementById(String(e.data.av));if(!x||x.classList.contains('gone'))return;scrollTo(0,pageYOffset+x.getBoundingClientRect().top)});
