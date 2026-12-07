/* Сайт клиники MEDICANA в макете. Запись — мастер на странице: направление
   → врач → день и время → данные → оплата (Click, Payme, Uzum, карта или в
   клинике). Всё хранится в браузере: запись — md-book-1, её видит панель;
   статус от панели — md-status-1, цены из панели — md-prices-1, тумблеры
   конструктора — md-cfg-1. Наружу ничего не уходит, деньги не списываются.
   Прокрутку только читаем. */
(function(){
var d=document,w=window,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};
var D=JSON.parse($('#md-data').textContent),T=D.t;
var RM=w.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
function get(k,def){try{var v=localStorage.getItem(k);return v?JSON.parse(v):def}catch(e){return def}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function sum(n){return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,' ')+' '+T.sum}
function pad(n){return(n<10?'0':'')+n}
var toastT=0;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('on')},2600)}

/* Шапка: прячется при любой прокрутке, возвращается через 3 с после последнего события. */
var top=$('.top'),IDLE=3000,idleT=0;
function headIdle(){if(!top)return;clearTimeout(idleT);
  if(!top.contains(d.activeElement))top.classList.add('hide');
  idleT=setTimeout(function(){top.classList.remove('hide')},IDLE)}
addEventListener('scroll',headIdle,{passive:true});

/* Появление блоков и лёгкий параллакс фото первого экрана. */
var io='IntersectionObserver'in w?new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add('on');io.unobserve(e.target)}})},{rootMargin:'0px 0px -8% 0px'}):null;
$$('.rise,.pop,.slide').forEach(function(e){if(io&&!RM)io.observe(e);else e.classList.add('on')});
var par=$$('[data-par]'),parT=0;
function parallax(){parT=0;var y=scrollY;if(y>innerHeight*1.2)return;par.forEach(function(e){e.style.transform='translate3d(0,'+(y*+e.getAttribute('data-par')).toFixed(1)+'px,0)'})}
if(!RM&&par.length)addEventListener('scroll',function(){if(!parT)parT=requestAnimationFrame(parallax)},{passive:true});

/* Тумблеры конструктора: выключенный доп — блока нет. */
var cfg=get('md-cfg-1',{});
$$('[data-addon]').forEach(function(b){if(cfg[b.getAttribute('data-addon')]===false)b.classList.add('off')});
var PAY=cfg.pay!==false;

/* Цены приёма: из панели, иначе пример по рынку. */
var prices=get('md-prices-1',{});
function priceOf(id){var x=D.dirs.filter(function(a){return a.id===id})[0];return prices[id]||(x?x.p:0)}
function dirOf(id){return D.dirs.filter(function(a){return a.id===id})[0]}
function docOf(id){return D.docs.filter(function(a){return a.id===id})[0]}
function ava(doc,cls){return doc.photo?'<img'+(cls?' class="'+cls+'"':'')+' src="'+D.img+'/dr-'+doc.id+'.webp" width="480" height="600" alt="" loading="lazy">':'<span class="av" aria-hidden="true">'+esc(doc.init)+'</span>'}

/* Демо-расписание: окна по 30 минут 9:00-17:30, занятость из одного зерна,
   воскресенье выходной. Клиника ведёт своё в панели. */
function seed(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
var TIMES=[];for(var h=9;h<18;h++){TIMES.push(pad(h)+':00');TIMES.push(pad(h)+':30')}
function dayKey(dt){return dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate())}
function days(){var a=[],dt=new Date();dt.setHours(0,0,0,0);for(var i=0;a.length<12;i++){var x=new Date(dt.getTime()+i*864e5);a.push(x)}return a}
function taken(doc,dk,tm){var mine=get('md-book-1',[]).some(function(b){return b.doc===doc&&b.day===dk&&b.time===tm&&b.st!=='off'});return mine||seed(doc+dk+tm)%100<(/*~*/46)}
function past(dt,tm){var n=new Date();if(dayKey(dt)!==dayKey(n))return false;var p=tm.split(':');return +p[0]*60+ +p[1]<n.getHours()*60+n.getMinutes()+30}
function dayLabel(dt){var n=new Date();n.setHours(0,0,0,0);var k=Math.round((dt-n)/864e5);return k===0?T.today:k===1?T.tomorrow:D.wd[dt.getDay()]+', '+dt.getDate()+' '+D.mon[dt.getMonth()]}

