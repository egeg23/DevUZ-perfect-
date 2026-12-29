/* Медиатека макета: файлы лежат в браузере (IndexedDB), никуда не уходят. Один код у сайта и панели. */
function idb(mode,f){return new Promise(function(ok,no){var q;try{q=indexedDB.open('av-media-1',1)}catch(e){no(e);return}q.onupgradeneeded=function(){q.result.createObjectStore('m',{keyPath:'id'})};q.onerror=function(){no(q.error)};q.onsuccess=function(){var b=q.result,t=b.transaction('m',mode),r=f(t.objectStore('m'));t.oncomplete=function(){b.close();ok(r&&r.result)};t.onerror=t.onabort=function(){b.close();no(t.error)}}})}
/* MAP: m:номер → адрес файла, TY: вид файла, RP: кадр сайта → чем заменили. */
var MAP={},TY={},RP={};
function mload(){return idb('readonly',function(s){return s.getAll()}).then(function(L){L.forEach(function(x){var k='m:'+x.id;if(!MAP[k])MAP[k]=URL.createObjectURL(x.blob);TY[k]=/^video/.test(x.blob.type)?'v':'i'});return L},function(){return[]})}
function mkey(u){var m=/\/(?:(pl-[a-z]+)-(?:16|9)|(f\d\d|s\d|author))\.webp/.exec(u);return m?m[1]||m[2]:''}
function R(u){var k=mkey(u);return k&&RP[k]&&MAP[RP[k]]||u}
/* Ссылка на кадр: свой файл m:…, место pl-…, кадр главы или план. */
function mref(r){return!r?'':r.slice(0,2)==='m:'?MAP[r]||'':R(K.img+'/'+r+(r.slice(0,3)==='pl-'?'-16':'')+'.webp')}
