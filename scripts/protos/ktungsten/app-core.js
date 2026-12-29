/* «Горизонт»: данные, расчёты и действия. Экраны рядом, в app-ui.js. Всё в браузере, на сервер ничего не уходит. */
var V={};var d=document,A=d.getElementById('app'),K=JSON.parse(d.getElementById('kt-k').textContent),KEY='kt-app-1';
function E(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function rd(k,z){try{var v=localStorage.getItem(k);return v?JSON.parse(v):z}catch(e){return z}}
function wr(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}
function num(x,f){var s=Math.abs(+x).toFixed(f||0).split('.');return(x<0&&+s.join('.')?'-':'')+s[0].replace(/\B(?=(\d{3})+(?!\d))/g,'\u00a0')+(s[1]?','+s[1]:'')}
function usd(x){return num(x)+'\u00a0$'}
function by(L,id){return L.filter(function(x){return x.id===id})[0]}
function sum(L,f){return L.reduce(function(s,x){return s+f(x)},0)}
function cl(x,a,b){return x<a?a:x>b?b:x}
/* Ряд «случайных» чисел всегда один и тот же: демо одинаково при каждом открытии. */
function gen(n){var a=n;return function(){a=(a*16807)%2147483647;return(a-1)/2147483646}}
function nrm(r){return Math.sqrt(-2*Math.log(r()+1e-9))*Math.cos(6.2832*r())}

/*AI*/
function fresh(){return{v:5,ai:aiFresh(),dec:aiHist(),cms:{q:2,t:Date.now()},mode:'build',role:'all',log:[],sc:null,done:{},cons:null,hint:true,shift:0,
 /* Проекты запуска: длительность в днях, зависимости. Даты считает cpm(). */
 pr:[{id:'geo',n:'Геологическая модель',g:'Горные системы',c:'К-1',dur:60,dep:[],pct:80,cost:38000,own:'Геолог'},
  {id:'link',n:'Связь площадки',g:'Инфраструктура',c:'К-2',dur:45,dep:[],pct:90,cost:52000,own:'CIO'},
  {id:'srv',n:'Серверная и ядро сети',g:'Инфраструктура',c:'К-2',dur:30,dep:['link'],pct:55,cost:64000,own:'CIO'},
  {id:'erp',n:'ERP: финансы, закупки, склад',g:'ERP',c:'К-3',dur:90,dep:['srv'],pct:30,cost:120000,own:'CIO'},
  {id:'eam',n:'ТОиР и кадры в ERP',g:'ERP',c:'К-3',dur:40,dep:['erp'],pct:0,cost:42000,own:'CIO'},
  {id:'ot',n:'Промышленная сеть фабрики',g:'Инфраструктура',c:'К-4',dur:50,dep:['srv'],pct:35,cost:58000,own:'CIO'},
  {id:'fms',n:'Диспетчеризация карьера',g:'Горные системы',c:'К-5',dur:60,dep:['srv'],pct:10,cost:95000,own:'CDO'},
  {id:'mes',n:'MES и АСУ ТП',g:'Фабрика',c:'К-4',dur:55,dep:['ot'],pct:5,cost:110000,own:'CDO'},
  {id:'lims',n:'ЛИМС лаборатории',g:'Фабрика',c:'К-6',dur:35,dep:['ot'],pct:15,cost:28000,own:'CDO'},
  {id:'dwh',n:'Хранилище данных',g:'Данные',c:'К-7',dur:45,dep:['erp','fms'],pct:0,cost:36000,own:'CDO'},
  {id:'test',n:'Интеграционные испытания',g:'Запуск',c:'К-4',dur:25,dep:['mes','lims'],pct:0,cost:18000,own:'CIO'},
  {id:'go',n:'Запуск фабрики',g:'Запуск',c:'Свои силы',dur:10,dep:['test','eam'],pct:0,cost:0,own:'Гендиректор'}],
 plan0:0,late:{},fixed:{},
 bud:{capex:{t:'Строительство',lim:820000},opex:{t:'Эксплуатация',lim:264000}},
 led:[{d:'capex',t:'Договоры по проектам запуска',a:661000,paid:318000},{d:'opex',t:'Лицензии, год',a:74000,paid:74000},{d:'opex',t:'Каналы связи, год',a:31200,paid:15600},{d:'opex',t:'Фонд ремонтов, выбрано',a:41000,paid:41000},{d:'opex',t:'Топливо, выбрано',a:52000,paid:52000}],
 con:[{id:'К-1',n:'Геоинформ-проект',ok:92,ph:3,of:4},{id:'К-2',n:'Связь и сети',ok:88,ph:2,of:3},{id:'К-3',n:'Интегратор ERP',ok:81,ph:1,of:5},{id:'К-4',n:'Промышленная автоматика',ok:64,ph:1,of:4},{id:'К-5',n:'Карьерные системы',ok:85,ph:0,of:3},{id:'К-6',n:'Лабораторные системы',ok:90,ph:1,of:2},{id:'К-7',n:'Команда данных',ok:95,ph:0,of:3}],
 tr:[['СА-01',.42,.35,5200,.2],['СА-02',.3,.3,3100,.1],['СА-03',.35,.4,6100,.2],['СА-04',.28,.25,2400,.1],['СА-05',.38,.33,4700,.15],['СА-06',.33,.3,3900,.1],['СА-07',.62,.45,8200,.35],['СА-08',.25,.2,1800,.05]].map(function(x,i){return{id:x[0],vib:x[1],tmp:x[2],h:x[3],dyn:x[4],st:0,ex:i<6?'ЭК-1':'ЭК-2',pay:i%3?25:30}}),
 ex:[{id:'ЭК-1',t:'Руда, горизонт 420',cap:85,cyc:75},{id:'ЭК-2',t:'Руда, горизонт 435',cap:85,cyc:85}],
 wo:[{id:'ТО-31',o:'ЭК-2',t:'Замена зуба ковша',who:'Бригада 1',st:1,part:null},{id:'ТО-32',o:'Насос Н-4',t:'Плановый осмотр',who:'Бригада 2',st:1,part:null}],
 st:[{id:'flt',n:'Фильтр гидравлики',q:1,res:0,min:4,p:480},{id:'tyr',n:'Шина 27.00R49',q:6,res:0,min:4,p:9800},{id:'tth',n:'Зуб ковша',q:14,res:0,min:8,p:210},{id:'bit',n:'Буровая коронка',q:9,res:0,min:6,p:640},{id:'rgt',n:'Собиратель, т',q:11,res:0,min:5,p:1450}],
 po:[{id:'ЗК-118',i:'tth',q:10,a:2100,st:2,by:'Поставщик Б'}],
 hr:[{n:'Каримов А.',r:'Водитель самосвала',s:'А',ok:210},{n:'Юлдашева Н.',r:'Лаборант',s:'А',ok:95},{n:'Петров С.',r:'Механик',s:'Б',ok:18},{n:'Рахимов Д.',r:'Оператор фабрики',s:'А',ok:140},{n:'Ли В.',r:'Геолог',s:'Б',ok:260}],
 crm:[{id:1,n:'Завод твёрдых сплавов «[[t:4]]»',v:40,s:1},{id:2,n:'Трейдер «[[t:5]]»',v:25,s:0},{id:3,n:'Инструментальный завод «[[t:6]]»',v:15,s:2}],
 wl:wells(),cut:.2,strike:50,mes:[[90,88],[90,94],[90,91],[90,41],[90,79],[90,96],[90,87],[90,90]],eq:[{id:'Дробилка',v:'Ток, А',lo:80,hi:120,x:104},{id:'Мельница',v:'Температура подшипника, °C',lo:20,hi:75,x:81},{id:'Флотомашина',v:'Уровень пульпы, %',lo:60,hi:80,x:71},{id:'Сгуститель',v:'Плотность слива, г/л',lo:0,hi:3,x:1.4}],why:'',
 sm:[{id:'П-201',w:'СБ-201',b:1,a1:null,a2:null,st:0},{id:'П-202',w:'СБ-202',b:0,a1:.41,a2:.43,st:1},{id:'П-203',w:'СБ-203',b:0,a1:.37,a2:.46,st:1},{id:'П-204',w:'СБ-204',b:0,a1:.4,a2:.41,st:2}],
 grade:.4,mill:{x:130,ph:9.1,r:380},task:1200,
 ds:[{id:'assay',n:'Анализы проб',src:'ЛИМС',own:'Геолог',f:'каждый час'},{id:'trips',n:'Рейсы и вес',src:'Диспетчеризация',own:'Диспетчер',f:'5 минут'},{id:'tele',n:'Телеметрия техники',src:'Диспетчеризация',own:'',f:'1 минута'},{id:'proc',n:'Технологические параметры',src:'АСУ ТП',own:'Технолог',f:'10 секунд'},{id:'fin',n:'Заказы и оплаты',src:'ERP',own:'Финансы',f:'раз в сутки'},{id:'cam',n:'События камер',src:'Видеоаналитика',own:'Охрана труда',f:'сразу'}],
 rows:[['П-191',40,41,.31],['П-192',41,42,.44],['П-192',41,42,.44],['П-193',42,43,null],['П-194',43,44,.52],['П-195',44,45,5.2],['П-196',45,46,.29],['П-197',47,46,.33],['П-198',47,48,.38],['П-199',48,49,.41]].map(function(x,i){return{k:i,p:x[0],a:x[1],b:x[2],g:x[3]}}),
 fl:[{id:'f1',n:'ЛИМС → хранилище',st:1,e:''},{id:'f2',n:'Диспетчеризация → хранилище',st:2,e:'Поле «вес» пришло в килограммах, ждали тонны'},{id:'f3',n:'АСУ ТП → архив → хранилище',st:1,e:''},{id:'f4',n:'ERP → хранилище',st:1,e:''}],
 rule:{on:false,lim:70},cam:{th:.6,l:[{id:'a',t:'Рабочий без каски',w:'Камера 05, склад',p:.91,b:[58.3,57.5,4.2,17.5],st:0},{id:'b',t:'Человек рядом с машиной',w:'Камера 04, погрузка',p:.84,b:[46.5,63,5,18],st:0},{id:'c',t:'Человек на дороге',w:'Камера 02, карьерная дорога',p:.43,b:[61,28,11,17],st:0}]},
 pd:[{id:1,n:'Качество концентрата по партиям',ds:['assay','proc'],to:'Покупатели концентрата',pr:900,cl:3,cost:700,right:true,on:false}],
 net:{main:true,use:'main',lte:true,rules:{'Офис>DMZ':1,'DMZ>Фабрика':1,'Офис>Фабрика':1,'Карьер>DMZ':1,'Подрядчик>DMZ':0,'Подрядчик>Фабрика':0}},
 ac:[{id:1,n:'Наладчик MES, подрядчик К-4',z:'Фабрика',h:4,st:0},{id:2,n:'Аудитор ERP',z:'Офис',h:24,st:0}],
 hs:[{id:'С-1',cpu:32},{id:'С-2',cpu:32}],vm:[{id:'ERP',h:'С-1',cpu:12},{id:'База данных',h:'С-1',cpu:10},{id:'Диспетчеризация',h:'С-1',cpu:8},{id:'ЛИМС',h:'С-2',cpu:4},{id:'Видео',h:'С-2',cpu:6}],bk:{t:'вчера, 02:00',ok:true,test:false},
 li:[{id:'l1',n:'ERP, рабочие места',q:60,u:41,p:540},{id:'l2',n:'Геологический пакет',q:6,u:6,p:4200},{id:'l3',n:'Офисный пакет',q:80,u:66,p:120}],
 tk:[{id:'О-51',t:'Нет связи с весами на КПП',p:2,who:'',st:0},{id:'О-52',t:'Новый ноутбук геологу',p:0,who:'Поддержка',st:1}],
 ini:[['Предиктивное ТО техники',8,4,3],['Оптимизация извлечения',9,6,5],['Учёт топлива',7,2,1],['Видеоаналитика охраны труда',6,3,3],['Дашборд руководства',5,2,1],['Единое хранилище данных',8,6,4],['Электронный наряд',6,3,2],['Продажа данных о качестве',4,4,6]].map(function(x,i){return{id:i,n:x[0],v:x[1],e:x[2],r:x[3]}}),
 it:{y1:1,staff:9,w:2400,inf:1},
 sel:{k:'ERP',w:[5,4,4,5,3],pick:{}},
 raci:{},cand:[{id:1,n:'Кандидат 1',job:'CIO',y:12,l:5,erp:1,ot:1,en:2,st:0},{id:2,n:'Кандидат 2',job:'CDO',y:9,l:2,erp:1,ot:0,en:3,st:0},{id:3,n:'Кандидат 3',job:'Инженер промышленных сетей',y:8,l:3,erp:0,ot:1,en:2,st:1}],
 tm:[['CDO','Цифра и ИИ',0],['CIO','ИТ и безопасность',0],['Инженер инфраструктуры','ИТ и безопасность',1],['Инженер промышленных сетей','ИТ и безопасность',0],['Аналитик 1С/ERP','ERP',1],['Программист 1С/ERP','ERP',1],['Инженер данных','Цифра и ИИ',1],['Специалист по моделям','Цифра и ИИ',0],['Поддержка пользователей','ИТ и безопасность',1]].map(function(x,i){return{id:i,r:x[0],g:x[1],on:x[2],ld:x[2]?[0,0,80,0,115,90,95,0,60][i]:0}}),
 fuel:{idle:4,part:false}}}
/* Скважины на разрезе: содержание по метрам вокруг наклонного рудного тела. */
function wells(){var r=gen(77),L=[];[['СБ-201',60],['СБ-202',150],['СБ-203',240],['СБ-204',330],['СБ-205',420]].forEach(function(w,i){var g=[],c=62+i*11;for(var m=0;m<150;m+=5){var q=Math.exp(-Math.pow((m-c)/13,2))*.62+.03+Math.abs(nrm(r))*.05;g.push(+q.toFixed(2))}L.push({id:w[0],x:w[1],dep:150,g:g})});return L}

var S=rd(KEY,null);if(!S||S.v!==5)S=fresh();
function save(){V.av=0;S.log=S.log.slice(0,60);wr(KEY,S)}

/* ── График запуска: метод критического пути ── */
function cpm(){var T={},L=S.pr;L.forEach(function(p){var s=0;p.dep.forEach(function(k){s=Math.max(s,T[k].e)});T[p.id]={s:s,e:s+p.dur+(S.late[p.id]||0)}});var end=Math.max.apply(0,L.map(function(p){return T[p.id].e}));
 L.slice().reverse().forEach(function(p){var f=end;L.forEach(function(q){if(q.dep.indexOf(p.id)>=0)f=Math.min(f,T[q.id].ls)});T[p.id].ls=f-(T[p.id].e-T[p.id].s);T[p.id].slack=T[p.id].ls-T[p.id].s});T.end=end;return T}
if(!S.plan0)S.plan0=cpm().end;
var DAY=118,D0=new Date(Date.now()-DAY*864e5);function dt(n){var x=new Date(D0.getTime()+n*864e5);return('0'+x.getUTCDate()).slice(-2)+'.'+('0'+(x.getUTCMonth()+1)).slice(-2)+'.'+x.getUTCFullYear()}

/* ── Карьер: сколько тонн даёт смена при таком распределении машин ── */
function risk(t){var P=[['Вибрация',45*t.vib],['Температура',30*t.tmp],['Моточасы',15*cl(t.h/10000,0,1)],['Быстрое ухудшение',10*t.dyn]];return{v:Math.round(sum(P,function(x){return x[1]})),p:P}}
function pit(list){var o={t:0,q:0,by:{}};S.ex.forEach(function(x){var L=(list||S.tr).filter(function(t){return!t.st&&t.ex===x.id}),n=L.length,pay=n?sum(L,function(t){return t.pay})/n:0,want=n*pay*60/x.cyc,got=Math.min(want,x.cap),q=want?Math.max(0,1-got/want):0;o.by[x.id]={n:n,want:want,got:got,q:q};o.t+=got*10;o.q+=q*n*10});return o}
function best(){var L=S.tr.filter(function(t){return!t.st}),b=null;for(var m=0;m<1<<L.length;m++){var C=L.map(function(t,i){return{st:0,pay:t.pay,ex:m>>i&1?'ЭК-2':'ЭК-1'}}),p=pit(C),mv=0;L.forEach(function(t,i){if(t.ex!==C[i].ex)mv++});if(!b||p.t>b.t+.2||(p.t>b.t-.5&&p.q<b.q-.01)||(Math.abs(p.t-b.t)<=.5&&Math.abs(p.q-b.q)<=.01&&mv<b.mv))b={t:p.t,q:p.q,mv:mv,C:C,L:L}}return b}

/* ── Регрессия: метод наименьших квадратов, считается здесь же ── */
function ols(X,y){var n=X[0].length,M=[],i,j,k;for(i=0;i<n;i++){M[i]=[];for(j=0;j<n;j++)M[i][j]=sum(X,function(r){return r[i]*r[j]})+(i===j?1e-6:0);M[i][n]=X.reduce(function(s,r,q){return s+r[i]*y[q]},0)}
 for(i=0;i<n;i++){var p=i;for(j=i+1;j<n;j++)if(Math.abs(M[j][i])>Math.abs(M[p][i]))p=j;var t=M[i];M[i]=M[p];M[p]=t;for(j=0;j<n;j++)if(j!==i){var f=M[j][i]/M[i][i];for(k=i;k<=n;k++)M[j][k]-=f*M[i][k]}}return M.map(function(r,q){return r[n]/r[q]})}
function dot(a,b){return a.reduce(function(s,x,i){return s+x*b[i]},0)}
var REC=(function(){var r=gen(4211),P=[],f=function(x,ph,q,g){var a=(x-100)/50,b=ph-9.5,c=(q-500)/300,e=(g-.4)/.2;return[1,a,a*a,b,b*b,c,c*c,e]};
 for(var i=0;i<80;i++){var x=60+r()*90,ph=8.5+r()*2,q=200+r()*600,g=.2+r()*.4,y=82-6*Math.pow((x-88)/50,2)*2-6.5*Math.pow(ph-9.6,2)-7*Math.pow((q-540)/300,2)+5*(g-.4)/.2+nrm(r)*.9;P.push({f:f(x,ph,q,g),y:y})}
 var tr=P.slice(0,60),te=P.slice(60),w=ols(tr.map(function(p){return p.f}),tr.map(function(p){return p.y})),T=te.map(function(p){return[p.y,dot(w,p.f)]});
 return{f:f,w:w,T:T,mae:sum(T,function(t){return Math.abs(t[0]-t[1])})/T.length,at:function(m,g){return cl(dot(w,f(m.x,m.ph,m.r,g)),40,92)}}})();
function recNow(){return REC.at(S.mill,S.grade)}
function recBest(){var b=null;for(var x=60;x<=150;x+=5)for(var p=8.5;p<=10.5;p+=.1)for(var r=200;r<=800;r+=20){var m={x:x,ph:+p.toFixed(1),r:r},v=REC.at(m,S.grade)-r*.002;if(!b||v>b.v)b={v:v,m:m}}return b.m}
var FU=(function(){var r=gen(909),X=[],y=[];for(var i=0;i<70;i++){var km=60+r()*90,t=80+r()*200,id=r()*5;X.push([1,km,t/10,id]);y.push(18+1.15*km+1.2*t/10+24*id+nrm(r)*5)}var w=ols(X.slice(0,50),y.slice(0,50)),e=0;for(i=50;i<70;i++)e+=Math.abs(y[i]-dot(w,X[i]))/20;return{w:w,mae:e}})();
function fuelNow(){var L=S.tr.filter(function(t){return!t.st}).length,p=pit(),id=p.q/Math.max(1,L),km=96,t=p.t/Math.max(1,L);var P=[['Запуск и прогрев',FU.w[0]*L],['Пробег',FU.w[1]*km*L],['Груз',FU.w[2]*t/10*L],['Ожидание у экскаватора',FU.w[3]*id*L]];return{P:P,l:sum(P,function(x){return x[1]}),id:p.q}}

/* ── Качество данных: настоящая проверка строк таблицы ── */
function bad(){var seen={},o=[];S.rows.forEach(function(r){var e=[];if(r.g==null)e.push('нет значения');else if(r.g>3)e.push('вне диапазона 0-3%');if(r.b<=r.a)e.push('интервал наоборот');var k=r.p+r.a;if(seen[k])e.push('повтор');seen[k]=1;if(e.length)o.push({r:r,e:e.join(', ')})});return o}
function dq(){return Math.round(100*(1-bad().length/Math.max(1,S.rows.length)))}
/* Путь из одной зоны в другую по разрешённым правилам. */
function reach(a,b){return!!S.net.rules[a+'>'+b]}
function netBad(){return['Офис','Подрядчик'].filter(function(z){return reach(z,'Фабрика')})}

function free(k){return S.bud[k].lim-sum(S.led.filter(function(x){return x.d===k}),function(x){return x.a})}
function gap(){return S.tm.filter(function(x){return!x.on}).length}
function MET(){var p=pit(),c=cpm(),r=recNow();return{late:[c.end-S.plan0,'Сдвиг запуска',' дн',0,-1],capex:[free('capex'),'Свободно на строительство',' $',0,1],opex:[free('opex'),'Свободно на эксплуатацию',' $',0,1],tr:[S.tr.filter(function(t){return!t.st}).length,'Самосвалов на линии','',0,1],tons:[p.t,'Руда за смену',' т',0,1],rec:[r,'Извлечение','%',1,1],wo3:[p.t*S.grade/100*r/100*1000,'WO₃ в концентрате за смену',' кг',0,1],wo:[S.wo.filter(function(w){return w.st<2}).length,'Открытых нарядов','',0,0],q:[p.q,'Парк ждёт погрузки за смену',' маш.-ч',1,-1],rk:[Math.max.apply(0,S.tr.filter(function(t){return!t.st}).map(function(t){return risk(t).v})),'Худший индекс риска на линии','',0,-1],fu:[fuelNow().l,'Топливо за смену',' л',0,-1],dq:[dq(),'Качество анализов','%',0,1],gap:[gap(),'Свободных мест в ИТ','',0,-1],sec:[netBad().length,'Прямых путей в сеть фабрики','',0,-1],ask:[ask(),'Обращений с сайта без ответа','',0,-1]}}
function fmt(m,v){return num(v==null?m[0]:v,m[3])+m[2]}

/* ── Действия. Каждое меняет данные, пишет журнал и показывает последствия ── */
var n0=0;function nid(p){n0++;return p+'-'+(100+S.log.length+n0)}
var ACT={
 cms:function(){S.cms={q:0,t:Date.now()};return'Ответы на обращения с сайта отправлены, черновик новости готов'},
 /* Новая смена: рудник меняется сам, чтобы людям и ИИ было что решать. */
 shift:function(){var k=S.shift++%3,L=S.tr.filter(function(t){return!t.st});S.ai.day=0;S.ai.rej={};S.po.forEach(function(p){if(p.st===2&&!p.w){p.st=3;by(S.st,p.i).q+=p.q}});
  if(k===0){L.forEach(function(t,i){t.ex=i<L.length-1?'ЭК-1':'ЭК-2'});S.cms.q+=1;return'Новая смена: машины съехались к одному экскаватору'}
  if(k===1){S.mill={x:Math.min(150,S.mill.x+35),ph:+Math.max(8.5,S.mill.ph-.4).toFixed(1),r:S.mill.r};return'Новая смена: руда стала твёрже, извлечение упало'}
  var t=L.sort(function(x,y){return risk(x).v-risk(y).v})[1]||S.tr[0];t.vib=.82;t.tmp=.7;t.dyn=.6;S.rows.push({k:Date.now(),p:'П-2'+(10+S.shift),a:50,b:51,g:4.1});return'Новая смена: у '+t.id+' растёт вибрация, в анализах ошибка'},
 delay:function(){S.late.ot=(S.late.ot||0)+14;by(S.con,'К-4').ok-=12;return'Промышленная сеть фабрики задержана на 14 дней'},
 boost:function(){if(free('capex')<18000)return'!Не хватает лимита';S.late.ot=Math.max(0,(S.late.ot||0)-10);S.fixed.boost=1;S.led.push({d:'capex',t:'Вторая бригада, промышленная сеть',a:18000,paid:0});return'Вторая бригада согласована за 18 000 $'},
 watch:function(){S.fixed.watch=1;return'Контрольная точка поставлена, отвечает CIO'},
 dur:function(id,x){var p=by(S.pr,id);p.dur=cl(p.dur+ +x,5,200);return p.n+': срок '+p.dur+' дн'},
 accept:function(id){var c=by(S.con,id);if(c.ph>=c.of)return'!Все этапы уже приняты';c.ph++;var ps=S.pr.filter(function(p){return p.c===id}),a=Math.round(sum(ps,function(p){return p.cost})/c.of);S.led[0].paid+=a;ps.forEach(function(p){p.pct=Math.min(100,p.pct+Math.round(100/c.of))});return'Этап '+c.ph+' принят, к оплате '+usd(a)},
 scan:function(){var t=by(S.tr,'СА-07');t.vib=.92;t.tmp=.86;t.dyn=.8;if(S.rule.on&&risk(t).v>=S.rule.lim&&!S.wo.some(function(w){return w.o==='СА-07'&&w.st<2})){t.st=1;S.wo.unshift({id:nid('ТО'),o:t.id,t:'Диагностика по индексу риска '+risk(t).v,who:'Бригада 2',st:0,part:'flt',need:2});return'Индекс СА-07 вырос до '+risk(t).v+'. Правило само остановило машину и создало наряд'}return'Новые показания: индекс риска СА-07 вырос до '+risk(t).v},
 stop:function(id){var t=by(S.tr,id);t.st=1;return id+' снят с линии на диагностику'},
 back:function(id){var t=by(S.tr,id);if(S.wo.some(function(w){return w.o===id&&w.st<2}))return'!Сначала закройте наряд';t.st=0;return id+' снова на линии'},
 wo:function(id){S.wo.unshift({id:nid('ТО'),o:id,t:'Диагностика и замена фильтров',who:'Бригада 2',st:0,part:'flt',need:2});return'Наряд на '+id+' создан, назначена бригада 2'},
 resv:function(id){var w=by(S.wo,id),i=by(S.st,w.part),f=i.q-i.res,q=Math.min(f,w.need-(w.got||0));i.res+=q;w.got=(w.got||0)+q;w.st=1;if(w.got<w.need){var k=w.need-w.got;S.po.unshift({id:nid('ЗК'),i:i.id,q:k,a:k*i.p,st:0,by:'',w:w.id});return'Зарезервировано '+q+', не хватает '+k+': создана заявка на закупку'}return'Запчасти зарезервированы'},
 offer:function(id,k){var p=by(S.po,id),o=OFF(p)[+k];p.by=o.n;p.a=o.a;p.st=1;return'Выбран '+o.n+': '+usd(o.a)+', '+o.d+' дн'},
 order:function(id){var p=by(S.po,id);if(free('opex')<p.a)return'!Не хватает лимита эксплуатации';p.st=2;S.led.push({d:'opex',t:'Заказ '+p.id+', '+by(S.st,p.i).n.toLowerCase(),a:p.a,paid:0,po:p.id});return'Заказ '+p.id+' согласован, лимит зарезервирован'},
 recv:function(id){var p=by(S.po,id),i=by(S.st,p.i);p.st=3;i.q+=p.q;var w=p.w&&by(S.wo,p.w);if(w){i.res+=p.q;w.got=w.need}S.led.forEach(function(l){if(l.po===id)l.paid=l.a});return'Поставка принята: '+i.n.toLowerCase()+', '+p.q+' шт'},
 close:function(id){var w=by(S.wo,id);if(w.part&&(w.got||0)<w.need)return'!Ждём запчасти';if(w.part){var i=by(S.st,w.part);i.q-=w.need;i.res-=w.need}w.st=2;var t=by(S.tr,w.o);if(t){t.st=0;t.vib=.22;t.tmp=.2;t.dyn=.05}return'Наряд '+id+' закрыт'+(t?', '+t.id+' снова на линии':'')},
 need:function(id){var i=by(S.st,id),q=Math.max(1,i.min*2-i.q);S.po.unshift({id:nid('ЗК'),i:id,q:q,a:q*i.p,st:0,by:''});return'Заявка: '+i.n.toLowerCase()+', '+q},
 move:function(id){var t=by(S.tr,id);t.ex=t.ex==='ЭК-1'?'ЭК-2':'ЭК-1';return id+' направлен к '+t.ex},
 opt:function(){var b=best();b.L.forEach(function(t,i){t.ex=b.C[i].ex});S.fuel.opt=1;return'Машины распределены: переставлено '+b.mv},
 fplan:function(){S.fuel.part=true;return'Новое распределение включено в план следующих смен'},
 send:function(w){S.sm.unshift({id:nid('П'),w:w,b:0,a1:null,a2:null,st:0});return'Проба со скважины '+w+' отправлена в лабораторию'},
 res:function(id,a,b){var s=by(S.sm,id);a=parseFloat(String(a).replace(',','.'));b=parseFloat(String(b).replace(',','.'));if(!(a>0&&a<5&&b>0&&b<5))return'!Введите два значения от 0 до 5%';s.a1=a;s.a2=b;s.st=1;return'Результат '+id+' внесён: '+num((a+b)/2,2)+'% WO₃'},
 appr:function(id){var s=by(S.sm,id);if(rpd(s)>10)return'!Параллельные анализы расходятся больше чем на 10%, нужен повтор';s.st=2;if(s.b){S.grade=+((s.a1+s.a2)/2).toFixed(2);return'Анализ утверждён, содержание в партии теперь '+num(S.grade,2)+'%'}return'Анализ '+id+' утверждён'},
 redo:function(id){var s=by(S.sm,id);s.a1=s.a2=null;s.st=0;return'Проба '+id+' отправлена на повтор'},
 cool:function(){by(S.eq,'Мельница').x=62;return'Смазка мельницы восстановлена, температура в норме'},
 why:function(v){if(!v)return'!Выберите причину';S.why=v;return'Причина простоя в 4-м часу записана: '+v.toLowerCase()},
 tune:function(){S.mill=recBest();return'Режим из модели применён в симуляторе'},
 task:function(){S.task=Math.round(pit().t);return'Сменное задание MES обновлено'},
 imp:function(){S.wl=wells();S.wl.push({id:'СБ-206',x:505,dep:150,g:S.wl[4].g.map(function(v,i,a){return +((a[Math.max(0,i-2)]||.03)*.9).toFixed(2)})});return'Загружен пример: добавлена скважина СБ-206'},
 fixr:function(k){var r=S.rows.filter(function(x){return x.k===+k})[0];if(r.b<=r.a){var t=r.a;r.a=r.b;r.b=t+0;if(r.a===r.b)r.b++}else if(r.g>3)r.g=+(r.g/10).toFixed(2);else S.rows=S.rows.filter(function(x){return x!==r});return'Запись '+r.p+' исправлена'},
 own:function(id,v){by(S.ds,id).own=v;return'Владелец данных: '+(v||'не назначен')},
 run:function(id){var f=by(S.fl,id);if(f.st===2)return'!Поток остановлен: '+f.e;f.t=1;return'Загрузка «'+f.n+'» прошла без ошибок'},
 fixf:function(id){var f=by(S.fl,id);f.st=1;f.e='';return'Правило исправлено: килограммы переводятся в тонны'},
 rule:function(){S.rule.on=!S.rule.on;return S.rule.on?'Правило включено: наряд создаётся сам при индексе от '+S.rule.lim:'Правило выключено'},
 cam:function(id,v){var c=by(S.cam.l,id);c.st=+v;if(+v===1)S.tk.unshift({id:nid('О'),t:'Охрана труда: '+c.t.toLowerCase(),p:2,who:'',st:0});return+v===1?'Нарушение подтверждено, создана задача':'Отмечено как ложное'},
 prod:function(id){var p=by(S.pd,+id);if(!p.right)return'!Сначала подтвердите права на данные';p.on=!p.on;return p.on?'Продукт открыт покупателям в демо':'Продукт снят'},
 cut:function(){S.net.main=!S.net.main;if(!S.net.main&&S.net.use==='main')S.net.use='none';else if(S.net.main&&S.net.use==='none')S.net.use='main';return S.net.main?'Основной канал восстановлен':'Основной канал отключился: площадка работает автономно'},
 sw:function(){S.net.use=S.net.use==='sat'?(S.net.main?'main':'none'):'sat';return S.net.use==='sat'?'Площадка перешла на спутник, видео в офис остановлено':'Площадка вернулась на основной канал'},
 fw:function(k){S.net.rules[k]=S.net.rules[k]?0:1;return'Правило '+k.replace('>',' → ')+': '+(S.net.rules[k]?'разрешено':'закрыто')},
 acc:function(id,v){var a=by(S.ac,+id);a.st=+v;if(+v===1&&a.z==='Фабрика')S.net.rules['Подрядчик>DMZ']=1;return+v===1?'Доступ на '+a.h+' ч выдан через промежуточную зону, с записью действий':'В доступе отказано'},
 vm:function(id){var v=by(S.vm,id),to=v.h==='С-1'?'С-2':'С-1',l=sum(S.vm.filter(function(x){return x.h===to}),function(x){return x.cpu});if(l+v.cpu>by(S.hs,to).cpu)return'!На '+to+' не хватит ядер';v.h=to;return id+' перенесена на '+to},
 bk:function(){S.bk.test=true;return'Копия проверена: база поднялась из неё в тестовой среде'},
 lic:function(id){var l=by(S.li,id),k=l.q-l.u;if(k<1)return'!Свободных мест нет';l.q=l.u;S.led[1].a-=k*l.p;return'Снято '+k+' мест, экономия '+usd(k*l.p)+' в год'},
 tk:function(id){var t=by(S.tk,id);if(!t.who){t.who='Поддержка';t.st=1;return'Обращение '+id+' взято в работу'}t.st=2;return'Обращение '+id+' закрыто'},
 pick:function(k,n){S.sel.pick[k]=n;return k+': выбран вариант «'+n+'»'},
 cand:function(id){var c=by(S.cand,+id),e=REQ(c).filter(function(x){return!x[1]});if(c.st===0&&e.length)return'!Не проходит: '+e.map(function(x){return x[0].toLowerCase()}).join(', ');c.st++;if(c.st===3){var t=S.tm.filter(function(x){return x.r===c.job&&!x.on})[0];if(t){t.on=1;t.ld=70}return c.n+' в команде: '+c.job}return c.n+': '+CST[c.st].toLowerCase()},
 crm:function(id){var x=deals().filter(function(q){return String(q.id)===id})[0];if(x.s>=4)return'!Сделка уже закрыта';if(x.site){S.crm.unshift({id:'s'+x.id,n:x.n,v:x.v,s:1,from:x.id})}else by(S.crm,x.id).s++;return x.n+': '+CS[Math.min(4,x.s+1)].toLowerCase()},
 mode:function(){S.mode=S.mode==='build'?'run':'build';return S.mode==='run'?'Режим: эксплуатация':'Режим: строительство'}};
function rpd(s){return s.a1==null?0:Math.abs(s.a1-s.a2)/((s.a1+s.a2)/2)*100}
function OFF(p){var b=p.q*by(S.st,p.i).p;return[{n:'Поставщик А',a:Math.round(b*.92),d:21,o:78},{n:'Поставщик Б',a:Math.round(b),d:5,o:94},{n:'Поставщик В',a:Math.round(b*1.12),d:2,o:90}]}
var CST=['Отклик','Собеседование','Предложение','В команде'],CS=['Новый','Переговоры','Образец','Договор','Поставка'];
/* Обязательные требования к руководителю — из задания клиента. */
function REQ(c){return c.job==='CDO'||c.job==='CIO'?[['8 лет в ИТ',c.y>=8],['3 года руководителем в промышленности',c.l>=3],['Внедрение ERP целиком, с цифрами',!!c.erp],['Опыт с АСУ ТП, MES, SCADA',!!c.ot],['Английский от B2',c.en>=2]]:[['5 лет по профилю',c.y>=5],['Опыт с промышленными сетями',!!c.ot]]}
function deals(){return rd('kt-leads-1',[]).filter(function(l){return l.role==='buy'&&!S.crm.some(function(c){return c.from===l.id})}).map(function(l){return{id:l.id,n:l.org,v:0,s:0,site:1}}).concat(S.crm)}

/* ── Сквозные цепочки. Шаг: текст, куда перейти, действие, выполнено ли ── */
function wo7(){return S.wo.filter(function(w){return w.o==='СА-07'&&w.part})[0]}function po7(){var w=wo7();return w&&S.po.filter(function(p){return p.w===w.id})[0]}
var CH={
 delay:{t:'Подрядчик задерживает запуск',m:'build',why:'Промышленная сеть держит MES, ЛИМС и испытания',s:[
  ['Зафиксировать задержку','proj','plan',function(){return'delay'},function(){return S.late.ot>0||S.fixed.boost}],
  ['Согласовать вторую бригаду','proj','bud',function(){return'boost'},function(){return S.fixed.boost}],
  ['Поставить контрольную точку','proj','con',function(){return'watch'},function(){return S.fixed.watch}]]},
 truck:{t:'Самосвал СА-07 скоро сломается',m:'run',why:'Модель видит рост вибрации и температуры',s:[
  ['Получить свежие показания','data','mod',function(){return'scan'},function(){return by(S.tr,'СА-07').vib>.8||wo7()}],
  ['Снять машину с линии','prod','pit',function(){return'stop:СА-07'},function(){return by(S.tr,'СА-07').st||(wo7()&&wo7().st===2)}],
  ['Создать наряд','res','eam',function(){return'wo:СА-07'},function(){return!!wo7()}],
  ['Зарезервировать запчасти','res','eam',function(){return'resv:'+wo7().id},function(){return wo7()&&wo7().got>0}],
  ['Выбрать поставщика','res','buy',function(){return'offer:'+po7().id+':1'},function(){var p=po7();return p?p.st>0:wo7()&&wo7().got>=wo7().need}],
  ['Согласовать заказ','res','buy',function(){return'order:'+po7().id},function(){var p=po7();return p?p.st>1:wo7()&&wo7().got>=wo7().need}],
  ['Принять поставку','res','stk',function(){return'recv:'+po7().id},function(){var p=po7();return p?p.st>2:wo7()&&wo7().got>=wo7().need}],
  ['Закрыть ремонт','res','eam',function(){return'close:'+wo7().id},function(){return wo7()&&wo7().st===2}]]},
 ore:{t:'Содержание в руде может быть ниже',m:'run',why:'Проба партии П-201 ещё не внесена',s:[
  ['Внести результат пробы','prod','lab',function(){return'res:П-201:0.31:0.33'},function(){return by(S.sm,'П-201').st>0}],
  ['Утвердить анализ','prod','lab',function(){return'appr:П-201'},function(){return by(S.sm,'П-201').st>1}],
  ['Обновить задание фабрике','prod','mill',function(){return'task'},function(){return S.done.task}],
  ['Подобрать режим по модели','prod','mill',function(){return'tune'},function(){return S.done.tune}]]},
 fuel:{t:'Топливо уходит на ожидание',m:'run',why:'У первого экскаватора очередь, второй простаивает',s:[
  ['Распределить машины','prod','pit',function(){return'opt'},function(){return S.done.opt}],
  ['Включить в план смен','data','fuel',function(){return'fplan'},function(){return S.fuel.part}]]},
 net:{t:'Офис видит сеть фабрики напрямую',m:'build',why:'Такой путь закрывают до пуска: вирус из почты дойдёт до оборудования',s:[
  ['Закрыть прямой доступ','it','sec',function(){return'fw:Офис>Фабрика'},function(){return!S.net.rules['Офис>Фабрика']}],
  ['Выдать подрядчику временный доступ','it','sec',function(){return'acc:1:1'},function(){return by(S.ac,1).st>0}]]},
 team:{t:'Некому отвечать за ИТ',m:'build',why:'Место CIO свободно, есть подходящий кандидат',s:[
  ['Позвать на собеседование','team','hire',function(){return'cand:1'},function(){return by(S.cand,1).st>0}],
  ['Сделать предложение','team','hire',function(){return'cand:1'},function(){return by(S.cand,1).st>1}],
  ['Принять в команду','team','hire',function(){return'cand:1'},function(){return by(S.cand,1).st>2}]]}};
function chStep(k){var L=CH[k].s;for(var i=0;i<L.length;i++)if(!L[i][4]())return i;return L.length}
function act(q){var a=q.split(':'),f=ACT[a[0]];if(!f)return;sync();var v0=vals(),m0=MET(),t=f.apply(null,a.slice(1));if(t&&t.charAt(0)==='!'){toast(t.slice(1));return false}
 S.done[a[0]]=1;S.hint=false;var m1=MET(),ch=[];Object.keys(m1).forEach(function(k){if(Math.abs(m1[k][0]-m0[k][0])>(m1[k][3]?.05:.5))ch.push([k,m0[k][0],m1[k][0]])});
 S.log.unshift({t:Date.now(),x:t,c:ch.length});S.cons=a[0]==='mode'||a[0]==='shift'?null:{x:t,ch:ch};V.undo=0;note(EVT[a[0]]?'ev':'man',t,diff(v0,vals()),'');if(a[0]==='mode')S.dec.pop();if(a[0]==='shift')toast(t);
 if(!S.sc)Object.keys(CH).forEach(function(k){if(!S.sc&&chStep(k)>0&&chStep(k)<CH[k].s.length&&CH[k].s.some(function(s){try{return s[3]().split(':')[0]===a[0]}catch(e){return false}}))S.sc=k});save();return true}