/* ── Мастер записи ── */
var S={step:0,dir:'',doc:'',day:'',time:'',name:'',tel:'',note:'',pay:''};
var bk=$('#bk'),panes=$$('.pane',bk),stepsEl=$$('.steps li',bk),next=$('#bk-next'),back=$('#bk-back');
var STEPS=PAY?5:4;
if(!PAY){stepsEl[4].remove();stepsEl.pop()}
function drawDirs(){$('#o-dir').innerHTML=D.dirs.map(function(a){return'<button type="button" class="opt" data-dir="'+a.id+'" aria-pressed="'+(S.dir===a.id)+'">'+(D.icons[a.icon]||'')+'<span>'+esc(a.n)+'</span></button>'}).join('')}
function docsFor(dir){return D.docs.filter(function(x){return!dir||x.dirs.indexOf(dir)>=0})}
function drawDocs(){var list=docsFor(S.dir),h='';
  h+='<button type="button" class="doc" data-doc="any" aria-pressed="'+(S.doc==='any')+'"><span class="av" aria-hidden="true">+</span><span><b>'+esc(T.any)+'</b><small>'+esc(list.length?T.anyS:T.noDoc)+'</small></span></button>';
  list.forEach(function(x){var free=firstFree(x.id);h+='<button type="button" class="doc" data-doc="'+x.id+'" aria-pressed="'+(S.doc===x.id)+'">'+ava(x)+'<span><b>'+esc(x.n)+'</b><small>'+esc(x.t)+'</small></span>'+(free?'<em>'+esc(free)+'</em>':'')+'</button>'});
  $('#o-doc').innerHTML=h}
function firstFree(doc){var ds=days();for(var i=0;i<ds.length;i++){if(ds[i].getDay()===0)continue;for(var j=0;j<TIMES.length;j++){var tm=TIMES[j];if(!past(ds[i],tm)&&!taken(doc,dayKey(ds[i]),tm))return dayLabel(ds[i])+', '+tm}}return''}
function drawDays(){var doc=S.doc==='any'?'any-'+S.dir:S.doc;$('#o-day').innerHTML=days().map(function(dt){var k=dayKey(dt),off=dt.getDay()===0;return'<button type="button" class="day" data-day="'+k+'" aria-pressed="'+(S.day===k)+'"'+(off?' disabled':'')+'><small>'+D.wd[dt.getDay()]+'</small><b>'+dt.getDate()+'</b><small>'+D.mon[dt.getMonth()]+'</small></button>'}).join('');
  var dt=S.day?days().filter(function(x){return dayKey(x)===S.day})[0]:null;
  $('#o-time').innerHTML=dt?TIMES.map(function(tm){var no=past(dt,tm)||taken(doc,S.day,tm);return'<button type="button" class="tm" data-time="'+tm+'" aria-pressed="'+(S.time===tm)+'"'+(no?' disabled':'')+'>'+tm+'</button>'}).join(''):'<p class="note">'+esc(T.noTime)+'</p>'}
function drawPay(){var h='';if(PAY)T.pay.forEach(function(p){h+='<button type="button" class="pm" data-pay="'+p[0]+'" aria-pressed="'+(S.pay===p[0])+'"><span class="pl pl-'+p[0]+'">'+esc(p[1])+'</span><small>'+esc(p[2])+'</small></button>'});
  h+='<button type="button" class="pm clinic" data-pay="clinic" aria-pressed="'+(S.pay==='clinic')+'"><b>'+esc(T.clinic)+'</b><small>'+esc(T.clinicS)+'</small></button>';
  $('#o-pay').innerHTML=h;$('#pay-note').textContent=PAY?T.payNote:T.payOff}
