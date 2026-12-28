(function(){
var d=document,A=d.getElementById('app'),K=JSON.parse(d.getElementById('av-k').textContent),PG=d.body.getAttribute('data-page');
function get(k,z){try{var v=localStorage.getItem(k);return v?JSON.parse(v):z}catch(e){return z}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function E(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
var tt=0;function toast(m){var t=d.getElementById('toast');t.textContent=m;t.classList.add('on');clearTimeout(tt);tt=setTimeout(function(){t.classList.remove('on')},2400)}
var H=36e5,D=24*H,LOGO='<a class="logo" href="'+K.root+'/" aria-label="AIДВОКАТ, на сайт"><b>AI</b><i></i><span>ДВОКАТ</span></a>';
function ago(t){var s=Date.now()-t;if(s<6e4)return'только что';if(s<H)return Math.floor(s/6e4)+' мин назад';if(s<D)return Math.floor(s/H)+' ч назад';return Math.floor(s/D)+' дн назад'}
/* Одно состояние на сайт, панель и комнату. Партнёры и обращения ниже выдуманные, кроме того, что пришло с сайта. */
var S=get('av-desk-1',null);if(!S){var n=Date.now();S={
 st:{},own:{},leads:[{id:1,at:n-5*H,role:K.roles[2],org:'Кинокомпания «[[t:0]]», Марина',contact:'почта в карточке',msg:'Смотрим проекты с российским героем и фантастическим допущением. Хотим увидеть карту режиссёра.',st:1},{id:2,at:n-2*D,role:K.roles[1],org:'Фонд «[[t:1]]»',contact:'телефон в карточке',msg:'Нужны структура сделки и план выхода на производство.',st:2},{id:3,at:n-6*D,role:K.roles[4],org:'Прокатная компания «[[t:2]]»',contact:'ник в карточке',msg:'Интересен тизер, когда он будет готов.',st:1}],
 par:[{id:'p1',nm:'Кинокомпания «[[t:0]]»',role:K.roles[2],end:n+12*D,on:true,docs:[1,1,1,1,0,1]},{id:'p2',nm:'Фонд «[[t:1]]»',role:K.roles[1],end:n+5*D,on:true,docs:[1,1,0,0,0,1]},{id:'p3',nm:'Прокатная компания «[[t:2]]»',role:K.roles[4],end:n-1*D,on:true,docs:[1,0,0,1,1,0]}],
 log:[{t:n-3*H,w:'Кинокомпания «[[t:0]]»',x:'открыли «Режиссёрская карта»'},{t:n-4*H,w:'Кинокомпания «[[t:0]]»',x:'открыли «Синопсис»'},{t:n-26*H,w:'Фонд «[[t:1]]»',x:'открыли «Структура»'},{t:n-2*D,w:'Продюсер',x:'выдал доступ: Фонд «[[t:1]]», 7 дней'}]}}
function save(){S.log=S.log.slice(0,60);put('av-desk-1',S)}
function log(w,x){S.log.unshift({t:Date.now(),w:w,x:x})}
var ST=['Новое','Разговор','Материалы у партнёра','Условия','Отложено'];
function leads(){var L=get('av-leads-1',[]).map(function(l){return{id:l.id,at:l.at,role:l.role,org:l.org,contact:l.contact,msg:l.msg,st:S.st[l.id]||0,site:1}});return L.concat(S.leads.map(function(l){var c={};for(var k in l)c[k]=l[k];if(S.st[l.id]!=null)c.st=S.st[l.id];return c}))}

if(PG==='room'){room();return}
var role=get('av-role-1','prod'),tab='home';
if(!get('av-in-1',0))login();else draw();

function login(){A.innerHTML='<form class="lg">'+LOGO+'<h1>Панель продюсера</h1><p class="sm">Код приходит в Telegram. В демо подойдёт любой, например 165252.</p><div class="cd"><input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" aria-label="Код из шести цифр">'+'<span></span>'.repeat(6)+'</div><p class="er" role="alert"></p><button class="btn r" type="submit">Войти</button></form>';
  var i=d.getElementById('code'),c=A.querySelector('.cd'),s=A.querySelectorAll('.cd span');
  function show(){i.value=i.value.replace(/\D/g,'');for(var j=0;j<6;j++){s[j].textContent=i.value[j]||'';s[j].className=j===i.value.length?'cu':''}}
  function go(){if(i.value.length<6){A.querySelector('.er').textContent='Нужно шесть цифр';i.focus();return}c.classList.add('ok');setTimeout(function(){put('av-in-1',1);draw()},450)}
  i.addEventListener('input',function(){show();if(i.value.length===6)go()});A.querySelector('form').addEventListener('submit',function(e){e.preventDefault();go()});show();i.focus()}

function draw(){var L=leads(),nw=L.filter(function(l){return!l.st}).length,T=[['home','Сводка'],['leads','Обращения'+(nw?' <b>'+nw+'</b>':'')],['par','Партнёры'],['log','История']];
  A.innerHTML='<div class="sh"><header class="sb">'+LOGO+'<nav aria-label="Разделы панели">'+T.map(function(t){return'<button type="button" data-tab="'+t[0]+'"'+(t[0]===tab?' class="on" aria-current="page"':'')+'>'+t[1]+'</button>'}).join('')+'</nav><select id="role" aria-label="Чьими глазами смотреть"><option value="prod">Продюсер</option><option value="asst"'+(role==='asst'?' selected':'')+'>Ассистент</option></select></header><main class="mn">'+({home:home,leads:lead,par:par,log:hist})[tab](L)+'</main></div>'}
function home(L){var act=S.par.filter(function(p){return p.on&&p.end>Date.now()}).length,op=S.log.filter(function(x){return/^открыли/.test(x.x)&&Date.now()-x.t<7*D}).length,nw=L.filter(function(l){return!l.st}).length,c=[L.length,L.filter(function(l){return l.st>0}).length,L.filter(function(l){return l.st>1&&l.st<4}).length,L.filter(function(l){return l.st===3}).length],F=['Написали','Разговор начат','Получили материалы','Дошли до условий'];
  return'<div class="hd"><h1>Кто сейчас рядом с проектом</h1></div><div class="nm"><button type="button" data-tab="leads"><b>'+nw+'</b><span>ждут ответа</span></button><button type="button" data-tab="leads"><b>'+L.length+'</b><span>обращений всего</span></button><button type="button" data-tab="par"><b>'+act+'</b><span>открытых комнат</span></button><button type="button" data-tab="log"><b>'+op+'</b><span>просмотров материалов за 7 дней</span></button></div>'+
  '<div class="two"><div><h2>Последнее</h2><ul class="lk rw">'+S.log.slice(0,6).map(li).join('')+'</ul></div><div><h2>Путь партнёра</h2><div class="fn">'+F.map(function(f,i){return'<p>'+f+'<b>'+c[i]+'</b><i><u style="transform:scaleX('+(c[0]?c[i]/c[0]:0).toFixed(2)+')"></u></i></p>'}).join('')+'</div></div></div>'}
function li(x){return'<li><span>'+ago(x.t)+'</span><div><b>'+E(x.w)+'</b> '+E(x.x)+'</div></li>'}
function lead(L){return'<div class="hd"><h1>Обращения</h1><p class="sm">Письмо с сайта встаёт сюда первой строкой</p></div><div class="rw">'+L.map(function(l){var has=S.par.some(function(p){return p.lead===l.id||p.nm===l.org.split(',')[0]});
  return'<div class="it"><div class="t"><b>'+E(l.org)+'</b><span class="tg'+(l.st?'':' new')+'">'+ST[l.st]+'</span><span class="sm">'+ago(l.at)+(l.site?', с сайта':', демо')+'</span></div><p>'+E(l.role)+(l.msg?'. '+E(l.msg):'')+'</p><p class="sm">Связь: '+(l.st===3&&role==='asst'?'видит продюсер':E(l.contact))+'</p><div class="ac"><select data-st="'+l.id+'" aria-label="Статус обращения">'+ST.map(function(s,i){return role==='asst'&&i===3&&l.st!==3?'':'<option value="'+i+'"'+(i===l.st?' selected':'')+'>'+s+'</option>'}).join('')+'</select>'+(has?'':'<button type="button" class="btn r" data-give="'+l.id+'">Открыть комнату</button>')+'</div></div>'}).join('')+'</div>'}
function par(){return'<div class="hd"><h1>Партнёры и доступ</h1><p class="sm">У каждого своя ссылка, свой набор материалов и срок</p></div>'+S.par.map(function(p){var live=p.on&&p.end>Date.now(),days=Math.ceil((p.end-Date.now())/D);
  return'<div class="two" style="border-top:1px solid var(--l);padding-top:24px"><div><h2>'+E(p.nm)+'</h2><p class="sm">'+E(p.role)+'. '+(live?'Доступ ещё '+days+' дн':'Доступ закрыт')+'</p><div class="ac" style="margin-top:16px">'+(live?'<a class="btn r" href="'+K.root+'/room?p='+p.id+'">Посмотреть как партнёр</a><button type="button" class="btn" data-copy="'+p.id+'">Скопировать ссылку</button><button type="button" class="btn" data-shut="'+p.id+'">Закрыть</button>':'<button type="button" class="btn r" data-more="'+p.id+'">Открыть на 7 дней</button>')+'</div></div><div>'+K.ready.map(function(r,i){var seen=S.log.filter(function(x){return x.w===p.nm&&x.x.indexOf(r)>0})[0];return'<div class="mt"><b>'+r+'</b><span>'+(seen?'смотрели '+ago(seen.t):p.docs[i]?'ещё не открывали':'не видит')+'</span><label class="sw"><input type="checkbox" data-doc="'+p.id+':'+i+'"'+(p.docs[i]?' checked':'')+' aria-label="'+r+' для «'+E(p.nm)+'»"><i></i></label></div>'}).join('')+'</div></div>'}).join('')}
function hist(){return'<div class="hd"><h1>История</h1><p class="sm">Кто, что и когда</p></div><ul class="lk rw">'+S.log.map(li).join('')+'</ul>'}
function P(id){return S.par.filter(function(p){return p.id===id})[0]}
function me(){return role==='asst'?'Ассистент':'Продюсер'}
A.addEventListener('click',function(e){var b=e.target.closest('[data-tab],[data-give],[data-copy],[data-shut],[data-more]');if(!b)return;var x=b.dataset;
  if(x.tab){tab=x.tab;draw();scrollTo(0,0);return}
  if(x.give){var l=leads().filter(function(q){return String(q.id)===x.give})[0],nm=l.org.split(',')[0];S.par.unshift({id:'n'+l.id,nm:nm,role:l.role,end:Date.now()+7*D,on:true,docs:[1,1,0,1,0,0],lead:l.id});if(l.st<2)S.st[l.id]=2;log(me(),'открыл комнату: '+nm+', 7 дней');save();tab='par';draw();scrollTo(0,0);toast('Комната готова, ссылку можно отправить')}
  if(x.copy){var u=location.origin+K.root+'/room?p='+x.copy,ok=function(){toast('Ссылка скопирована')};if(navigator.clipboard)navigator.clipboard.writeText(u).then(ok,ok);else ok()}
  if(x.shut){P(x.shut).on=false;log(me(),'закрыл доступ: '+P(x.shut).nm);save();draw()}
  if(x.more){P(x.more).on=true;P(x.more).end=Date.now()+7*D;log(me(),'продлил доступ: '+P(x.more).nm+', 7 дней');save();draw()}});
A.addEventListener('change',function(e){var t=e.target,x=t.dataset;
  if(t.id==='role'){role=t.value;put('av-role-1',role);draw();toast(role==='asst'?'Ассистент не видит условия сделки':'Продюсер видит всё')}
  if(x.st){S.st[x.st]=+t.value;var l=leads().filter(function(q){return String(q.id)===x.st})[0];log(me(),'статус «'+ST[+t.value]+'»: '+l.org.split(',')[0]);save();draw()}
  if(x.doc){var a=x.doc.split(':'),p=P(a[0]);p.docs[a[1]]=t.checked?1:0;log(me(),(t.checked?'открыл':'скрыл')+' «'+K.ready[a[1]]+'»: '+p.nm);save();var y=pageYOffset;draw();scrollTo(0,y)}});

function room(){var id=(location.search.match(/[?&]p=([\w-]+)/)||[])[1]||'p1',p=S.par.filter(function(q){return q.id===id})[0],live=p&&p.on&&p.end>Date.now();
  if(!live){A.innerHTML='<div class="lg">'+LOGO+'<h1>Доступ закрыт</h1><p class="sm">Срок ссылки истёк или автор её отозвал. Попросите новую.</p><a class="btn r" href="https://t.me/'+K.tg+'" target="_blank" rel="noopener">Написать автору</a><a class="btn" href="'+K.root+'/panel">В панель продюсера</a></div>';return}
  var B=[function(){return K.syn.map(function(s){return'<h3>'+E(s.t)+'</h3>'+s.p.map(function(x){return'<p>'+E(x)+'</p>'}).join('')}).join('')},
    function(){return'<div class="gr">'+K.ch.map(function(c,i){return'<div><img src="'+K.img+'/f'+(i<9?'0':'')+(i+1)+'.webp" width="412" height="307" loading="lazy" alt="Визуальный референс главы '+(i+1)+'"><b>'+(i+1)+'. '+E(c[0])+'</b><p>'+E(c[1])+'</p></div>'}).join('')+'</div>'},
    function(){return'<p>45 планов: мизансцена, камера, свет и звук. В готовом сайте здесь откроется файл автора, в макете его нет.</p>'},
    function(){return'<div class="gr">'+K.sh.map(function(s,i){return'<div><img src="'+K.img+'/s'+(i+1)+'.webp" width="231" height="118" loading="lazy" alt="Концепт-борд, план '+(i+1)+'"><b>'+(i+1)+'. '+E(s[1])+', '+s[0]+' с</b></div>'}).join('')+'</div>'},
    function(){return K.teaser.map(function(t){return'<p>'+t[0]+' с. '+E(t[1])+'</p>'}).join('')+'<p>Ролик в разработке: появится здесь же.</p>'},
    function(){return'<p>Сценарные материалы автор передаёт по запросу.</p><p><a href="https://t.me/'+K.tg+'" target="_blank" rel="noopener">Запросить у автора</a></p>'}];
  A.innerHTML='<div class="rm"><div class="top">'+LOGO+'<a class="sm" href="'+K.root+'/panel">Панель продюсера</a></div><h1>Материалы для '+'<br>'+E(p.nm)+'</h1><p class="in">Личная ссылка, действует ещё '+Math.ceil((p.end-Date.now())/D)+' дн. Автор видит, какие разделы вы открыли, и ответит по ним предметно.</p><div class="dc">'+K.ready.map(function(r,i){return p.docs[i]?'<details data-i="'+i+'"><summary><b>'+r+'</b><em>Открыть</em></summary><div class="bd">'+B[i]()+'</div></details>':''}).join('')+'</div></div>';
  A.addEventListener('toggle',function(e){var i=e.target.getAttribute('data-i');if(i==null)return;e.target.querySelector('em').textContent=e.target.open?'Свернуть':'Открыть';if(e.target.open){log(p.nm,'открыли «'+K.ready[i]+'»');save()}},true)}
})();
