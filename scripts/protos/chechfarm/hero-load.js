/* Загрузка роликов первого экрана — первым скриптом страницы, до 3D-заставки
   (владелец DevUz, 24.12.2026: «Анимация скрола должна начинать грузиться на
   этапе заставки чехфарм, чтобы без этого прогруза было»). Раньше сцена ждала
   события load всей страницы вместе с заставкой, и после неё стояло «0%».
   Качаются по одному: пять этапов вперёд, потом те же назад; первый готов, пока
   идёт заставка. Готовый ролик — blob-адрес в url, on(имя) сообщает о нём.
   __ROOT__, __IMG__, __V__ подставляет gen.mjs. */
(function(){
var w=window,r=document.documentElement,C=w.cfClips={url:{},on:null};
if(r.classList.contains('rm')||!w.crypto||!crypto.subtle||!w.fetch||!w.Blob||(navigator.connection&&navigator.connection.saveData))return;
var set=matchMedia('(max-width: 899px), (orientation: portrait)').matches?'m':'d';
function get(u,n,first){return fetch(u,{credentials:'same-origin',priority:first?'high':'low',signal:w.AbortSignal&&AbortSignal.timeout?AbortSignal.timeout(60000):undefined}).then(function(x){if(!x.ok)throw 0;return x.arrayBuffer()}).catch(function(e){if(n<1)throw e;return new Promise(function(ok){setTimeout(ok,900)}).then(function(){return get(u,n-1,first)})})}
var key=get('__ROOT__/promo/scene',2,true).then(function(b){return crypto.subtle.importKey('raw',b,'AES-GCM',false,['decrypt'])});
var q=['1f','2f','3f','4f','5f','1r','2r','3r','4r','5r'];
/* Ключа нет — роликов не качаем вовсе: расшифровать их нечем, сцена на постерах. */
key.then(function next(){var k=q.shift();if(!k)return;
  Promise.all([get('__IMG__/clips/'+set+k+'.bin?v=__V__',2,k==='1f'),key])
  .then(function(x){return crypto.subtle.decrypt({name:'AES-GCM',iv:new Uint8Array(x[0],0,12)},x[1],new Uint8Array(x[0],12))})
  .then(function(b){C.url[k]=URL.createObjectURL(new Blob([b],{type:'video/mp4'}));if(C.on)C.on(k)})
  .catch(function(){}).then(next)},function(){});
})()