function okStep(){switch(S.step){case 0:return!!S.dir;case 1:return!!S.doc;case 2:return!!(S.day&&S.time);case 3:return true;case 4:return!!S.pay}return false}
function summary(){var a=dirOf(S.dir),doc=S.doc&&S.doc!=='any'?docOf(S.doc):null;
  $('#s-dir').textContent=a?a.n:'·';$('#s-doc').textContent=doc?doc.n:S.doc==='any'?T.any:'·';
  var dt=S.day?days().filter(function(x){return dayKey(x)===S.day})[0]:null;$('#s-time').textContent=dt&&S.time?dayLabel(dt)+', '+S.time:'·';
  $('#s-px').textContent=a?sum(priceOf(a.id)):'·'}
function go(n){S.step=n;panes.forEach(function(p){p.classList.toggle('on',+p.getAttribute('data-step')===n)});
  stepsEl.forEach(function(li,i){li.classList.toggle('on',i<=n)});
  $('#bk-t').textContent=T.steps[n];$('#bk-n').textContent=(n+1)+' / '+STEPS;
  if(n===0)drawDirs();if(n===1)drawDocs();if(n===2)drawDays();if(n===4)drawPay();
  back.disabled=n===0;var last=n===STEPS-1;
  $('#bk-go').textContent=last?(S.pay&&S.pay!=='clinic'?T.payN+' '+sum(priceOf(S.dir)):T.confirm):T.next;
  next.disabled=!okStep();summary()}
function refreshNext(){next.disabled=!okStep();var last=S.step===STEPS-1;if(last)$('#bk-go').textContent=S.pay&&S.pay!=='clinic'?T.payN+' '+sum(priceOf(S.dir)):T.confirm;summary()}
bk.addEventListener('click',function(e){var b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.hasAttribute('data-dir')){if(S.dir!==b.getAttribute('data-dir')){S.doc='';S.day='';S.time=''}S.dir=b.getAttribute('data-dir');drawDirs();refreshNext();setTimeout(function(){if(S.step===0)go(1)},220)}
  else if(b.hasAttribute('data-doc')){S.doc=b.getAttribute('data-doc');S.time='';drawDocs();refreshNext();setTimeout(function(){if(S.step===1)go(2)},220)}
  else if(b.hasAttribute('data-day')){S.day=b.getAttribute('data-day');S.time='';drawDays();refreshNext()}
  else if(b.hasAttribute('data-time')){S.time=b.getAttribute('data-time');drawDays();refreshNext()}
  else if(b.hasAttribute('data-pay')){S.pay=b.getAttribute('data-pay');drawPay();refreshNext()}});
/* Телефон: +998 и маска 90 123 45 67. */
var tel=$('#f-tel');
tel.addEventListener('focus',function(){if(!tel.value)tel.value='+998 '});
tel.addEventListener('input',function(){var x=tel.value.replace(/\D/g,'');if(x.indexOf('998')===0)x=x.slice(3);x=x.slice(0,9);var o='+998';if(x.length)o+=' '+x.slice(0,2);if(x.length>2)o+=' '+x.slice(2,5);if(x.length>5)o+=' '+x.slice(5,7);if(x.length>7)o+=' '+x.slice(7,9);tel.value=o});
function checkMe(){var ok=true,nm=$('#f-name').value.trim(),dg=tel.value.replace(/\D/g,'');
  $('#e-name').textContent=nm.length<2?(ok=false,T.eName):'';$('#e-tel').textContent=dg.length!==12?(ok=false,T.eTel):'';
  if(ok){S.name=nm;S.tel=tel.value;S.note=$('#f-note').value.trim()}return ok}
