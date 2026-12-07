/* Панель клиники MEDICANA в макете. Одно состояние с сайтом в браузере:
   записи с сайта — md-book-1 (первыми строками), статус из панели —
   md-status-1 (сайт показывает его в «Моей записи»), цены приёма —
   md-prices-1 (сайт берёт сразу), заявки на стационар — md-ward-1, история —
   md-log-1, роль — md-role-1. Демо-записи — из одного зерна, цифры сходятся
   между экранами. Администратор не видит выручку и не меняет цены. */
(function(){
var d=document,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return[].slice.call((r||d).querySelectorAll(s))};
var D=JSON.parse($('#md-panel').textContent),T=D.t;
function get(k,def){try{var v=localStorage.getItem(k);return v?JSON.parse(v):def}catch(e){return def}}
function put(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function fmt(n){return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g,' ')}
function sum(n){return fmt(n)+' '+T.sum}
function mln(v){return String(Math.round(v/1e5)/10).replace('.',',')+' '+T.mln}
function pad(n){return(n<10?'0':'')+n}
var toastT=0;function toast(m){var t=$('#toast');t.textContent=m;t.classList.add('on');clearTimeout(toastT);toastT=setTimeout(function(){t.classList.remove('on')},2400)}
var I=function(p){return'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+p+'</svg>'};
var ICO={sum:I('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),rec:I('<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'),pay:I('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h4"/>'),sch:I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),price:I('<path d="M20 12 12 20l-8-8V4h8z"/><circle cx="8.5" cy="8.5" r="1.5"/>'),ward:I('<path d="M3 18V7M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/><circle cx="7" cy="11" r="2"/>'),log:I('<path d="M4 6h16M4 12h16M4 18h10"/>'),search:I('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>')};

/* Зерно: одни и те же демо-цифры на всех экранах. */
var z=/*~*/20261207;function rnd(){z=(z*16807)%2147483647;return z/2147483647}
function seed(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
var prices=get('md-prices-1',{});
function priceOf(id){var x=D.dirs.filter(function(a){return a.id===id})[0];return prices[id]||(x?x.p:0)}
function dirOf(id){return D.dirs.filter(function(a){return a.id===id})[0]||{n:''}}
function docOf(id){return D.docs.filter(function(a){return a.id===id})[0]}
function ava(doc){return doc&&doc.photo?'<img src="'+D.img+'/dr-'+doc.id+'.webp" width="480" height="600" alt="" loading="lazy">':'<span class="av" aria-hidden="true">'+esc(doc?doc.init:'+')+'</span>'}
function dayKey(dt){return dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate())}
var TODAY=new Date();TODAY.setHours(0,0,0,0);var TK=dayKey(TODAY);
var WAYS=['click','payme','uzum','card','cash'];

/* Демо-записи на 14 дней назад и 6 вперёд. */
var demo=[];(function(){var n=0;for(var k=-13;k<=6;k++){var dt=new Date(TODAY.getTime()+k*864e5);if(dt.getDay()===0)continue;var cnt=6+Math.floor(rnd()*7);
  for(var i=0;i<cnt;i++){var doc=D.docs[Math.floor(rnd()*D.docs.length)],dir=doc.dirs[0],h=9+Math.floor(rnd()*9),m=rnd()<.5?'00':'30',r=rnd(),st,pay='';
    if(k<0){st=r<.08?'off':'came';pay=st==='came'?WAYS[Math.floor(rnd()*5)]:''}else if(k===0){st=r<.35?'came':r<.7?'paid':'ok';pay=st==='ok'?'':WAYS[Math.floor(rnd()*5)]}else{st=r<.4?'paid':r<.8?'ok':'new';pay=st==='paid'?WAYS[Math.floor(rnd()*4)]:''}
    demo.push({id:'D-'+(100+n++),day:dayKey(dt),time:pad(h)+':'+m,name:D.pats[Math.floor(rnd()*D.pats.length)],tel:'+998 9'+Math.floor(rnd()*10)+' *** ** '+pad(Math.floor(rnd()*100)),doc:doc.id,dir:dir,pay:pay,st:st,sum:priceOf(dir)})}}})();
function all(){var st=get('md-status-1',{}),pay=get('md-paid-1',{}),site=get('md-book-1',[]).map(function(b){return{id:b.id,day:b.day,time:b.time,name:b.name,tel:b.tel,doc:b.doc,dir:b.dir,pay:pay[b.id]||b.pay,st:st[b.id]||b.st,sum:b.sum,site:true,note:b.note,at:b.at}});
  var dm=demo.map(function(b){return{id:b.id,day:b.day,time:b.time,name:b.name,tel:b.tel,doc:b.doc,dir:b.dir,pay:pay[b.id]||b.pay,st:st[b.id]||b.st,sum:b.sum}});
  var rk=function(b){return b.day===TK?0:b.day>TK?1:2};dm.sort(function(a,b){var x=rk(a),y=rk(b);if(x!==y)return x-y;if(a.day===b.day)return a.time<b.time?-1:1;return(x===2?a.day<b.day:a.day>b.day)?1:-1});return site.concat(dm)}
var role=get('md-role-1','chief');function chief(){return role==='chief'}

/* История действий. */
function log(what,who,txt){var l=get('md-log-1',[]);l.unshift({at:Date.now(),w:what,who:who||role,x:txt||''});put('md-log-1',l.slice(0,80))}
(function(){var seen=get('md-seen-1',{}),l=get('md-log-1',[]),ch=false;get('md-book-1',[]).forEach(function(b){if(!seen[b.id]){seen[b.id]=1;l.unshift({at:b.at||Date.now(),w:'site',who:'site',x:b.name+' · '+b.id});ch=true}});if(ch){put('md-seen-1',seen);put('md-log-1',l)}})();

/* ── Меню и роль ── */
var cur=(location.hash||'').slice(1)||'sum';if(!T.nav.some(function(n){return n[0]===cur}))cur='sum';
function nav(){var newCnt=all().filter(function(b){return b.st==='new'}).length;
  $('#pn-nav').innerHTML=T.nav.map(function(n){return'<button type="button" data-sec="'+n[0]+'" aria-current="'+(n[0]===cur)+'">'+ICO[n[0]]+'<span>'+esc(n[1])+'</span>'+(n[0]==='rec'&&newCnt?'<span class="cnt">'+newCnt+'</span>':'')+'</button>'}).join('')}
$('#pn-nav').addEventListener('click',function(e){var b=e.target.closest('[data-sec]');if(!b)return;cur=b.getAttribute('data-sec');history.replaceState(null,'','#'+cur);render()});
var rs=$('#pn-role');rs.innerHTML=T.roles.map(function(r){return'<option value="'+r[0]+'"'+(r[0]===role?' selected':'')+'>'+esc(r[1])+'</option>'}).join('');
rs.addEventListener('change',function(){role=rs.value;put('md-role-1',role);render()});

/* ── Сводка ── */
function secSum(){var A=all(),now=A.filter(function(b){return b.day===TK&&b.st!=='off'}),fresh=A.filter(function(b){return b.site&&b.st==='new'});
  var w0=TODAY.getTime()-6*864e5,w1=w0-7*864e5,inW=function(b,a,c){var t=new Date(b.day).getTime();return t>=a&&t<c};
  var paidW=A.filter(function(b){return b.pay&&b.pay!=='cash'&&inW(b,w0,TODAY.getTime()+864e5)}),paidP=A.filter(function(b){return b.pay&&b.pay!=='cash'&&inW(b,w1,w0)});
  var revW=A.filter(function(b){return b.pay&&inW(b,w0,TODAY.getTime()+864e5)}).reduce(function(s,b){return s+b.sum},0),revP=A.filter(function(b){return b.pay&&inW(b,w1,w0)}).reduce(function(s,b){return s+b.sum},0);
  var ward=get('md-ward-1',[]),bedsFree=Math.max(0,D.beds-13-ward.length);
  var dl=function(a,b){if(!b)return'';var p=Math.round((a-b)/b*100);return'<span class="dl'+(p<0?' dn':'')+'">'+(p>=0?'+':'')+p+'% '+esc(T.k.vsw)+'</span>'};
  var h='<div class="kpis"><div class="kpi hot"><small>'+esc(T.k.today)+'</small><b>'+now.length+'</b></div><div class="kpi"><small>'+esc(T.k.site)+'</small><b>'+fresh.length+'</b></div><div class="kpi"><small>'+esc(T.k.paid)+'</small><b>'+paidW.length+'</b>'+dl(paidW.length,paidP.length)+'</div>';
  h+=chief()?'<div class="kpi"><small>'+esc(T.k.rev)+'</small><b>'+mln(revW)+'</b>'+dl(revW,revP)+'</div>':'<div class="kpi"><small>'+esc(T.k.beds)+'</small><b>'+bedsFree+' / '+D.beds+'</b></div>';
  h+='</div><div class="two" style="margin-top:16px"><div class="card"><h2>'+esc(T.chart)+'<small>'+esc(T.demo)+'</small></h2><div class="bars">';
  var days=[];for(var k=-13;k<=0;k++)days.push(new Date(TODAY.getTime()+k*864e5));var mx=1,cn=days.map(function(dt){var c=A.filter(function(b){return b.day===dayKey(dt)&&b.st!=='off'}).length;if(c>mx)mx=c;return c});
  days.forEach(function(dt,i){h+='<span class="'+(i===13?'now':'')+'"><i style="height:'+Math.max(4,cn[i]/mx*100)+'%;animation-delay:'+i*30+'ms"></i>'+D.wd[dt.getDay()]+'</span>'});
  h+='</div></div><div class="card"><h2>'+esc(T.ways)+'</h2>';
  if(chief()){var by={},tot=0;A.forEach(function(b){if(b.pay){by[b.pay]=(by[b.pay]||0)+b.sum;tot+=b.sum}});h+='<div class="ways">'+WAYS.map(function(w,i){var v=by[w]||0;return'<div class="way"><span>'+esc(T.way[w])+'</span><span class="tr"><i style="width:'+(tot?v/tot*100:0)+'%;animation-delay:'+i*80+'ms"></i></span><b>'+mln(v)+'</b></div>'}).join('')+'</div>'}
  else h+='<p class="hid">'+esc(T.hidden)+'</p>';
  h+='<h2 style="margin-top:20px">'+esc(T.load)+'</h2><div class="load">';
  var ld=D.docs.map(function(dc){return[dc,now.filter(function(b){return b.doc===dc.id}).length]}).sort(function(a,b){return b[1]-a[1]}).slice(0,5);
  ld.forEach(function(x){h+='<div class="ld">'+ava(x[0])+'<span>'+esc(x[0].n.split(' ').slice(0,2).join(' '))+'</span><b>'+x[1]+'</b><span class="tr"><i style="width:'+Math.min(100,x[1]/6*100)+'%"></i></span></div>'});
  h+='</div></div></div>';
  return h}

/* ── Записи ── */
var tab='all',q='';
function dayTxt(k){if(k===TK)return T.today;var p=k.split('-');return p[2]+'.'+p[1]}
function row(b){var doc=docOf(b.doc),a=[];
  if(b.st==='new')a.push(['ok',1]);if(b.st==='new'||b.st==='ok')a.push(['paid',0]);if(b.st==='ok'||b.st==='paid')a.push(['came',b.st==='paid'?1:0]);if(b.st!=='off'&&b.st!=='came')a.push(['off',0]);
  return'<tr class="'+(b.site&&b.st==='new'?'fresh':'')+'"><td><b>'+esc(dayTxt(b.day))+'</b> '+esc(b.time)+'</td><td><span class="pt"><b>'+esc(b.name)+(b.site?'<span class="tag">'+esc(T.fromSite)+'</span>':'')+'</b><small>'+esc(b.tel)+(b.note?' · '+esc(b.note):'')+'</small></span></td><td><span class="pt"><b>'+esc(doc?doc.n.split(' ').slice(0,2).join(' '):'·')+'</b><small>'+esc(dirOf(b.dir).n)+'</small></span></td><td>'+(b.pay?esc(T.way[b.pay])+(chief()?'<br><small>'+sum(b.sum)+'</small>':''):'<small>'+esc(T.way.none)+'</small>')+'</td><td><span class="st '+b.st+'">'+esc(T.st[b.st])+'</span></td><td><div class="acts">'+a.map(function(x){return'<button type="button" class="'+(x[1]?'p':'')+'" data-act="'+x[0]+'" data-id="'+b.id+'">'+esc(T.act[x[0]])+'</button>'}).join('')+'</div></td></tr>'}
function secRec(){var A=all(),cnt={};A.forEach(function(b){cnt[b.st]=(cnt[b.st]||0)+1});
  var list=A.filter(function(b){return(tab==='all'||b.st===tab)&&(!q||(b.name+' '+(docOf(b.doc)||{n:''}).n).toLowerCase().indexOf(q)>=0)});
  var h='<div class="bar"><div class="tabs" role="group">'+T.tabs.map(function(x){return'<button type="button" data-tab="'+x[0]+'" aria-pressed="'+(tab===x[0])+'">'+esc(x[1])+'<b>'+(x[0]==='all'?A.length:cnt[x[0]]||0)+'</b></button>'}).join('')+'</div><label class="srch">'+ICO.search+'<span class="vh" style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">'+esc(T.search)+'</span><input id="q" value="'+esc(q)+'" placeholder="'+esc(T.search)+'"></label></div>';
  h+='<div class="tw"><table><thead><tr>'+T.th.map(function(x){return'<th>'+esc(x)+'</th>'}).join('')+'</tr></thead><tbody>'+(list.length?list.slice(0,60).map(row).join(''):'<tr><td colspan="6" class="empty">'+esc(T.none)+'</td></tr>')+'</tbody></table></div>';
  return h}
function act(id,what){var st=get('md-status-1',{}),b=all().filter(function(x){return x.id===id})[0];if(!b)return;
  if(what==='paid'){var pd=get('md-paid-1',{});pd[id]=b.pay||'cash';put('md-paid-1',pd);st[id]='paid'}else st[id]=what;
  put('md-status-1',st);log(what,role,b.name+' · '+b.id);toast(T.toast[what]);render()}

/* ── Оплаты ── */
function secPay(){var A=all().filter(function(b){return b.pay});var h='<div class="card"><h2>'+esc(T.nav[2][1])+'<small>'+esc(T.demo)+'</small></h2>';
  if(chief()){var by={};A.forEach(function(b){by[b.pay]=(by[b.pay]||0)+b.sum});h+='<div class="kpis" style="margin-bottom:16px">'+WAYS.slice(0,4).map(function(w){return'<div class="kpi"><small>'+esc(T.way[w])+'</small><b>'+mln(by[w]||0)+'</b></div>'}).join('')+'</div>'}
  else h+='<p class="hid" style="margin-bottom:16px">'+esc(T.hidden)+'</p>';
  h+='<div class="tw"><table><thead><tr>'+T.payT.map(function(x){return'<th>'+esc(x)+'</th>'}).join('')+'</tr></thead><tbody>'+A.slice(0,40).map(function(b){return'<tr><td><b>'+esc(dayTxt(b.day))+'</b> '+esc(b.time)+'</td><td>'+esc(b.name)+(b.site?'<span class="tag">'+esc(T.fromSite)+'</span>':'')+'</td><td>'+esc(T.way[b.pay])+'</td><td><small>'+(b.site?b.id:'CH-'+(seed(b.id)%90000+10000))+'</small></td><td>'+(chief()?'<b>'+sum(b.sum)+'</b>':'<small>·</small>')+'</td></tr>'}).join('')+'</tbody></table></div></div>';
  return h}

/* ── Расписание ── */
var sdoc=D.docs[0].id;
function secSch(){var A=all(),h='<div class="card"><div class="docsel" role="group" aria-label="'+esc(T.schDoc)+'">'+D.docs.map(function(dc){return'<button type="button" data-doc="'+dc.id+'" aria-pressed="'+(dc.id===sdoc)+'">'+ava(dc)+'<span>'+esc(dc.n.split(' ').slice(0,2).join(' '))+'</span></button>'}).join('')+'</div>';
  var ds=[];for(var k=0;ds.length<6;k++){var dt=new Date(TODAY.getTime()+k*864e5);if(dt.getDay()!==0)ds.push(dt)}
  h+='<div class="tw" style="padding:12px"><div class="sch"><span></span>'+ds.map(function(dt){return'<span class="h">'+D.wd[dt.getDay()]+' '+dt.getDate()+'</span>'}).join('');
  for(var hh=9;hh<18;hh++)['00','30'].forEach(function(m){var tm=pad(hh)+':'+m;h+='<span class="tmc">'+tm+'</span>';ds.forEach(function(dt){var dk=dayKey(dt),b=A.filter(function(x){return x.doc===sdoc&&x.day===dk&&x.time===tm&&x.st!=='off'})[0],busy=seed(sdoc+dk+tm)%100<46;
    h+=b&&b.site?'<span class="c site" title="'+esc(b.name)+'">'+esc(T.fromS)+'</span>':(b||busy)?'<span class="c busy">'+esc(T.busy)+'</span>':'<span class="c">'+esc(T.free)+'</span>'})});
  h+='</div></div><div class="legend"><span><i style="background:var(--mint-l)"></i>'+esc(T.free)+'</span><span><i style="background:rgb(11 31 58/.08)"></i>'+esc(T.busy)+'</span><span><i style="background:var(--blue)"></i>'+esc(T.fromS)+'</span></div></div>';return h}

/* ── Цены ── */
function secPrice(){var h='<div class="card"><h2>'+esc(T.priceH)+'</h2><p class="hid" style="margin:0 0 14px">'+esc(chief()?T.priceS:T.priceRole)+'</p><form id="prf"><div class="pr">'+D.dirs.map(function(a){return'<label class="prr"><span>'+esc(a.n)+'</span><input name="'+a.id+'" inputmode="numeric" value="'+fmt(priceOf(a.id))+'"'+(chief()?'':' disabled')+' aria-label="'+esc(a.n)+'"></label>'}).join('')+'</div>'+(chief()?'<p style="margin:16px 0 0"><button type="submit" class="pn-btn">'+esc(T.save)+'</button> <a class="pn-btn l" href="'+D.site+'#book">'+esc(T.toSite)+'</a></p>':'')+'</form></div>';return h}

/* ── Стационар ── */
function secWard(){var ward=get('md-ward-1',[]),h='<div class="card"><h2>'+esc(T.wardH)+'<small>'+esc(T.demo)+'</small></h2><div class="bedsg">';
  for(var i=0;i<D.beds;i++){var o=i<13,r=!o&&i<13+ward.length;h+='<span class="bed'+(o?' o':r?' r':'')+'" title="'+esc(o?T.occ:T.freeB)+'">'+(i+1)+'</span>'}
  h+='</div><div class="legend"><span><i style="background:var(--sky)"></i>'+esc(T.occ)+'</span><span><i style="background:var(--amber-l)"></i>'+esc(T.wardReq)+'</span><span><i style="background:var(--mint-l)"></i>'+esc(T.freeB)+'</span></div></div>';
  h+='<div class="card" style="margin-top:16px"><h2>'+esc(T.wardReq)+'</h2>'+(ward.length?'<div class="log">'+ward.map(function(w){var dt=new Date(w.at);return'<div class="lg"><time>'+pad(dt.getHours())+':'+pad(dt.getMinutes())+'</time><span>'+esc(w.k===2?T.w2:T.w1)+'</span></div>'}).join('')+'</div>':'<p class="hid">'+esc(T.wardNone)+'</p>')+'</div>';return h}

/* ── История ── */
function secLog(){var l=get('md-log-1',[]),base=[{at:Date.now()-36e5*3,w:'ok',who:'admin',x:D.pats[3]},{at:Date.now()-36e5*5,w:'paid',who:'admin',x:D.pats[0]},{at:Date.now()-36e5*26,w:'price',who:'chief',x:''}];
  var h='<div class="card"><h2>'+esc(T.logH)+'<small>'+esc(T.demo)+'</small></h2><div class="log">'+l.concat(base).map(function(e){var dt=new Date(e.at);return'<div class="lg"><time>'+pad(dt.getDate())+'.'+pad(dt.getMonth()+1)+' '+pad(dt.getHours())+':'+pad(dt.getMinutes())+'</time><span><b>'+esc(T.who[e.who]||e.who)+'</b> '+esc(T.did[e.w]||e.w)+(e.x?' · '+esc(e.x):'')+'</span></div>'}).join('')+'</div></div>';return h}

var SECS={sum:secSum,rec:secRec,pay:secPay,sch:secSch,price:secPrice,ward:secWard,log:secLog};
function render(){nav();$('#pn-h').textContent=T.nav.filter(function(n){return n[0]===cur})[0][1];var b=$('#pn-body');b.innerHTML='<div class="sec-in">'+SECS[cur]()+'</div>';
  var qi=$('#q');if(qi){qi.addEventListener('input',function(){q=qi.value.trim().toLowerCase();var p=qi.selectionStart;render();var n=$('#q');n.focus();n.setSelectionRange(p,p)})}
  var pf=$('#prf');if(pf)pf.addEventListener('submit',function(e){e.preventDefault();var np={};D.dirs.forEach(function(a){var v=+String(pf.elements[a.id].value).replace(/\D/g,'');if(v)np[a.id]=v});prices=np;put('md-prices-1',np);log('price','chief','');toast(T.saved);render()})}
$('#pn-body').addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
  if(b.hasAttribute('data-act'))act(b.getAttribute('data-id'),b.getAttribute('data-act'));
  else if(b.hasAttribute('data-tab')){tab=b.getAttribute('data-tab');render()}
  else if(b.hasAttribute('data-doc')){sdoc=b.getAttribute('data-doc');render()}});
addEventListener('storage',function(e){if(/^md-/.test(e.key||'')){prices=get('md-prices-1',{});render()}});
render();
})();