back.addEventListener('click',function(){if(S.step>0)go(S.step-1)});
next.addEventListener('click',function(){if(S.step===3&&!checkMe())return;
  if(S.step<STEPS-1){go(S.step+1);return}
  if(!PAY)S.pay='clinic';
  if(S.pay==='clinic')finish(false);else payFlow()});
$('#o-me').addEventListener('submit',function(e){e.preventDefault();next.click()});

/* ── Лист: оплата, чек, «Моя запись» ── */
var sheet=$('#sheet'),lastFocus=null;
function open(title,html){lastFocus=d.activeElement;$('#shh').textContent=title;$('#shb').innerHTML=html;sheet.classList.add('on');var f=$('.x',sheet);if(f)f.focus()}
function close(){sheet.classList.remove('on');if(lastFocus&&lastFocus.focus)lastFocus.focus()}
sheet.addEventListener('click',function(e){if(e.target.closest('[data-close]'))close()});
addEventListener('keydown',function(e){if(e.key==='Escape'&&sheet.classList.contains('on'))close()});
function wayName(p){var x=T.pay.filter(function(a){return a[0]===p})[0];return x?x[1]:T.clinic}
/* Код из SMS: клетки заливаются по очереди, верный — замок открывается,
   неверный — встряска. Демо-код написан под полем. */
function payFlow(){var code=String(1000+seed(S.tel+S.time)%9000),app=S.pay!=='card';
  var h='<div class="ctr"><div class="lock" id="lk">'+D.lock+'</div></div>';
  if(!app)h+='<div class="card-f"><div class="fld"><label for="c-n">'+esc(T.cardN)+'</label><input id="c-n" inputmode="numeric" autocomplete="cc-number" placeholder="8600 0000 0000 0000"></div><div class="fld"><label for="c-e">'+esc(T.cardE)+'</label><input id="c-e" inputmode="numeric" autocomplete="cc-exp" placeholder="12/29"></div></div>';
  h+='<p class="ctr"><b>'+esc(app?T.appT:T.codeT)+'</b><br><span class="mu small">'+esc(app?T.appS:T.codeS+' '+S.tel)+'</span></p>';
  h+='<div class="otp" id="otp"><span></span><span></span><span></span><span></span><input id="otp-i" inputmode="numeric" autocomplete="one-time-code" maxlength="4" aria-label="'+esc(T.codeT)+'"></div>';
  h+='<p class="ctr mu small">'+esc(T.codeDemo)+': <b>'+code+'</b></p>';
  open(wayName(S.pay)+' · '+sum(priceOf(S.dir)),h);
  var inp=$('#otp-i'),cells=$$('#otp span');setTimeout(function(){inp.focus()},300);
  var cn=$('#c-n');if(cn)cn.addEventListener('input',function(){cn.value=cn.value.replace(/\D/g,'').slice(0,16).replace(/(\d{4})(?=\d)/g,'$1 ')});
  inp.addEventListener('input',function(){var v=inp.value.replace(/\D/g,'').slice(0,4);inp.value=v;
    cells.forEach(function(c,i){c.textContent=v[i]||'';c.classList.toggle('f',i===v.length);c.classList.remove('ok')});
    if(v.length===4){if(v===code){cells.forEach(function(c,i){setTimeout(function(){c.classList.add('ok')},i*90)});setTimeout(function(){$('#lk').classList.add('open')},380);setTimeout(function(){finish(true)},1100)}
      else{var o=$('#otp');o.classList.remove('bad');void o.offsetWidth;o.classList.add('bad');toast(T.codeBad);setTimeout(function(){inp.value='';cells.forEach(function(c){c.textContent=''})},450)}}})}
function finish(paid){var a=dirOf(S.dir),doc=S.doc!=='any'?docOf(S.doc):null,list=get('md-book-1',[]);
  var no='MD-'+(1000+seed(S.tel+S.day+S.time)%9000),dt=days().filter(function(x){return dayKey(x)===S.day})[0];
  var b={id:no,at:Date.now(),dir:S.dir,doc:S.doc,day:S.day,time:S.time,name:S.name,tel:S.tel,note:S.note,pay:paid?S.pay:'',sum:priceOf(S.dir),st:paid?'paid':'new'};
  list=list.filter(function(x){return x.id!==no});list.unshift(b);put('md-book-1',list);
  var h='<div class="ctr"><div class="done-ic">'+D.check+'</div><p><b>'+esc(paid?T.paid:T.booked)+'</b><br><span class="mu small">'+esc(T.wait)+'</span></p></div>';
  h+='<div class="receipt"><div class="rr"><span>'+esc(T.rNo)+'</span><b>'+no+'</b></div><div class="rr"><span>'+esc(T.steps[0])+'</span><b>'+esc(a.n)+'</b></div><div class="rr"><span>'+esc(T.rDoc)+'</span><b>'+esc(doc?doc.n:T.any)+'</b></div><div class="rr"><span>'+esc(T.rTime)+'</span><b>'+esc(dayLabel(dt)+', '+S.time)+'</b></div>'+(paid?'<div class="rr"><span>'+esc(T.rWay)+'</span><b>'+esc(wayName(S.pay))+'</b></div>':'')+'<div class="rr"><span>'+esc(T.rSum)+'</span><b>'+sum(b.sum)+'</b></div></div>';
  h+='<div class="hero-act"><button type="button" class="btn btn-a" data-close>'+esc(T.done)+'</button><button type="button" class="btn btn-l" id="to-my">'+esc(T.my)+'</button></div>';
  open(paid?T.receipt:T.booked,h);$('#to-my').addEventListener('click',myList);
  S={step:0,dir:'',doc:'',day:'',time:'',name:'',tel:'',note:'',pay:''};$('#o-me').reset();go(0);mineDot();drawSlots()}

/* «Моя запись»: статус от панели главнее записанного на сайте. */
function stOf(b){var s=get('md-status-1',{});return s[b.id]||b.st}
function myList(){var list=get('md-book-1',[]),h='';
  if(!list.length)h='<p class="mu">'+esc(T.myEmpty)+'</p>';
  else h='<div class="mylist">'+list.map(function(b){var a=dirOf(b.dir),doc=b.doc!=='any'?docOf(b.doc):null,st=stOf(b),dt=days().filter(function(x){return dayKey(x)===b.day})[0];
    return'<div class="myi"><div><span class="st '+st+'">'+esc(T.st[st]||st)+'</span></div><b>'+esc(a?a.n:'')+'</b><span>'+esc(doc?doc.n:T.any)+'</span><span class="mu">'+esc((dt?dayLabel(dt):b.day)+', '+b.time)+' · '+b.id+'</span>'+(st==='off'||st==='came'?'':'<div class="ra"><button type="button" class="btn btn-l btn-s" data-cancel="'+b.id+'">'+esc(T.cancel)+'</button></div>')+'</div>'}).join('')+'</div>';
  open(T.my,h)}
$('#shb').addEventListener('click',function(e){var c=e.target.closest('[data-cancel]');if(!c)return;var s=get('md-status-1',{});s[c.getAttribute('data-cancel')]='off';put('md-status-1',s);toast(T.cancelled);myList();drawSlots()});
var mine=$('#mine');function mineDot(){if(mine)mine.classList.toggle('has',get('md-book-1',[]).length>0)}
if(mine)mine.addEventListener('click',myList);mineDot();
addEventListener('storage',function(e){if(e.key==='md-status-1'||e.key==='md-prices-1'){prices=get('md-prices-1',{});summary()}});

/* Кнопки «Записаться» по всей странице открывают мастер на нужном шаге. */
function toBook(){var sec=$('#book');sec.scrollIntoView({behavior:RM?'auto':'smooth',block:'start'})}
d.addEventListener('click',function(e){var b=e.target.closest('[data-book],[data-book-dir],[data-book-doc],[data-slot]');if(!b)return;
  if(b.hasAttribute('data-book-dir')){S.dir=b.getAttribute('data-book-dir');S.doc='';S.day='';S.time='';go(1)}
  else if(b.hasAttribute('data-book-doc')){var doc=docOf(b.getAttribute('data-book-doc'));S.dir=doc.dirs[0];S.doc=doc.id;S.day='';S.time='';go(2)}
  else if(b.hasAttribute('data-slot')){var p=b.getAttribute('data-slot').split('|');var dc=docOf(p[0]);S.dir=dc.dirs[0];S.doc=dc.id;S.day=p[1];S.time=p[2];go(3)}
  else if(S.step===0)go(0);
  toBook()});

/* «Ближайшие окна» на первом экране. */
function drawSlots(){var ul=$('#slots');if(!ul)return;var picks=['tillashayhov','hodjamberdieva','holikov'],h='';
  picks.forEach(function(id){var doc=docOf(id);if(!doc)return;var ds=days(),hit=null;
    for(var i=0;i<ds.length&&!hit;i++){if(ds[i].getDay()===0)continue;for(var j=0;j<TIMES.length;j++){if(!past(ds[i],TIMES[j])&&!taken(id,dayKey(ds[i]),TIMES[j])){hit=[ds[i],TIMES[j]];break}}}
    if(hit)h+='<li><button type="button" data-slot="'+id+'|'+dayKey(hit[0])+'|'+hit[1]+'">'+ava(doc)+'<span><b>'+esc(doc.n.split(' ').slice(0,2).join(' '))+'</b><small>'+esc(dirOf(doc.dirs[0]).n)+'</small></span><em>'+esc(dayLabel(hit[0]).split(',')[0]+' '+hit[1])+'</em></button></li>'});
  ul.innerHTML=h||'<li class="mu small">'+esc(T.slotsEmpty)+'</li>'}
drawSlots();

/* Фильтр врачей по направлению. */
var flt=$$('[data-flt]');flt.forEach(function(b){b.addEventListener('click',function(){var v=b.getAttribute('data-flt');flt.forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});
  $$('.dr').forEach(function(c){c.hidden=!!v&&(' '+c.getAttribute('data-dirs')+' ').indexOf(' '+v+' ')<0})})});

/* Числа клиники: досчитываются, когда видны. */
var nums=$$('[data-count]');if(!RM&&io){var nio=new IntersectionObserver(function(es){es.forEach(function(e){if(!e.isIntersecting)return;nio.unobserve(e.target);var el=e.target,to=+el.getAttribute('data-count'),t0=performance.now();
  (function tick(n){var k=Math.min(1,(n-t0)/1100);el.textContent=Math.round(to*(1-Math.pow(1-k,3)));if(k<1)requestAnimationFrame(tick)})(t0)})},{threshold:.6});nums.forEach(function(n){n.textContent='0';nio.observe(n)})}

/* Стационар (доп): места и заявка. */
var beds=$('#beds');if(beds){var busy=13,h='';for(var i=0;i<D.beds;i++)h+='<i'+(i<busy?' class="b"':'')+'></i>';beds.innerHTML=h;
  var ward=get('md-ward-1',[]);$('#beds-t').textContent=T.bedsT.replace('{n}',D.beds-busy-ward.length).replace('{m}',D.beds);
  $$('[data-ward]').forEach(function(b){b.addEventListener('click',function(){var list=get('md-ward-1',[]);list.unshift({at:Date.now(),k:+b.getAttribute('data-ward')});put('md-ward-1',list);toast(T.ward);$('#beds-t').textContent=T.bedsT.replace('{n}',Math.max(0,D.beds-busy-list.length)).replace('{m}',D.beds)})})}

/* Нижняя панель телефона прячется вместе с шапкой у подвала. */
var dock=$('#dock'),foot=$('.foot');if(dock&&foot&&io){new IntersectionObserver(function(es){dock.classList.toggle('away',es[0].isIntersecting)}).observe(foot)}

go(0);
})();
