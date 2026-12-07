'use strict';
/* Marcapaginapp: app de lectura social. Con config.js relleno usa Supabase (cuentas + datos compartidos);
   sin él funciona en modo local (solo este navegador). */

const CFG=window.MARCAPAGINAS_CONFIG||{};
const sb=(CFG.supabaseUrl&&CFG.supabaseAnonKey&&window.supabase)?window.supabase.createClient(CFG.supabaseUrl,CFG.supabaseAnonKey):null;
const STORE='marcapaginas.v1';
/* ¿Se está usando desde la app (Android o instalada en la pantalla de inicio) o desde el navegador?
   La app de Android abre la web con referrer «android-app://…»; se recuerda en esta sesión porque al recargar se pierde.
   Además, la app y la versión instalada van sin barra del navegador (display-mode standalone). */
// App nativa de Android: ventana propia que ofrece funciones del móvil a través de este objeto
const NATIVE=window.MarcapaginappNative||null;
const IN_APP=!!NATIVE||(()=>{try{
  if(document.referrer.startsWith('android-app://')||new URLSearchParams(location.search).has('apk'))sessionStorage.setItem('marcapaginas.app','1');
  return sessionStorage.getItem('marcapaginas.app')==='1'||matchMedia('(display-mode: standalone)').matches
    ||matchMedia('(display-mode: fullscreen)').matches||navigator.standalone===true}catch(e){return false}})();
// ¿Es la APK (y no la web instalada desde Chrome)? Y qué versión de APK: las APK nuevas abren la web con «?apk=N»
// (se pone en PWABuilder al generarlas); la primera no lo lleva, así que es la 1.
const IS_TWA=!NATIVE&&(()=>{try{return sessionStorage.getItem('marcapaginas.app')==='1'}catch(e){return false}})();
const APK_VER=NATIVE?(+NATIVE.version()||2):(()=>{try{const v=new URLSearchParams(location.search).get('apk');if(v)sessionStorage.setItem('marcapaginas.apkv',v);
  return +(sessionStorage.getItem('marcapaginas.apkv')||1)||1}catch(e){return 1}})();
const APK_PACKAGE='dev.pages.marcapaginapp.twa';
// ID de cliente de Google (público) para traer la biblioteca de Google Play Libros; sin él no sale el botón
const GOOGLE_CLIENT_ID=(window.MARCAPAGINAS_CONFIG||{}).googleClientId||'';
const APK_URL='descargas/marcapaginapp.apk';
let updWeb=false,updApk=null,apkChecked=false;
// Cada descarga de la APK lleva una dirección distinta (?v=…): así el móvil no «continúa» una descarga vieja a medias
const apkUrl=()=>APK_URL+'?v='+(updApk?+updApk.apk+'-':'')+Date.now().toString(36);
document.addEventListener('click',e=>{const a=e.target.closest&&e.target.closest('a[href*="marcapaginapp.apk"]');if(!a)return;a.href=apkUrl();
  // Apps hasta la 7: pasaban la descarga al navegador (y en Brave se quedaba en «Descargando…»). Se baja aquí y se guarda en Descargas.
  if(NATIVE&&APK_VER<8&&NATIVE.saveFile){e.preventDefault();e.stopPropagation();saveApkLegacy();return}
  // Brave para Android tiene un fallo con las APK: llega al 100 % pero se queda en «Descargando…» y no deja abrirla
  if(!NATIVE&&navigator.brave)setTimeout(()=>toast('Si Brave se queda en «Descargando…», es un fallo de Brave: descárgala con Chrome o Samsung Internet'),300)},true);
let apkSaving=false;
async function saveApkLegacy(){
  if(apkSaving)return;apkSaving=true;toast('Descargando la versión nueva… espera unos segundos');
  try{const r=await fetch(apkUrl(),{cache:'no-store'});if(!r.ok)throw 0;const blob=await r.blob();
    const b64=await new Promise((ok,ko)=>{const fr=new FileReader();fr.onload=()=>ok(String(fr.result).split(',')[1]);fr.onerror=ko;fr.readAsDataURL(blob)});
    const v=updApk?+updApk.apk:'nueva';
    if(!NATIVE.saveFile(b64,`Marcapaginapp-${v}.apk`,'application/vnd.android.package-archive'))throw 0;
    alert(`✓ Descargada: «Marcapaginapp-${v}.apk» está en la carpeta Descargas.\n\nÁbrela desde la app «Archivos» (o «Mis archivos») → Descargas y pulsa Instalar. Se instala encima y no pierdes nada.`);
  }catch(err){toast('No se ha podido descargar. Revisa tu conexión y vuelve a intentarlo.')}
  apkSaving=false;
}
const IS_ANDROID=/Android/i.test(navigator.userAgent);
// El botón de descargar la app solo sale en la web (nunca dentro de la app) y no en iPhone/iPad, donde no sirve
const showApk=()=>!IN_APP&&!/iPhone|iPad|iPod/.test(navigator.userAgent)&&!(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const apkHTML=(cls='btn ghost wide')=>showApk()?`<a class="${cls}" href="${apkUrl()}" download="Marcapaginapp.apk">📱 Descargar la app para Android</a>
  <p class="muted small">Es gratis y ocupa unos 4 MB. Al abrirla, Android te pedirá permiso para «instalar apps de origen desconocido»: acéptalo, es normal en apps que no vienen de Google Play.</p>`:'';
const COVERS=[['#1F4E5F','#F3E9D2'],['#7A2E3A','#F6E7E1'],['#2F5D3A','#EAF2E3'],['#E2B33C','#2A2412'],['#3B3F7A','#E8E9FA'],
  ['#C8553D','#FFF1E8'],['#3A1D10','#FFD9C2'],['#5E4B8B','#F1ECFA'],['#0E6E8C','#E3F4F8'],['#B9C4C9','#1C2629'],['#8A5A2B','#FBEBD7']];
const AVATAR_COLORS=['#C2410C','#7A2E3A','#3B3F7A','#C8553D','#5E4B8B','#0E6E8C','#8A5A2B','#B45309'];
const LABEL={want:'Quiero leer',reading:'Leyendo',read:'Leído',dnf:'No terminado'};
const SHELVES={want:'Quiero leer',reading:'Leyendo',read:'Leídos',dnf:'No terminados'};
const FORMAT={paper:'Papel',ebook:'Electrónico',both:'Ambos'};
// Un libro en «Ambos» cuenta como de papel y como electrónico a la vez
const hasFormat=(b,f)=>f==='all'||(f==='none'?!b.format:f==='both'?b.format==='both':b.format===f||b.format==='both');
const MONTHS=['E','F','M','A','M','J','J','A','S','O','N','D'];
const CATALOG=[["Tomás Nevinson","Javier Marías",680],["El italiano","Arturo Pérez-Reverte",400],["Tokio blues","Haruki Murakami",384],
  ["Orgullo y prejuicio","Jane Austen",432],["Ensayo sobre la ceguera","José Saramago",432],["La casa de los espíritus","Isabel Allende",496],
  ["Un mundo feliz","Aldous Huxley",256],["El principito","Antoine de Saint-Exupéry",96],["Los asquerosos","Santiago Lorenzo",200],
  ["El túnel","Ernesto Sabato",160]];

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s).normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const clone=x=>JSON.parse(JSON.stringify(x));
const TODAY=new Date(),YEAR=TODAY.getFullYear();
const iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const fmtDate=s=>s?new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'long',year:'numeric'}).format(new Date(s+'T12:00')):'';
const rtf=new Intl.RelativeTimeFormat('es',{numeric:'auto'});
function ago(t){const ts=typeof t==='string'?Date.parse(t):t,s=(ts-Date.now())/1000,a=Math.abs(s);
  if(a<60)return 'ahora';if(a<3600)return rtf.format(Math.round(s/60),'minute');
  if(a<86400)return rtf.format(Math.round(s/3600),'hour');if(a<604800)return rtf.format(Math.round(s/86400),'day');
  return new Intl.DateTimeFormat('es-ES',{day:'numeric',month:'short'}).format(ts)}
const hash=t=>{let h=0;for(const c of String(t))h=(h*31+c.charCodeAt(0))>>>0;return h};
const newId=()=>'b'+Math.random().toString(36).slice(2,10);
function mk(title,author,pages,status,extra={}){return {id:newId(),title,author,pages:pages||0,status,page:0,rating:0,dateRead:'',cover:'',t:Date.now(),...extra}}
/* ---------- Un libro, un registro ----------
   El mismo libro puede llegar por varios caminos (Goodreads, Google Play Libros, Kindle, búsqueda, escáner, un amigo)
   y en ediciones distintas (papel y Kindle tienen ISBN/ASIN diferentes). Todos los caminos usan estas funciones
   para no duplicarlo: si ya está, se junta con el que hay (se completa lo que falta y se queda el estado más avanzado).
   Mismo libro = algún identificador en común (ISBN-10/13 convertidos entre sí, ASIN, id de Google Books u Open Library)
   o, si no, el mismo título comparable (sin tildes, mayúsculas, subtítulo, serie ni «(Spanish Edition)») y algún
   apellido del autor en común (da igual «Rothfuss, Patrick» o «Patrick Rothfuss»; si un lado no trae autor, basta el título).
   LIBROS-INICIO (este bloque no usa la página: lo prueba pruebas/kindle.html) */
const LIBROS=(()=>{
  const plain=s=>String(s??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
  // ISBN-10 → ISBN-13 (978…), para que las dos formas del mismo ISBN coincidan
  function isbn13(v){
    const s=String(v??'').toUpperCase().replace(/[^0-9X]/g,'');
    if(/^97[89]\d{10}$/.test(s))return s;
    if(!/^\d{9}[\dX]$/.test(s))return '';
    const b='978'+s.slice(0,9);let sum=0;for(let i=0;i<12;i++)sum+=(+b[i])*(i%2?3:1);
    return b+((10-sum%10)%10);
  }
  // Título comparable: sin subtítulo, sin lo que va entre paréntesis o corchetes (serie, edición), sin artículo inicial
  // (Solo se corta en «:»; un guion puede separar dos libros distintos: «La máscara - El retorno» / «La máscara - El origen»)
  const noExt=s=>plain(s).replace(/\.(pdf|epub|mobi|azw3?|kfx|txt|docx?)\s*$/,'');
  function tkey(t){
    let s=noExt(t).replace(/\[[^\]]*\]|\([^)]*\)/g,' ').split(':')[0];
    s=s.replace(/\b(edicion kindle|kindle edition|ebook kindle|e-?book|spanish edition|edicion espanola|edicion en espanol)\b/g,' ')
      .replace(/#\s*\d+/g,' ').replace(/[^a-z0-9ñ]+/g,' ').trim();
    const w=s.split(' ');if(w.length>1&&/^(el|la|los|las|lo|un|una|the|a|an|le|les|il|l)$/.test(w[0]))w.shift();
    return w.join(' ');
  }
  // Número de parte, tomo o entrega: «(2 de 4)», «Tomo 3», «Vol. 2», «#1», «(Saga Tal 1)». Si los dos lo tienen y no coincide,
  // son libros distintos aunque el título base sea el mismo. Si solo lo tiene uno («El nombre del viento» y
  // «El nombre del viento (Crónica… 1)»), no se tiene en cuenta.
  function part(t){
    const s=noExt(t),m=s.match(/\b(\d{1,3})\s*(?:de|of|\/)\s*\d{1,3}\b/)||s.match(/(?:\b(?:tomo|vol|volumen|volume|parte|part|libro|book|entrega|n[ºo°])\.?|#)\s*(\d{1,3})\b/)
      ||s.match(/\([^)]*?\b(\d{1,3})\)\s*$/)||s.match(/\b([ivx]{1,4})\s*$/);
    if(!m)return '';const v=m[1];
    return /^[ivx]+$/.test(v)?String({i:1,ii:2,iii:3,iv:4,v:5,vi:6,vii:7,viii:8,ix:9,x:10}[v]||v):String(+v);
  }
  const NOT_NAME=new Set(['autor','autora','autores','desconocido','unknown','author','authors','varios','vvaa','del','las','los','von','van','der','den','and','con','por','the','editor','editora','translator','traductor','traductora','illustrator','ilustrador','ilustradora','edition','edicion']);
  const atoks=a=>new Set(plain(a).split(/[^a-z]+/).filter(w=>w.length>2&&!NOT_NAME.has(w)));
  function ids(b){
    const out=[],i=isbn13(b.isbn||((String(b.cover||'').match(/\/isbn\/([0-9X]+)-/i)||[])[1]));if(i)out.push('i:'+i);
    const asin=String(b.asin||'').toUpperCase();if(asin){out.push('a:'+asin);const ai=isbn13(asin);if(ai)out.push('i:'+ai)}
    if(b.gbid)out.push('g:'+b.gbid);if(b.olid)out.push('o:'+b.olid);
    return out;
  }
  const cache=new WeakMap();
  const keys=b=>{let k=cache.get(b);if(!k||k.src!==b.title+'|'+b.author+'|'+b.isbn+'|'+b.asin){
    k={src:b.title+'|'+b.author+'|'+b.isbn+'|'+b.asin,t:tkey(b.title),p:part(b.title),a:atoks(b.author),ids:ids(b)};cache.set(b,k)}return k};
  const authorsOk=(x,y)=>!x.size||!y.size||[...x].some(w=>y.has(w));
  const titleOk=(x,y)=>!!x.t&&x.t===y.t&&(!x.p||!y.p||x.p===y.p)&&authorsOk(x.a,y.a);
  function same(a,b){
    if(a===b)return true;const x=keys(a),y=keys(b);
    if(x.ids.some(k=>y.ids.includes(k)))return true;
    return titleOk(x,y);
  }
  // Índice para buscar rápido en bibliotecas grandes
  function index(list){
    const byId=new Map(),byT=new Map();
    const add=b=>{const k=keys(b);k.ids.forEach(i=>byId.has(i)||byId.set(i,b));if(k.t){const l=byT.get(k.t)||[];l.push(b);byT.set(k.t,l)}};
    const find=b=>{const k=keys(b);for(const i of k.ids)if(byId.has(i))return byId.get(i);
      return (byT.get(k.t)||[]).find(o=>o!==b&&titleOk(keys(o),k))||null};
    list.forEach(add);return {add,find};
  }
  const find=(b,list)=>list.find(o=>same(o,b))||null;
  const RANK={want:0,reading:1,dnf:2,read:3};
  const fmt=(a,b)=>!a?b||'':!b||a===b?a:'both';
  // Junta «inc» dentro de «o» (que se modifica): se completa lo que falta y se queda el estado más avanzado
  function merge(o,inc){
    const fill=k=>{if(!o[k]&&inc[k])o[k]=inc[k]};
    if((!o.author||o.author==='Autor desconocido')&&inc.author&&inc.author!=='Autor desconocido')o.author=inc.author;
    ['pages','isbn','asin','gbid','olid','review','reviewDate','rating'].forEach(fill);
    if(!o.cover&&inc.cover)o.cover=inc.cover;
    o.format=fmt(o.format,inc.format);
    if((RANK[inc.status]??0)>(RANK[o.status]??0)){o.status=inc.status;if(inc.status!=='dnf')o.dateDnf='';if(inc.dateDnf)o.dateDnf=inc.dateDnf}
    if(o.status==='read'&&!o.dateRead&&inc.dateRead)o.dateRead=inc.dateRead;
    o.page=Math.max(+o.page||0,+inc.page||0,o.status==='read'?+o.pages||0:0);
    o.t=Date.now();return o;
  }
  // Añade «incoming» a «old» sin duplicar (ni contra la biblioteca ni dentro de lo que llega). No toca «old»:
  // trabaja sobre copias, así se puede enseñar antes de guardar. «joined» = [libro resultante, libro que llegaba]
  function mergeAll(old,incoming){
    const books=old.map(b=>({...b})),idx=index(books),joined=[];let added=0;
    for(const inc of incoming){
      const m=idx.find(inc);
      if(m){const wasNew=!old.some(b=>b.id===m.id);merge(m,inc);if(!wasNew)joined.push([m,inc]);idx.add(m)}
      else{const b={...inc};books.push(b);idx.add(b);added++}
    }
    return {books,added,joined};
  }
  // Grupos de libros repetidos que ya hay en una biblioteca (para juntarlos a mano, revisándolo antes)
  function dupGroups(list){
    const groups=[],where=new Map(),idx=index([]);
    for(const b of list){const m=idx.find(b);
      if(m){let g=where.get(m);if(!g){g=[m];groups.push(g);where.set(m,g)}g.push(b);where.set(b,g)}
      idx.add(b)}
    return groups;
  }
  // Cuál se queda de un grupo: el que tiene archivo subido; si no, el más avanzado; si empatan, el que tiene opinión o nota
  function keeper(g){return [...g].sort((x,y)=>(!!y.file-!!x.file)||((RANK[y.status]??0)-(RANK[x.status]??0))||(!!y.review-!!x.review)||((y.rating||0)-(x.rating||0)))[0]}
  return {isbn13,tkey,same,find,merge,mergeAll,dupGroups,keeper,index};
})();
/* LIBROS-FIN */

function seed(){
  const books=[];
  [["El infinito en un junco","Irene Vallejo",452,212],["Proyecto Hail Mary","Andy Weir",496,88],["Los pilares de la Tierra","Ken Follett",1040,640]]
    .forEach(([t,a,p,pg])=>books.push(mk(t,a,p,'reading',{page:pg})));
  [["Circe","Madeline Miller",432],["Fortuna","Hernán Díaz",416],["El problema de los tres cuerpos","Liu Cixin",416],["Klara y el Sol","Kazuo Ishiguro",352]]
    .forEach(([t,a,p])=>books.push(mk(t,a,p,'want')));
  const read=[["Pedro Páramo","Juan Rulfo",128,5],["Cien años de soledad","Gabriel García Márquez",471,5],["1984","George Orwell",352,4],
    ["La sombra del viento","Carlos Ruiz Zafón",576,4],["Hábitos atómicos","James Clear",336,3],["El hobbit","J. R. R. Tolkien",320,5],
    ["Patria","Fernando Aramburu",648,4],["Sapiens","Yuval Noah Harari",496,4],["Rayuela","Julio Cortázar",736,3],["Dune","Frank Herbert",704,5],
    ["El nombre del viento","Patrick Rothfuss",880,4],["La chica del tren","Paula Hawkins",496,3],["Nada","Carmen Laforet",288,5],["Fahrenheit 451","Ray Bradbury",192,4]];
  const months=TODAY.getMonth()+1;
  read.forEach(([t,a,p,r],k)=>{
    const m=Math.floor(k*months/read.length),last=m===TODAY.getMonth()?TODAY.getDate():28;
    books.push(mk(t,a,p,'read',{page:p,rating:r,dateRead:iso(new Date(YEAR,m,Math.max(1,Math.min(last,3+(k*7)%24))))}));
  });
  const log=[];for(let i=1;i<=6;i++)log.push(iso(new Date(YEAR,TODAY.getMonth(),TODAY.getDate()-i)));
  return {books,goal:24,log,sample:true};
}
const emptyLib=()=>({books:[],goal:24,log:[],sample:false});

/* ---------- Estado ---------- */
// mode: 'loading' | 'auth' (pantalla de acceso) | 'cloud' (con cuenta) | 'local' (sin cuenta)
let mode='loading',me=null,libReady=false,channel=null;
let S=null,libs={},names={},nicks={},avatars={},feed=[],friendships=[],myEvents=[];
let view='leyendo',shelf='read',fmtFilter='all',rateFilter=false,openId=null,armed=null,openCmt=null,toastT,authMode='in';
let seenFeed=0;try{seenFeed=+localStorage.getItem(STORE+'.seen')||0}catch(e){}

/* ---------- Piezas de interfaz ---------- */
function cover(b){const [bg,fg]=COVERS[hash(b.title)%COVERS.length];
  return `<div class="cover" style="--cv:${bg};--cf:${fg}" aria-hidden="true"><span class="cv-t" lang="es">${esc(b.title)}</span><span class="cv-a">${esc(b.author)}</span>${b.cover?`<img src="${esc(b.cover)}" alt="" loading="lazy" onerror="this.remove()">`:''}</div>`}
const stars=n=>n?`<span class="stars-s" aria-label="${n} de 5">${'★'.repeat(n)}${'☆'.repeat(5-n)}</span>`:'';
/* Avance de lectura: cada libro se apunta por página, por porcentaje o por capítulo (progMode).
   El porcentaje sale de lo que haya apuntado el lector en ese modo. */
const clampPct=n=>Math.max(0,Math.min(100,Math.round(n)));
function pct(b){
  if(b.progMode==='pct'&&b.pctManual!=null)return clampPct(b.pctManual);
  if(b.progMode==='chapter'&&b.chapters)return clampPct((b.chapter||0)/b.chapters*100);
  return b.pages?clampPct(b.page/b.pages*100):0;
}
function progText(b){
  if(b.progMode==='pct')return `${pct(b)} % leído`;
  if(b.progMode==='chapter')return b.chapters?`Capítulo ${b.chapter||0} de ${b.chapters} · ${pct(b)} %`:`Capítulo ${b.chapter||0}`;
  return b.pages?`Página ${b.page} de ${b.pages} · ${pct(b)} %`:`Página ${b.page}`;
}
const PROG={page:'Página',pct:'Porcentaje',chapter:'Capítulo'};
const quickStep=b=>b.progMode==='pct'?['+5 %',5]:b.progMode==='chapter'?['+1 capítulo',1]:['+10 páginas',10];
const readIn=(bs,y=YEAR)=>(bs||[]).filter(b=>b.status==='read'&&String(b.dateRead).startsWith(String(y)));
// ¿Ya está en la biblioteca? Acepta un libro ({title, author, isbn…}) o solo un título. Devuelve el libro o null.
const ownBook=x=>S?LIBROS.find(typeof x==='string'?{title:x}:x,S.books):null;
const haveBook=x=>!!ownBook(x);
const nameOf=id=>me&&id===me.id?'Tú':(names[id]||'Alguien');
function avatar(id,cls='av'){const n=(names[id]||'?').trim(),c=AVATAR_COLORS[hash(id)%AVATAR_COLORS.length];
  if(avatars[id])return `<img class="${cls}" src="${esc(avatars[id])}" alt="" loading="lazy" style="--avc:${c}">`;
  return `<span class="${cls}" style="--avc:${c}" aria-hidden="true">${esc(n.charAt(0).toUpperCase()||'?')}</span>`}
function streak(){const set=new Set(S.log);let d=new Date(TODAY);if(!set.has(iso(d)))d.setDate(d.getDate()-1);let n=0;while(set.has(iso(d))){n++;d.setDate(d.getDate()-1)}return n}
function toast(msg){const t=$('#toast');t.textContent=msg;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,Math.max(3000,msg.length*60))}

/* ---------- Guardado ----------
   La biblioteca puede estar abierta en varios dispositivos a la vez. Cada libro lleva la hora de su
   último cambio (t) y los borrados se apuntan en «removed»; al guardar o al recibir la versión del
   servidor se mezclan libro a libro y gana el cambio más reciente, en vez de pisarse la biblioteca entera. */
const touch=b=>{b.t=Date.now()};
function mergeInto(L,R){
  if(!R||!Array.isArray(R.books))return;
  const rem={...(L.removed||{})};
  for(const [k,v] of Object.entries(R.removed||{}))rem[k]=Math.max(rem[k]||0,v);
  const gone=b=>rem[b.id]&&rem[b.id]>=(b.t||0);
  const rmap=new Map(R.books.map(b=>[b.id,b])),seen=new Set(),out=[];
  for(const b of L.books){
    seen.add(b.id);const r=rmap.get(b.id);let pick=b;
    if(r&&(r.t||0)>(b.t||0))pick=r;
    const other=pick===b?r:b; // la portada encontrada en cualquiera de los dos se conserva
    if(other&&needsCover(pick)&&!needsCover(other)){const c={cover:other.cover,cv:other.cv,cvAt:other.cvAt,coverManual:other.coverManual};pick=pick===b?Object.assign(b,c):{...r,...c}}
    if(!gone(pick))out.push(pick);
  }
  for(const r of R.books)if(!seen.has(r.id)&&!gone(r))out.push(r);
  L.books=out;L.removed=rem;
  if((R.goalT||0)>(L.goalT||0)){L.goal=R.goal;L.goalT=R.goalT}
  L.log=[...new Set([...(L.log||[]),...(R.log||[])])];
}
const libSig=L=>L.books.map(b=>`${b.id}:${b.t||0}:${b.cv||0}`).sort().join('|')+`#${L.goal}#${(L.log||[]).length}#${Object.keys(L.removed||{}).length}`;
let saving=false,dirty=false,saveT;
function save(){
  if(!S)return;S.updatedAt=Date.now();
  if(mode!=='cloud'){try{localStorage.setItem(STORE,JSON.stringify(S))}catch(e){}return}
  dirty=true;clearTimeout(saveT);saveT=setTimeout(flush,600);
}
/* La biblioteca se guarda en dos partes: la visible (tabla «libraries», la ven tus amigos)
   y los libros ocultos (tabla «private_books», solo la puede leer su dueño). Aquí se juntan y se separan. */
const pubPart=L=>({...L,books:L.books.filter(b=>!b.hidden)});
const privPart=L=>({books:L.books.filter(b=>b.hidden)});
function joinParts(pub,priv){
  if(!pub&&!priv)return null;
  const out=clone(pub||{books:[],goal:24,log:[]}),at=new Map(out.books.map((b,i)=>[b.id,i]));
  for(const b of (priv&&priv.books)||[]){const i=at.get(b.id);
    if(i==null)out.books.push(clone(b));else if((b.t||0)>=(out.books[i].t||0))out.books[i]=clone(b)}
  return out;
}
async function flush(){
  if(saving||!dirty||!S||mode!=='cloud')return;saving=true;dirty=false;
  const [cur,cp]=await Promise.all([sb.from('libraries').select('data').eq('user_id',me.id).maybeSingle(),
    sb.from('private_books').select('data').eq('user_id',me.id).maybeSingle()]);
  const remote=!cur.error&&!cp.error?joinParts(cur.data&&cur.data.data,cp.data&&cp.data.data):null;
  if(remote){mergeInto(S,remote);renderCoversSoon()}
  S.updatedAt=Date.now();const now=new Date().toISOString();
  const [a,b]=await Promise.all([sb.from('libraries').upsert({user_id:me.id,data:pubPart(S),updated_at:now}),
    sb.from('private_books').upsert({user_id:me.id,data:privPart(S),updated_at:now})]);
  const error=a.error||b.error;
  saving=false;
  if(error){dirty=true;toast('No se ha podido guardar. Lo reintento en unos segundos.');setTimeout(flush,4000);return}
  if(dirty)flush();
}
async function post(ev){
  if(mode!=='cloud')return;
  const {error}=await sb.from('feed').insert(ev);
  if(!error)scheduleReload();
}
// Los libros ocultos no generan actividad en el muro de tus amigos
const bookEv=(type,b)=>b.hidden?null:post({type,book_id:b.id,title:b.title,author:b.author,cover:b.cover||null,rating:b.rating||0});
function commit(){save();renderAll()}

/* ---------- Pintado ---------- */
/* Tu biblioteca de un vistazo: quesito con el reparto por listas. Al tocar una porción se abre esa lista. */
const DASH=[['read','Leídos','--c-read'],['reading','Leyendo','--c-reading'],['want','Quiero leer','--c-want'],['dnf','No terminados','--c-dnf']];
let dashOn=null;
function renderDash(){
  const total=S.books.length,C=2*Math.PI*48,gap=total>1?2.5:0;
  const parts=DASH.map(([k,l,c])=>({k,l,c,n:S.books.filter(b=>b.status===k).length})).filter(p=>p.n);
  const pctOf=n=>total?Math.round(n/total*100):0;
  let off=0;
  const segs=parts.map(p=>{const len=Math.max(0,p.n/total*C-gap);
    const s=`<circle class="seg${dashOn===p.k?' on':''}" data-shelfgo="${p.k}" cx="60" cy="60" r="48" stroke="var(${p.c})" stroke-dasharray="${len} ${C-len}" stroke-dashoffset="${-off}"><title>${p.l}: ${p.n} libros (${pctOf(p.n)} %)</title></circle>`;
    off+=p.n/total*C;return s}).join('');
  const sel=parts.find(p=>p.k===dashOn);
  const name=mode==='cloud'&&me?(names[me.id]||'').split(' ')[0]:'';
  $('#h-leyendo').textContent=name?`Hola, ${name}`:'Hola';
  $('#dash').innerHTML=`<h2 id="h-dash">Tu biblioteca de un vistazo</h2>
    <div class="donut">${total?`<svg viewBox="0 0 120 120" role="img" aria-label="Reparto de tus ${total} libros por listas">${segs}</svg>`
      :`<svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="48" stroke="var(--surface-2)"/></svg>`}
      <div class="mid">${sel?`<b>${pctOf(sel.n)} %</b><span>${esc(sel.l.toLowerCase())}</span>`:`<b>${total}</b><span>${total===1?'libro':'libros'}</span>`}</div></div>
    <ul class="legend">${DASH.map(([k,l,c])=>{const n=S.books.filter(b=>b.status===k).length;
      return `<li><button data-shelfgo="${k}" class="${dashOn===k?'on':''}" data-dashhover="${k}"><i style="background:var(${c})"></i><span>${l}</span><span class="n">${n}</span><span class="p">${pctOf(n)} %</span></button></li>`}).join('')}</ul>`;
}
function renderReading(){
  $('#today').textContent=new Intl.DateTimeFormat('es-ES',{weekday:'long',day:'numeric',month:'long'}).format(TODAY);
  renderDash();
  const r=S.books.filter(b=>b.status==='reading');
  $('#reading').innerHTML=r.length?r.map(b=>`<article class="rcard">
    <button class="rcard-cover" data-open="${b.id}" aria-label="Abrir ${esc(b.title)}">${cover(b)}</button>
    <div class="rcard-body"><h3>${esc(b.title)}</h3><p class="muted small">${esc(b.author)}</p>
      <div class="bar"><span style="width:${pct(b)}%"></span></div>
      <p class="small num">${progText(b)}</p>
      <div class="row"><button class="btn ghost" data-plus="${b.id}">${quickStep(b)[0]}</button><button class="btn" data-open="${b.id}" data-focuspage>Apuntar avance</button></div>
    </div></article>`).join('')
    :`<div class="empty">Ahora mismo no estás leyendo nada. Elige un libro de tu lista o búscalo y pulsa «Leyendo».</div>`;
  const n=readIn(S.books).length,g=S.goal,C=263.9;
  const start=new Date(YEAR,0,1),days=(new Date(YEAR+1,0,1)-start)/864e5,doy=(TODAY-start)/864e5;
  const diff=n-Math.round(g*doy/days);
  const pace=diff>0?`Vas ${diff} por delante del ritmo`:diff===0?'Vas justo al ritmo':`Te ${-diff===1?'falta 1':'faltan '+(-diff)} para ir al ritmo`;
  const st=streak();
  $('#goal').innerHTML=`<div class="ring"><svg viewBox="0 0 100 100"><circle class="trk" cx="50" cy="50" r="42" fill="none" stroke-width="10"/><circle class="val" cx="50" cy="50" r="42" fill="none" stroke-width="10" stroke-linecap="round" stroke-dasharray="${C}" stroke-dashoffset="${C*(1-Math.min(1,n/g))}"/></svg><b class="num">${n}</b></div>
    <div class="goal-txt"><h3>${n} de ${g} libros en ${YEAR}</h3><p class="muted small">${pace}</p>${st?`<span class="streak"><mark class="num">${st}</mark> ${st===1?'día':'días'} seguidos leyendo</span>`:''}</div>`;
  const w=S.books.filter(b=>b.status==='want');
  $('#next').innerHTML=w.length?w.map(b=>`<button data-open="${b.id}">${cover(b)}<small>${esc(b.title)}</small></button>`).join('')
    :`<p class="muted">Tu lista está vacía. Busca un libro o cotillea la de tus amigos.</p>`;
}

function renderLibrary(){
  $('#shelves').innerHTML=Object.keys(SHELVES).map(s=>`<button data-shelf="${s}" aria-pressed="${s===shelf}">${SHELVES[s]}<span class="n">${S.books.filter(b=>b.status===s).length}</span></button>`).join('');
  const onShelf=S.books.filter(b=>b.status===shelf);
  // «Sin valorar»: le faltan las estrellas (la opinión es opcional; los de «Quiero leer» no se valoran)
  const canRate=shelf!=='want',unrated=b=>!b.rating;
  if(!canRate)rateFilter=false;
  const base=onShelf.filter(b=>!rateFilter||unrated(b));
  const fcount=f=>base.filter(b=>hasFormat(b,f)).length;
  const opts=[['all','Todos'],['paper','Papel'],['ebook','Electrónico'],['both','Ambos'],['none','Sin formato']].filter(([f])=>f==='all'||fcount(f)||f===fmtFilter);
  if(!opts.some(([f])=>f===fmtFilter))fmtFilter='all';
  const nUnrated=onShelf.filter(unrated).length;
  $('#formats').innerHTML=(opts.length>2?opts.map(([f,l])=>`<button data-fmt="${f}" aria-pressed="${f===fmtFilter}">${l} <span class="num">${fcount(f)}</span></button>`).join(''):'')
    +(canRate&&(nUnrated||rateFilter)?`<button class="toggle" data-unrated aria-pressed="${rateFilter}">Sin valorar <span class="num">${nUnrated}</span></button>`:'');
  const list=base.filter(b=>hasFormat(b,fmtFilter));
  if(shelf==='read')list.sort((a,b)=>String(b.dateRead).localeCompare(String(a.dateRead)));
  if(shelf==='dnf')list.sort((a,b)=>String(b.dateDnf||'').localeCompare(String(a.dateDnf||'')));
  const info=b=>shelf==='read'?stars(b.rating)||'Sin nota':shelf==='reading'||shelf==='dnf'?pct(b)+' %':b.pages?b.pages+' pág.':'';
  $('#grid').innerHTML=list.length?list.map(b=>`<button class="tile" data-open="${b.id}">${cover(b)}<span class="tile-t">${esc(b.title)}</span>
    <span class="tile-s num">${b.hidden?'<span title="Oculto a tus amigos" aria-label="Oculto">🔒</span> ':''}${info(b)}${b.format?`<span class="fmt">${FORMAT[b.format]}</span>`:''}</span></button>`).join('')
    :`<div class="empty" style="grid-column:1/-1">${shelf==='dnf'?'Aquí irán los libros que dejes a medias sin intención de retomarlos.':'Aquí aún no hay libros.'}</div>`;
}

/* Búsqueda: tu biblioteca + la de tus amigos + Open Library */
let olResults=[],olState='idle',olSeq=0,olT;
function searchOpenLibrary(){
  clearTimeout(olT);const raw=$('#q').value.trim();
  if(raw.length<3){olResults=[];olState='idle';return}
  olState='loading';
  olT=setTimeout(async()=>{
    const seq=++olSeq;
    // Google Books (mejor en español) y Open Library a la vez; se quitan los repetidos
    const isbn=isbnFrom(raw);
    const [g,o]=await Promise.all([googleBooks(isbn?`isbn:${isbn}`:raw,12).catch(()=>null),
      openLibraryBooks(isbn?`isbn=${isbn}`:`q=${encodeURIComponent(raw)}`,12)]);
    if(seq!==olSeq)return;
    const seen=new Set();
    olResults=[...(g||[]),...o].map(h=>({...h,author:String(h.author).split(', ')[0]}))
      .filter(h=>{const k=words(h.title)+'|'+norm(h.author).split(' ').pop();return h.title&&!seen.has(k)&&seen.add(k)});
    olState=g===null&&!o.length?'error':'done';
    if(S)renderSearch();
  },400);
}
function renderSearch(){
  const raw=$('#q').value.trim(),q=norm(raw);
  const match=b=>norm(b.title).includes(q)||norm(b.author).includes(q);
  const row=(b,action,extra)=>`<li class="res"><div>${cover(b)}</div><div class="res-body"><b>${esc(b.title)}</b><span>${esc([b.author,b.pages?b.pages+' pág.':'',extra].filter(Boolean).join(' · '))}</span></div>${action}</li>`;
  const sec=(t,items)=>`<section><h2>${t}</h2><ul class="res-list">${items}</ul></section>`;
  const out=[];
  if(q){const mine=S.books.filter(match);if(mine.length)out.push(sec('En tu biblioteca',mine.map(b=>row(b,`<button class="status-chip" data-open="${b.id}">${LABEL[b.status]}</button>`)).join('')))}
  const fr=[];
  Object.entries(libs).forEach(([id,L])=>{if(me&&id===me.id)return;(L.books||[]).forEach(b=>{
    if(!haveBook(b)&&(!q||match(b))&&!fr.some(x=>LIBROS.same(x,b)))fr.push({...b,from:id})})});
  if(fr.length)out.push(sec(q?'En las bibliotecas de tus amigos':'Ideas de tus amigos',fr.slice(0,q?20:6).map(b=>row(b,`<button class="btn" data-copy="${esc(b.from)}|${esc(b.id)}">Añadir</button>`,'lo tiene '+nameOf(b.from))).join('')));
  if(!q){
    const cat=CATALOG.map(([t,a,p],i)=>({ci:i,title:t,author:a,pages:p})).filter(c=>!haveBook(c)).slice(0,6);
    if(cat.length)out.push(sec('Para tu próxima lectura',cat.map(b=>row(b,`<button class="btn" data-add="${b.ci}">Añadir</button>`)).join('')));
  }else if(raw.length<3){out.push(sec('En internet','<li class="empty">Escribe al menos 3 letras para buscar.</li>'))}
  else if(olState==='loading'||olState==='idle'){out.push(sec('En internet','<li class="empty">Buscando…</li>'))}
  else if(olState==='error'){out.push(sec('En internet','<li class="empty">No he podido buscar. Comprueba tu conexión y vuelve a intentarlo.</li>'))}
  else{const ol=olResults.map((b,i)=>({...b,i})).filter(b=>!haveBook(b));
    out.push(sec('En internet',ol.length?ol.map(b=>row(b,`<button class="btn" data-ol="${b.i}">Añadir</button>`,b.year?String(b.year):'')).join(''):`<li class="empty">No hay resultados para «${esc(raw)}». Prueba con el autor o el ISBN.</li>`))}
  $('#results').innerHTML=out.join('');
}

function renderStats(){
  const r=readIn(S.books);
  $('#year-l').textContent=String(YEAR);
  // En diciembre y enero, aviso en «Leyendo» de que ya está el resumen del año
  const sy=storyYear(),ban=$('#year-banner');
  ban.hidden=!((TODAY.getMonth()===11||TODAY.getMonth()===0)&&readIn(S.books,sy).length&&!S.sample);
  $('#year-banner-y').textContent=String(sy);
  const pages=r.reduce((s,b)=>s+(+b.pages||0),0),rated=r.filter(b=>b.rating);
  const avg=rated.length?(rated.reduce((s,b)=>s+b.rating,0)/rated.length).toLocaleString('es-ES',{maximumFractionDigits:1}):'–';
  $('#stats').innerHTML=`<div class="stat"><b>${r.length}</b><span>libros</span></div><div class="stat"><b>${pages.toLocaleString('es-ES')}</b><span>páginas</span></div><div class="stat"><b>${avg}</b><span>nota media</span></div>`;
  const counts=Array(12).fill(0);r.forEach(b=>counts[+b.dateRead.slice(5,7)-1]++);
  const max=Math.max(1,...counts),now=TODAY.getMonth();
  $('#chart').innerHTML=counts.map((c,i)=>{const fut=i>now;return `<div class="col${fut?' future':''}${i===now?' now':''}"><span class="v">${fut?'':c}</span>
    <div class="b${!c&&!fut?' zero':''}" style="height:${fut?10:c?Math.round(c/max*110):4}px"></div><span class="m">${MONTHS[i]}</span></div>`}).join('');
  $('#goal-n').textContent=S.goal;
  const longest=[...r].sort((a,b)=>b.pages-a.pages)[0],last=[...r].sort((a,b)=>b.dateRead.localeCompare(a.dateRead))[0];
  const left=Math.max(0,S.goal-r.length);
  const dnf=S.books.filter(b=>b.status==='dnf'&&String(b.dateDnf||'').startsWith(String(YEAR))).length;
  const nf=f=>r.filter(b=>b.format===f).length,paper=nf('paper'),ebooks=nf('ebook'),both=nf('both');
  $('#facts').innerHTML=[
    ebooks||paper||both?`<p class="muted small">En papel: <b style="color:var(--fg)">${paper}</b> · En electrónico: <b style="color:var(--fg)">${ebooks}</b>${both?` · En ambos: <b style="color:var(--fg)">${both}</b>`:''}</p>`:'',
    dnf?`<p class="muted small">Dejados sin terminar este año: <b style="color:var(--fg)">${dnf}</b></p>`:'',
    left?`<p>Te quedan <b>${left}</b> libros: unos <b>${Math.ceil(left/(12-now))}</b> al mes hasta diciembre.</p>`:`<p><b>¡Reto cumplido!</b> Todo lo que leas ahora es extra.</p>`,
    longest?`<p class="muted small">El más largo: <b style="color:var(--fg)">${esc(longest.title)}</b> (${longest.pages} pág.)</p>`:'',
    last?`<p class="muted small">El último: <b style="color:var(--fg)">${esc(last.title)}</b>, ${fmtDate(last.dateRead)}</p>`:''].join('');
}

const VERB={want:'quiere leer',start:'ha empezado',finish:'ha terminado',dnf:'ha dejado sin terminar',review:'ha opinado sobre',join:'se ha unido a Marcapaginapp',import:'ha traído su biblioteca'};
function feedCard(ev){
  const liked=me&&ev.likes.includes(me.id),cs=ev.comments;
  const book=ev.title?{title:ev.title,author:ev.author,cover:ev.cover}:null;
  return `<article class="fcard"><button class="avatar-btn" data-person="${esc(ev.user_id)}" aria-label="Ver a ${esc(nameOf(ev.user_id))}">${avatar(ev.user_id)}</button>
    <div class="f-main">
      <p><b>${esc(nameOf(ev.user_id))}</b> ${VERB[ev.type]||''}${book?` <i>${esc(ev.title)}</i>`:''}${ev.type==='import'&&ev.count?` (${ev.count} libros)`:''}</p>
      ${(ev.type==='finish'||ev.type==='review')&&ev.rating?stars(ev.rating):''}
      ${ev.type==='review'&&ev.review?`<p class="rv-text">${esc(ev.review)}</p>`:''}
      <p class="muted small">${ago(ev.created_at)}${book?' · '+esc(ev.author):''}</p>
      <div class="f-act"><button class="like${liked?' on':''}" data-like="${ev.id}" aria-pressed="${!!liked}" aria-label="Me gusta">♥ <span class="num">${ev.likes.length||''}</span></button>
        <button data-cmt="${ev.id}">Comentar${cs.length?` · ${cs.length}`:''}</button>
        ${book&&me&&ev.user_id!==me.id&&!haveBook({title:ev.title,author:ev.author})?`<button data-want-ev="${ev.id}">+ Quiero leerlo</button>`:''}</div>
      ${cs.length?`<ul class="cmts">${cs.map(c=>`<li><b>${esc(nameOf(c.user_id))}</b> ${esc(c.text)}</li>`).join('')}</ul>`:''}
      ${openCmt===ev.id?`<form class="cform" data-cform="${ev.id}"><label for="cmt-${ev.id}" class="sr">Comentario</label><input id="cmt-${ev.id}" maxlength="280" placeholder="Escribe un comentario" autocomplete="off" enterkeyhint="send"><button class="btn">Enviar</button></form>`:''}
    </div>${book?`<div>${cover(book)}</div>`:'<div></div>'}</article>`;
}
/* ---------- Amistades: buscar, pedir, aceptar (como Instagram) ---------- */
const other=f=>f.requester===me.id?f.addressee:f.requester;
const friendIds=()=>friendships.filter(f=>f.status==='accepted').map(other);
const relation=id=>friendships.find(f=>other(f)===id);
const incoming=()=>friendships.filter(f=>f.status==='pending'&&f.addressee===me.id);
const outgoing=()=>friendships.filter(f=>f.status==='pending'&&f.requester===me.id);
const nickLine=id=>nicks[id]?`<span class="muted small">@${esc(nicks[id])}</span>`:'';
function relationButton(id){
  const f=relation(id);
  if(!f)return `<button class="btn" data-freq="${esc(id)}">Enviar solicitud</button>`;
  if(f.status==='accepted')return '<span class="status-chip">Amigos</span>';
  if(f.requester===me.id)return `<button class="btn ghost" data-fdel="${f.id}">Cancelar solicitud</button>`;
  return `<button class="btn" data-facc="${f.id}">Aceptar</button>`;
}
let fSearch=[],fSearchState='idle',fSeq=0,fT;
function searchFriends(){
  clearTimeout(fT);const q=$('#fq').value.trim();
  if(q.replace(/^@/,'').length<2){fSearch=[];fSearchState='idle';return renderFriendSearch()}
  fSearchState='loading';renderFriendSearch();
  fT=setTimeout(async()=>{const seq=++fSeq;const {data,error}=await sb.rpc('find_users',{q});if(seq!==fSeq)return;
    fSearch=error?[]:data;fSearchState=error?'error':'done';
    fSearch.forEach(u=>{names[u.id]=names[u.id]||u.name;if(u.nick)nicks[u.id]=u.nick;if(u.avatar_url)avatars[u.id]=u.avatar_url});renderFriendSearch()},350);
}
function renderFriendSearch(){
  const box=$('#fresults');if(!box)return;const q=$('#fq').value.trim();
  if(fSearchState==='idle'){box.innerHTML=q?'<li class="muted small">Escribe al menos 2 letras del usuario, o el correo completo.</li>':'';return}
  if(fSearchState==='loading'){box.innerHTML='<li class="muted small">Buscando…</li>';return}
  if(fSearchState==='error'){box.innerHTML='<li class="muted small">No se ha podido buscar. Revisa tu conexión.</li>';return}
  box.innerHTML=fSearch.length?fSearch.map(u=>`<li class="res person">${avatar(u.id)}<div class="res-body"><b>${esc(u.name)}</b>${nickLine(u.id)}</div>${relationButton(u.id)}</li>`).join('')
    :`<li class="muted small">No encuentro a nadie con «${esc(q)}».${q.includes('@')&&!/^@/.test(q)?' Con el correo hay que escribirlo completo.':''}</li>`;
}
function renderRequests(){
  const inc=incoming(),out=outgoing(),sec=$('#requests-sec');
  sec.hidden=!inc.length&&!out.length;
  $('#requests').innerHTML=inc.map(f=>{const id=other(f);return `<li class="res person">${avatar(id)}<div class="res-body"><b>${esc(nameOf(id))}</b>${nickLine(id)}<span class="muted small">quiere ser tu amigo</span></div>
    <div class="row"><button class="btn" data-facc="${f.id}">Aceptar</button><button class="btn ghost" data-fdel="${f.id}">Rechazar</button></div></li>`}).join('')
    +out.map(f=>{const id=other(f);return `<li class="res person">${avatar(id)}<div class="res-body"><b>${esc(nameOf(id))}</b>${nickLine(id)}<span class="muted small">solicitud enviada</span></div>
    <button class="btn ghost" data-fdel="${f.id}">Cancelar</button></li>`}).join('');
}
async function friendAction(kind,arg){
  const done=r=>{if(r.error){toast(r.error.code==='23505'?'Ya hay una solicitud entre vosotros':'No se ha podido hacer. Revisa tu conexión.')}scheduleReload()};
  if(kind==='req'){done(await sb.from('friendships').insert({addressee:arg}));toast('Solicitud enviada')}
  if(kind==='acc'){done(await sb.from('friendships').update({status:'accepted'}).eq('id',arg));toast('¡Ahora sois amigos!')}
  if(kind==='del')done(await sb.from('friendships').delete().eq('id',arg));
}
/* Foto de perfil: se recorta en cuadrado y se reduce a 256 px antes de subirla */
// Abre la imagen de dos formas (los móviles no siempre aceptan la primera) y respeta la orientación de la foto
async function decodeImage(file){
  if(window.createImageBitmap){try{return await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){}}
  const url=URL.createObjectURL(file);
  try{return await new Promise((ok,ko)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=()=>ko(new Error('decode'));i.src=url})}
  finally{setTimeout(()=>URL.revokeObjectURL(url),1000)}
}
async function squareJpeg(file){
  const img=await decodeImage(file),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h)throw new Error('decode');
  const side=Math.min(w,h),c=document.createElement('canvas');c.width=c.height=256;
  c.getContext('2d').drawImage(img,(w-side)/2,(h-side)/2,side,side,0,0,256,256);
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));
  if(!blob)throw new Error('encode');
  return blob;
}
$('#avatar-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  if(mode!=='cloud')return toast('Para poner foto de perfil tienes que entrar con tu cuenta');
  toast('Subiendo tu foto…');
  let blob;
  try{blob=await squareJpeg(file)}
  catch(err){
    // Si el navegador no sabe abrirla pero ya es una imagen normal y pequeña, se sube tal cual
    if(/^image\/(jpeg|png|webp)$/.test(file.type)&&file.size<=2e6)blob=file;
    else return toast(/hei[cf]/i.test(file.type+file.name)
      ?'Esa foto está en formato HEIC y este navegador no la abre. Haz una captura de pantalla de la foto y sube la captura.'
      :'No se puede abrir esa imagen. Prueba con otra foto (JPG o PNG).');
  }
  const path=`${me.id}/avatar.jpg`;
  const up=await sb.storage.from('avatars').upload(path,blob,{upsert:true,contentType:blob.type||'image/jpeg',cacheControl:'3600'});
  if(up.error){console.error('Foto de perfil:',up.error);return toast('No se ha podido subir la foto: '+(up.error.message||'revisa tu conexión'))}
  const url=sb.storage.from('avatars').getPublicUrl(path).data.publicUrl+'?v='+Date.now();
  const {error}=await sb.from('profiles').update({avatar_url:url}).eq('id',me.id);
  if(error){console.error('Foto de perfil:',error);return toast('La foto se subió, pero no se ha podido guardar: '+error.message)}
  avatars[me.id]=url;toast('Foto de perfil actualizada');renderAll();
});
/* Tu año lector: resumen de lo leído este año, para verlo y compartirlo */
// En enero todavía se enseña el año que acaba de terminar (si hay algo leído en él)
const storyYear=()=>TODAY.getMonth()===0&&S&&readIn(S.books,YEAR-1).length?YEAR-1:YEAR;
const fmtN=n=>Math.round(n).toLocaleString('es-ES');
const MONTH_NAMES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const firstAuthor=b=>(b.author||'').split(',')[0].trim();
function yearStats(yr=YEAR){
  const r=readIn(S.books,yr),pages=r.reduce((s,b)=>s+(+b.pages||0),0),rated=r.filter(b=>b.rating);
  const byMonth=Array(12).fill(0);r.forEach(b=>byMonth[+b.dateRead.slice(5,7)-1]++);
  const bestM=byMonth.indexOf(Math.max(...byMonth));
  const authors={};r.forEach(b=>{const a=firstAuthor(b);if(a)authors[a]=(authors[a]||0)+1});
  const topAuthor=Object.entries(authors).sort((a,b)=>b[1]-a[1])[0];
  // Racha más larga: días seguidos con algo apuntado ese año
  const days=[...new Set(S.log||[])].filter(d=>d.startsWith(String(yr))).sort();let best=0,cur=0,prev=null;
  days.forEach(d=>{const t=Date.parse(d+'T12:00');cur=prev&&t-prev<=864e5+1e6?cur+1:1;best=Math.max(best,cur);prev=t});
  const withPages=r.filter(b=>b.pages);
  // Libro del año: la mejor nota; si hay empate, el que se terminó más tarde
  const top=[...rated].sort((a,b)=>b.rating-a.rating||String(b.dateRead).localeCompare(String(a.dateRead)));
  return {yr,r,pages,byMonth,rated:rated.length,avg:rated.length?rated.reduce((s,b)=>s+b.rating,0)/rated.length:0,
    five:r.filter(b=>b.rating===5),top,bestM,bestMn:byMonth[bestM],topAuthor:topAuthor&&topAuthor[1]>1?topAuthor:null,
    authorsN:Object.keys(authors).length,best,withPages:withPages.length,hours:pages*1.5/60,
    longest:[...withPages].sort((a,b)=>b.pages-a.pages)[0],shortest:[...withPages].sort((a,b)=>a.pages-b.pages)[0],
    paper:r.filter(b=>b.format==='paper'||b.format==='both').length,ebook:r.filter(b=>b.format==='ebook'||b.format==='both').length,
    dnf:S.books.filter(b=>b.status==='dnf'&&String(b.dateDnf||'').startsWith(String(yr))).length};
}
// Perfil lector: el primero que encaje, de más llamativo a más tranquilo
function readerType(y){
  const n=y.r.length,avgP=y.withPages?y.pages/y.withPages:0;
  if(n>=50)return ['📚','Devoralibros','Lees más deprisa de lo que salen las novedades.'];
  if(y.topAuthor&&y.topAuthor[1]>=3)return ['💛','Fidelidad absoluta',`Cuando algo te gusta, repites. ${y.topAuthor[0]} lo sabe.`];
  if(y.best>=30)return ['🔥','Constancia de hierro',`${y.best} días seguidos leyendo. Ni un hueco.`];
  if(y.withPages>=3&&avgP>=450)return ['🧱','Amor por los tochos','Los libros largos no te asustan: te enamoran.'];
  if(y.rated>=3&&y.avg>=4.3)return ['🌟','Corazón generoso','Sabes ver lo mejor de cada libro.'];
  if(y.rated>=3&&y.avg<=3)return ['🧐','Paladar exigente','Las cinco estrellas hay que ganárselas.'];
  if(n>=5&&y.authorsN===n)return ['🧭','Espíritu explorador','Ni un autor repetido en todo el año.'];
  if(y.ebook>=3&&y.ebook>y.paper*2)return ['📱','Alma digital','Tu biblioteca entera cabe en el bolsillo.'];
  if(y.paper>=3&&y.paper>y.ebook*2)return ['📖','Fe en el papel','Nada como pasar páginas de verdad.'];
  return ['☕','Lectura sin prisa','Cada libro a su ritmo, y con un café al lado.'];
}
// Cuántos libros han terminado tus amigos ese año (solo con cuenta y si tienes amigos)
function friendsYear(yr,mine){
  if(mode!=='cloud'||!me)return null;
  const rows=friendIds().filter(id=>libs[id]).map(id=>({id,n:readIn(libs[id].books,yr).length}));
  if(!rows.length)return null;
  rows.push({id:me.id,n:mine});rows.sort((a,b)=>b.n-a.n);
  return {rows,total:rows.reduce((s,x)=>s+x.n,0),pos:rows.findIndex(x=>x.id===me.id)+1};
}

// Enlace que se comparte: la portada de la app (para que quien lo vea se cree su cuenta)
const APP_URL='https://marcapaginapp.pages.dev/';
function shareText(y,type){
  return `📚 Mi año lector ${y.yr}: ${y.r.length} ${y.r.length===1?'libro':'libros'}${y.pages?` y ${fmtN(y.pages)} páginas`:''}. Mi perfil lector: ${type}. ¿Y el tuyo? Descúbrelo en Marcapaginapp`}
async function copyShare(){
  const y=yearStats(storyYear()),t=shareText(y,readerType(y)[1])+' '+APP_URL;
  try{await navigator.clipboard.writeText(t);toast('Copiado: pégalo donde quieras')}catch(e){toast('No se ha podido copiar')}
}
/* Tu año lector en «historias»: pantallas a todo color que pasan solas (o tocando) y una imagen para compartir */
let story=null;
function storySlides(){
  const yr=storyYear(),y=yearStats(yr),n=y.r.length,who=me&&names[me.id]?names[me.id].split(' ')[0]:'';
  const S1=(bg,ink,html,card=false)=>({bg,ink,html,card});
  const sl=[S1('#C2410C','#fff',`<p class="st-k">Marcapaginapp</p><h2 class="st-title">Tu año lector<span>${yr}</span></h2>
    <p class="st-p">${who?esc(who)+', vamos':'Vamos'} a repasar todo lo que has leído.</p><p class="st-hint">Toca a la derecha para avanzar</p>`)];
  if(!n){sl.push(S1('#F2C94C','#3A2E00',`<p class="st-k">${yr}</p><h2 class="st-title">Aún no hay libros terminados</h2>
    <p class="st-p">Cuando termines tu primer libro de ${yr}, aquí aparecerá tu resumen. ¡Te espera!</p><button class="st-btn" data-stclose>Cerrar</button>`));sl[1].last=true;return sl}
  const goal=S.goal||0,goalTxt=!goal?'':n>=goal?`Tu reto era ${goal}. ¡Cumplido${n>goal?`, y con ${n-goal} de propina`:''}! 🎉`
    :yr===YEAR&&TODAY.getMonth()<11?`Tu reto es ${goal}: te faltan ${goal-n}. ¡Aún hay tiempo!`:`Tu reto era ${goal}. Te quedaste a ${goal-n}: el año que viene, a por ello.`;
  sl.push(S1('#F2C94C','#3A2E00',`<p class="st-k">En ${yr} has terminado</p><p class="st-num">${n}</p><p class="st-unit">${n===1?'libro':'libros'}</p><p class="st-p">${goalTxt}</p>`));
  if(y.pages){const h=Math.round(y.hours),d=Math.floor(h/24);
    sl.push(S1('#7A2E3A','#fff',`<p class="st-k">Eso son</p><p class="st-num">${fmtN(y.pages)}</p><p class="st-unit">páginas</p>
      <p class="st-p">Unas <b>${fmtN(h)} horas</b> leyendo${d>=1?`: más de ${d} ${d===1?'día entero':'días enteros'} sin parar`:''}.</p><p class="st-note">Calculado a minuto y medio por página.</p>`))}
  if(y.bestMn){const max=Math.max(...y.byMonth);
    sl.push(S1('#3B3F7A','#fff',`<p class="st-k">Tu mejor mes fue</p><p class="st-word">${MONTH_NAMES[y.bestM]}</p>
      <p class="st-p">con ${y.bestMn} ${y.bestMn===1?'libro terminado':'libros terminados'}.</p>
      <div class="st-chart" aria-hidden="true">${y.byMonth.map((c,i)=>`<div><i style="height:${c?Math.max(8,Math.round(c/max*100)):3}%"${i===y.bestM?' class="on"':''}></i><span>${MONTHS[i]}</span></div>`).join('')}</div>`))}
  if(y.topAuthor)sl.push(S1('#5E4B8B','#fff',`<p class="st-k">Tu autor del año</p><p class="st-word">${esc(y.topAuthor[0])}</p><p class="st-p">${y.topAuthor[1]} libros suyos en ${yr}.</p>`));
  else if(y.authorsN>1)sl.push(S1('#5E4B8B','#fff',`<p class="st-k">Has leído a</p><p class="st-num">${y.authorsN}</p><p class="st-unit">autores distintos</p><p class="st-p">Ni uno repetido. ¡Qué variedad!</p>`));
  if(y.best>1)sl.push(S1('#C8553D','#fff',`<p class="st-k">Tu racha más larga</p><p class="st-num">${y.best}</p><p class="st-unit">días seguidos leyendo</p>`));
  if(y.top.length){const b=y.top[0],more=y.five.filter(x=>x!==b).slice(0,4);
    sl.push(S1('#3A1D10','#FFD9C2',`<p class="st-k">Tu libro del año</p><div class="st-cover">${cover(b)}</div>
      <p class="st-book"><b>${esc(b.title)}</b><span>${esc(b.author)}</span></p><p class="st-stars" aria-label="${b.rating} de 5">${'★'.repeat(b.rating)}</p>
      ${more.length?`<p class="st-note">También te encantaron:</p><div class="st-more">${more.map(cover).join('')}</div>`:''}`))}
  if(y.longest&&y.shortest&&y.longest!==y.shortest)sl.push(S1('#0E6E8C','#fff',`<p class="st-k">De punta a punta</p>
    <div class="st-pair"><div><span>El más largo</span><b>${esc(y.longest.title)}</b><em>${fmtN(y.longest.pages)} págs.</em></div>
    <div><span>El más corto</span><b>${esc(y.shortest.title)}</b><em>${fmtN(y.shortest.pages)} págs.</em></div></div>`));
  const [emo,type,desc]=readerType(y);
  sl.push(S1('#F2C94C','#3A2E00',`<p class="st-k">Tu perfil lector es…</p><p class="st-emo" aria-hidden="true">${emo}</p><p class="st-word">${type}</p><p class="st-p">${esc(desc)}</p>`));
  const fy=friendsYear(yr,n);
  if(fy)sl.push(S1('#C2410C','#fff',`<p class="st-k">Con tus amigos</p><p class="st-p">Entre todos habéis terminado</p><p class="st-num">${fy.total}</p><p class="st-unit">libros en ${yr}</p>
    <ol class="st-rank">${fy.rows.slice(0,5).map((x,i)=>`<li${x.id===me.id?' class="me"':''}><span>${i+1}</span>${avatar(x.id)}<b>${esc(nameOf(x.id))}</b><em>${x.n}</em></li>`).join('')}</ol>
    ${fy.pos>5?`<p class="st-note">Tú vas en el puesto ${fy.pos} de ${fy.rows.length}.</p>`:''}`));
  const txt=encodeURIComponent(shareText(y,type)),url=encodeURIComponent(APP_URL),both=encodeURIComponent(shareText(y,type)+' '+APP_URL);
  const net=(href,label,icon)=>`<a class="st-net" href="${href}" target="_blank" rel="noopener" aria-label="Compartir en ${label}">${icon}<span>${label}</span></a>`;
  sl.push(S1('#3A1D10','#fff',`<p class="st-k">Tu resumen de ${yr}</p><div class="st-card" id="st-card"><p class="st-note">Preparando la imagen…</p></div>
    <div class="st-actions"><button class="st-btn" data-stshare>Compartir imagen</button><button class="st-btn ghost" data-stagain>Ver otra vez</button></div>
    <p class="st-note st-c">O comparte el enlace en tus redes:</p>
    <div class="st-nets">
      ${net('https://wa.me/?text='+both,'WhatsApp','<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3Zm4.6 12.6c-.2.6-1.1 1.1-1.6 1.2-.4 0-.9.1-2.9-.7-2.4-1-4-3.4-4.1-3.6-.1-.2-1-1.3-1-2.5s.6-1.8.9-2c.2-.3.5-.3.6-.3h.5c.2 0 .4 0 .6.4l.8 1.9c.1.1.1.3 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.2 1 2.1 1.4 2.4 1.5.3.1.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3.1.1.1.6-.1 1.2Z"/></svg>')}
      ${net('https://t.me/share/url?url='+url+'&text='+txt,'Telegram','<svg viewBox="0 0 24 24"><path d="M21.5 4.2 18.4 19c-.2 1-.8 1.3-1.7.8l-4.7-3.5-2.3 2.2c-.3.3-.5.5-1 .5l.3-4.8 8.8-7.9c.4-.3-.1-.5-.6-.2L6.3 12.9l-4.7-1.5c-1-.3-1-1 .2-1.5L20.1 3c.9-.3 1.6.2 1.4 1.2Z"/></svg>')}
      ${net('https://twitter.com/intent/tweet?text='+txt+'&url='+url,'X','<svg viewBox="0 0 24 24"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8L17.8 3Zm-1.1 16.2h1.7L7.4 4.7H5.5l11.2 14.5Z"/></svg>')}
      ${net('https://www.facebook.com/sharer/sharer.php?u='+url,'Facebook','<svg viewBox="0 0 24 24"><path d="M14 8V6.3c0-.8.2-1.3 1.4-1.3H17V2h-2.5C11.6 2 10.6 3.6 10.6 6v2H8.5v3h2.1v11H14V11h2.6l.4-3H14Z"/></svg>')}
      <button class="st-net" data-stcopy aria-label="Copiar el texto y el enlace"><svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>Copiar</span></button>
    </div>`,true));
  sl[sl.length-1].last=true;
  return sl;
}
const reduceMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
function openStory(){
  if(!S)return;
  story={i:0,slides:storySlides(),paused:reduceMotion(),from:document.activeElement};
  $('#story').hidden=false;document.body.style.overflow='hidden';
  showSlide(0);$('#story [data-stclose]').focus();
}
function showSlide(i){
  if(!story)return;const n=story.slides.length;i=Math.max(0,Math.min(n-1,i));story.i=i;
  const s=story.slides[i],box=$('#story');
  box.style.setProperty('--st-bg',s.bg);box.style.setProperty('--st-ink',s.ink);
  $('#st-bars').innerHTML=story.slides.map((_,k)=>`<i class="${k<i?'done':k===i?'now':''}"><b></b></i>`).join('');
  const el=$('#st-slide');el.innerHTML=s.html;el.classList.remove('in');void el.offsetWidth;el.classList.add('in');
  $('#st-pos').textContent=`${i+1} de ${n}`;
  storyPlay();
  if(s.card)buildYearCard();
}
// La barra de la pantalla actual se va llenando; al acabar pasa sola a la siguiente (salvo en pausa o en la última)
function storyPlay(){
  if(!story)return;const fill=$('#st-bars .now b'),last=story.slides[story.i].last;
  $('#story').classList.toggle('paused',story.paused||!!last);
  const p=$('[data-stpause]');p.textContent=story.paused?'▶':'❚❚';p.setAttribute('aria-label',story.paused?'Seguir pasando solas':'Pausar');
  p.hidden=!!last;
  if(fill)fill.onanimationend=()=>{if(story&&!story.paused&&!last)showSlide(story.i+1)};
}
function closeStory(){
  if(!story)return;const back=story.from;story=null;
  $('#story').hidden=true;$('#st-slide').innerHTML='';document.body.style.overflow='';
  if(back&&back!==document.body&&back.focus)back.focus();else document.activeElement?.blur?.();
}

/* Imagen para compartir (1080×1920, formato historia de Instagram/WhatsApp) */
function loadImg(src,cors){return new Promise(res=>{if(!src)return res(null);const im=new Image();if(cors)im.crossOrigin='anonymous';
  const t=setTimeout(()=>res(null),5000);im.onload=()=>{clearTimeout(t);res(im)};im.onerror=()=>{clearTimeout(t);res(null)};im.src=src.replace(/^http:/,'https:')})}
function wrapText(ctx,text,maxW,maxLines){const words=String(text).split(/\s+/),lines=[];let cur='';
  for(const w of words){const t=cur?cur+' '+w:w;if(ctx.measureText(t).width<=maxW||!cur)cur=t;else{lines.push(cur);cur=w}}
  if(cur)lines.push(cur);
  if(lines.length>maxLines){lines.length=maxLines;let l=lines[maxLines-1];while(l&&ctx.measureText(l+'…').width>maxW)l=l.slice(0,-1);lines[maxLines-1]=l.trimEnd()+'…'}
  return lines}
function rrect(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect?ctx.roundRect(x,y,w,h,r):ctx.rect(x,y,w,h)}
function drawCover(ctx,b,x,y,w,h,im){
  const [bg,fg]=COVERS[hash(b.title)%COVERS.length];
  ctx.save();rrect(ctx,x,y,w,h,18);ctx.clip();ctx.fillStyle=bg;ctx.fillRect(x,y,w,h);
  ctx.fillStyle=fg;ctx.font='800 34px "Bricolage Grotesque", sans-serif';ctx.textBaseline='top';
  wrapText(ctx,b.title,w-40,5).forEach((l,k)=>ctx.fillText(l,x+20,y+24+k*40));
  ctx.font='700 24px "Atkinson Hyperlegible", sans-serif';ctx.globalAlpha=.8;ctx.fillText(wrapText(ctx,b.author||'',w-40,1)[0]||'',x+20,y+h-48);ctx.globalAlpha=1;
  if(im){try{ctx.drawImage(im,x,y,w,h);ctx.getImageData(x+1,y+1,1,1)}catch(e){ctx.fillStyle=bg;ctx.fillRect(x,y,w,h)}}
  ctx.restore();
}
async function yearCanvas(){
  const yr=storyYear(),y=yearStats(yr),[emo,type]=readerType(y);
  try{await Promise.all([document.fonts.load('800 100px "Bricolage Grotesque"'),document.fonts.load('700 40px "Atkinson Hyperlegible"'),document.fonts.load('400 40px "Atkinson Hyperlegible"')])}catch(e){}
  const W=1080,H=1920,c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d');
  const DISP='"Bricolage Grotesque", sans-serif',BODY='"Atkinson Hyperlegible", sans-serif',YEL='#F2C94C',MINT='#FFD9C2';
  ctx.fillStyle='#3A1D10';ctx.fillRect(0,0,W,H);
  ctx.fillStyle='rgba(242,201,76,.10)';ctx.beginPath();ctx.arc(W-60,180,360,0,7);ctx.fill();ctx.beginPath();ctx.arc(80,H-120,300,0,7);ctx.fill();
  ctx.textBaseline='alphabetic';
  const logo=await loadImg('icons/icon-192.png');if(logo){ctx.save();rrect(ctx,80,90,96,96,24);ctx.clip();ctx.drawImage(logo,80,90,96,96);ctx.restore()}
  ctx.fillStyle='#fff';ctx.font=`800 46px ${DISP}`;ctx.fillText('Marcapaginapp',200,154);
  ctx.fillStyle=MINT;ctx.font=`700 64px ${DISP}`;ctx.fillText('Mi año lector',80,330);
  ctx.fillStyle=YEL;ctx.font=`800 230px ${DISP}`;ctx.fillText(String(yr),70,540);
  ctx.fillStyle='#fff';ctx.font=`800 150px ${DISP}`;const nTxt=String(y.r.length);ctx.fillText(nTxt,80,760);
  const nw=ctx.measureText(nTxt).width;ctx.font=`700 54px ${BODY}`;ctx.fillText(y.r.length===1?'libro':'libros',100+nw,750);
  ctx.fillStyle=MINT;ctx.font=`400 44px ${BODY}`;
  ctx.fillText(y.pages?`${fmtN(y.pages)} páginas · unas ${fmtN(y.hours)} horas`:'',80,830);
  // Portadas de los mejor valorados (o los últimos leídos)
  const picks=(y.top.length?y.top:[...y.r].reverse()).slice(0,3);
  const cw=290,ch=435,gap=(W-160-cw*3)/2;
  // De una en una: cada portada recorta el lienzo y no se pueden mezclar
  // Google Books no deja usar sus portadas en un lienzo; en ese caso se piden a través de wsrv.nl (proxy de imágenes abierto)
  const imgs=await Promise.all(picks.map(async b=>b.cover?await loadImg(b.cover,true)||await loadImg('https://wsrv.nl/?w=600&url='+encodeURIComponent(b.cover.replace(/^https?:\/\//,'')),true):null));
  picks.forEach((b,k)=>drawCover(ctx,b,80+k*(cw+gap),900,cw,ch,imgs[k]));
  // Datos en tarjetas
  const facts=[y.avg?[y.avg.toLocaleString('es-ES',{maximumFractionDigits:1})+' ★','nota media']:null,
    y.bestMn?[MONTH_NAMES[y.bestM],'mejor mes']:null,
    y.topAuthor?[y.topAuthor[0],'autor del año']:y.best>1?[`${y.best} días`,'racha más larga']:[String(y.authorsN),'autores distintos'],
    [`${emo} ${type}`,'perfil lector']].filter(Boolean).slice(0,4);
  const fw=(W-160-30)/2,fh=170;
  facts.forEach(([big,small],k)=>{const fx=80+(k%2)*(fw+30),fy=1400+Math.floor(k/2)*(fh+28);
    ctx.fillStyle='rgba(255,255,255,.08)';rrect(ctx,fx,fy,fw,fh,28);ctx.fill();
    // Si no cabe, se reduce la letra antes de recortar
    let fs=50;ctx.font=`800 ${fs}px ${DISP}`;while(fs>32&&ctx.measureText(big).width>fw-60){fs-=2;ctx.font=`800 ${fs}px ${DISP}`}
    ctx.fillStyle='#fff';ctx.fillText(wrapText(ctx,big,fw-60,1)[0],fx+30,fy+82);
    ctx.fillStyle=MINT;ctx.font=`400 34px ${BODY}`;ctx.fillText(small,fx+30,fy+135)});
  ctx.fillStyle=YEL;ctx.font=`700 36px ${BODY}`;ctx.textAlign='center';ctx.fillText('marcapaginapp.pages.dev',W/2,H-70);ctx.textAlign='left';
  return c;
}
let yearBlob=null;
async function buildYearCard(){
  yearBlob=null;const box=$('#st-card');
  try{const c=await yearCanvas();yearBlob=await new Promise(r=>c.toBlob(r,'image/png'));
    if(!story||!$('#st-card'))return;
    $('#st-card').innerHTML=`<img src="${URL.createObjectURL(yearBlob)}" alt="Imagen de tu resumen: libros, páginas, portadas y tu perfil lector">`}
  catch(e){console.error('Imagen del año:',e);if(box)box.innerHTML='<p class="st-note">No se ha podido preparar la imagen.</p>'}
}
async function shareYear(){
  const yr=storyYear();
  if(!yearBlob)await buildYearCard();
  if(!yearBlob)return toast('No se ha podido preparar la imagen');
  if(NATIVE){const y=yearStats(yr);NATIVE.share(shareText(y,readerType(y)[1])+' '+APP_URL,await blobB64(yearBlob),`mi-ano-lector-${yr}.png`,'image/png');return}
  const file=new File([yearBlob],`mi-ano-lector-${yr}.png`,{type:'image/png'});
  try{if(navigator.canShare&&navigator.canShare({files:[file]})){const y=yearStats(yr);await navigator.share({files:[file],text:shareText(y,readerType(y)[1])+' '+APP_URL});return}}
  catch(e){if(e.name==='AbortError')return}
  const a=document.createElement('a');a.href=URL.createObjectURL(yearBlob);a.download=file.name;document.body.append(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href),5000);toast('Imagen guardada en tus descargas');
}
/* Avisos: solicitudes de amistad, me gusta y comentarios en tu actividad. «Visto» se recuerda en cada dispositivo. */
let seenNotif=0;try{seenNotif=+localStorage.getItem(STORE+'.notif')||0}catch(e){}
const EV_SHORT={want:'quieres leer',start:'has empezado',finish:'has terminado',dnf:'has dejado',review:'tu opinión sobre',join:'te has unido',import:'tu biblioteca importada'};
function notifications(){
  if(mode!=='cloud'||!me)return [];
  const out=[];
  incoming().forEach(f=>out.push({kind:'req',who:f.requester,at:f.created_at,f}));
  myEvents.forEach(ev=>{
    const what=ev.title?`«${ev.title}»`:EV_SHORT[ev.type]||'tu actividad';
    (ev.likes||[]).filter(x=>x.user_id!==me.id).forEach(x=>out.push({kind:'like',who:x.user_id,at:x.created_at,what}));
    (ev.comments||[]).filter(x=>x.user_id!==me.id).forEach(x=>out.push({kind:'cmt',who:x.user_id,at:x.created_at,what,text:x.text}));
  });
  return out.filter(n=>n.at).sort((a,b)=>b.at.localeCompare(a.at)).slice(0,50);
}
const unseen=()=>notifications().filter(n=>Date.parse(n.at)>seenNotif).length;
function renderBell(){
  const btn=$('#bell-btn');if(!btn)return;btn.hidden=mode!=='cloud';
  const n=unseen();$('#bell-n').textContent=n>9?'9+':n;$('#bell-n').hidden=!n;
  btn.setAttribute('aria-label',n?`Avisos: ${n} nuevos`:'Avisos');
  // En la app instalada, el número también sale en el icono (si el móvil lo permite)
  try{n?navigator.setAppBadge&&navigator.setAppBadge(n):navigator.clearAppBadge&&navigator.clearAppBadge()}catch(e){}
}
function sheetNotif(){
  const list=notifications();
  const line=n=>n.kind==='req'?'quiere ser tu amigo'
    :n.kind==='like'?`le ha gustado ${esc(n.what)}`
    :`ha comentado ${esc(n.what)}: <span class="muted">«${esc(n.text)}»</span>`;
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">Avisos</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>
  ${list.length?`<ul class="notifs">${list.map(n=>`<li class="${Date.parse(n.at)>seenNotif?'new':''}">${avatar(n.who)}<div class="stack-8">
      <p><b>${esc(nameOf(n.who))}</b> ${line(n)}</p><span class="muted small">${ago(n.at)}</span>
      ${n.kind==='req'?`<div class="row"><button class="btn" data-facc="${n.f.id}">Aceptar</button><button class="btn ghost" data-fdel="${n.f.id}">Rechazar</button></div>`:''}</div></li>`).join('')}</ul>`
    :'<p class="muted">No tienes avisos. Aquí verás las solicitudes de amistad y los me gusta y comentarios en tu actividad.</p>'}`;
}
/* Tus datos: descarga en CSV (formato Goodreads, se puede reimportar) o copia completa en JSON */
// Texto → base64 (con tildes y eñes) para pasarlo a la app nativa
const toB64=text=>{const b=new TextEncoder().encode(text);let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
const blobB64=blob=>new Promise((ok,ko)=>{const r=new FileReader();r.onload=()=>ok(String(r.result).split(',')[1]);r.onerror=ko;r.readAsDataURL(blob)});
function download(name,text,type){
  if(NATIVE){toast(NATIVE.saveFile(toB64(text),name,type)?`Guardado en Descargas: ${name}`:'No se ha podido guardar el archivo');return}
  const url=URL.createObjectURL(new Blob([text],{type}));
  const a=Object.assign(document.createElement('a'),{href:url,download:name});document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}
function exportData(kind){
  if(!S)return;const day=iso(TODAY);
  if(kind==='json'){
    download(`marcapaginapp-${day}.json`,JSON.stringify({app:'Marcapaginapp',exportado:new Date().toISOString(),
      usuario:mode==='cloud'?{nombre:names[me.id]||'',usuario:nicks[me.id]||'',correo:me.email||''}:null,biblioteca:S},null,2),'application/json');
    return toast('Copia completa descargada');
  }
  const q=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const shelf={read:'read',reading:'currently-reading',want:'to-read',dnf:'to-read'};
  const binding={paper:'Paperback',ebook:'Kindle Edition',both:'Paperback'};
  const rows=[['Title','Author','ISBN13','My Rating','Number of Pages','Binding','Date Read','Bookshelves','Exclusive Shelf','My Review'].join(','),
    ...S.books.map(b=>[q(b.title),q(b.author),q(isbnOf(b)?`=${isbnOf(b)}`:''),b.rating||0,b.pages||'',q(binding[b.format]||''),
      (b.dateRead||'').replace(/-/g,'/'),q(b.status==='dnf'?'dnf':''),shelf[b.status]||'to-read',q(b.review||'')].join(','))];
  // El BOM inicial hace que Excel lea bien las tildes
  download(`marcapaginapp-${day}.csv`,'﻿'+rows.join('\n'),'text/csv;charset=utf-8');
  toast(`${S.books.length} libros descargados en CSV`);
}
async function deleteAccount(){
  if(($('#del-confirm').value||'').trim().toUpperCase()!=='BORRAR')return toast('Escribe BORRAR para confirmar');
  toast('Borrando tu cuenta…');
  await sb.storage.from('avatars').remove([`${me.id}/avatar.jpg`]).catch(()=>{});
  // También los archivos de sus libros (EPUB y PDF)
  try{const {data}=await sb.storage.from('ebooks').list(me.id,{limit:1000});
    if(data&&data.length)await sb.storage.from('ebooks').remove(data.map(o=>`${me.id}/${o.name}`))}catch(e){}
  const {error}=await sb.rpc('delete_my_account');
  if(error){console.error(error);return toast('No se ha podido borrar la cuenta: '+error.message)}
  try{localStorage.removeItem(STORE)}catch(e){}
  armed=null;openId=null;await sb.auth.signOut().catch(()=>{});resetState();showAuth();
  toast('Tu cuenta y tus datos se han borrado. ¡Gracias por probar Marcapaginapp!');
}
async function removeAvatar(){
  await sb.storage.from('avatars').remove([`${me.id}/avatar.jpg`]);
  const {error}=await sb.from('profiles').update({avatar_url:null}).eq('id',me.id);
  if(error)return toast('No se ha podido quitar la foto');
  delete avatars[me.id];toast('Foto quitada');renderAll();
}
function renderFriends(){
  const box=$('#friends'),fbox=$('#feed');
  $('#friend-tools').hidden=mode!=='cloud';
  if(mode!=='cloud'){$('#requests-sec').hidden=true;$('#myfriends-sec').hidden=true;
    box.innerHTML=`<div class="empty">Estás usando Marcapaginapp sin cuenta. ${sb?'Entra o crea tu cuenta desde el círculo de arriba a la derecha para ver a tus amigos.':'La parte social se activa cuando la app está conectada a su servidor.'}</div>`;
    fbox.innerHTML='';$('#dot').hidden=true;renderMessages();return}
  $('#nick-cta').hidden=!!nicks[me.id];
  renderRequests();renderFriendSearch();
  const others=friendIds();
  // Primero, la lista de amigos (nombre y @usuario); debajo, lo que leen
  $('#myfriends-sec').hidden=!others.length;
  $('#myfriends-h').textContent=`Tus amigos (${others.length})`;
  $('#myfriends').innerHTML=others.slice().sort((a,b)=>nameOf(a).localeCompare(nameOf(b),'es')).map(id=>
    `<li><button class="fr-chip" data-person="${esc(id)}">${avatar(id)}<span><b>${esc(nameOf(id))}</b>${nicks[id]?`<small class="muted">@${esc(nicks[id])}</small>`:''}</span></button></li>`).join('');
  box.innerHTML=others.length?others.map(id=>{const L=libs[id]||{books:[]},bs=L.books||[],r=bs.filter(b=>b.status==='reading');
    return `<button class="pcard" data-person="${esc(id)}">${avatar(id)}<div class="p-body"><b>${esc(nameOf(id))}</b>
      <span class="muted small num">${readIn(bs).length} de ${L.goal||24} libros en ${YEAR}</span>
      ${r.length?r.slice(0,2).map(b=>`<span class="p-book"><i>${esc(b.title)}</i> · ${pct(b)} %</span>`).join(''):'<span class="muted small">Ahora no está leyendo nada</span>'}
      ${unreadFrom(id)?`<span class="p-msg">💬 ${unreadFrom(id)} ${unreadFrom(id)===1?'mensaje nuevo':'mensajes nuevos'}</span>`:''}</div></button>`}).join('')
    :`<div class="empty">Aún no tienes amigos aquí. Búscalos arriba por su @usuario o su correo y envíales una solicitud.</div>`;
  const drafts={};document.querySelectorAll('[id^="cmt-"]').forEach(i=>drafts[i.id]=i.value);
  const ae=document.activeElement,focused=ae&&ae.id&&ae.id.startsWith('cmt-')?ae.id:null;
  fbox.innerHTML=feed.length?feed.map(feedCard).join(''):`<div class="empty">Aún no hay actividad. Cuando alguien empiece o termine un libro, aparecerá aquí.</div>`;
  Object.entries(drafts).forEach(([k,v])=>{const el=document.getElementById(k);if(el)el.value=v});
  if(focused){const el=document.getElementById(focused);if(el)el.focus()}
  const newest=feed.find(e=>e.user_id!==me.id);
  renderMessages();
  $('#dot').hidden=!(incoming().length||(newest&&Date.parse(newest.created_at)>seenFeed&&view!=='amigos'));
}

// Formulario de avance: el lector elige si apunta página, porcentaje o capítulo
function progressForm(b){
  const m=b.progMode||'page';
  const field=(label,val,max,after,unit)=>`<label for="pg">${label}</label>
    <div class="page-input"><button type="button" class="step" data-pgstep="-1" aria-label="Uno menos">−</button>
      <input id="pg" type="number" inputmode="numeric" min="0"${max?` max="${max}"`:''} value="${val}" enterkeyhint="done">
      <button type="button" class="step" data-pgstep="1" aria-label="Uno más">+</button>
      <span class="muted num">${after}</span></div>`;
  let body;
  if(m==='pct')body=field('¿Qué porcentaje llevas leído?',pct(b),100,`%${b.pages?` · página <span id="pgpct">${b.page}</span> de ${b.pages}`:''}`);
  else if(m==='chapter')body=`<label for="pg">¿En qué capítulo vas?</label>
    <div class="page-input"><button type="button" class="step" data-pgstep="-1" aria-label="Un capítulo menos">−</button>
      <input id="pg" type="number" inputmode="numeric" min="0" value="${b.chapter||0}" enterkeyhint="done">
      <button type="button" class="step" data-pgstep="1" aria-label="Un capítulo más">+</button>
      <span class="muted">de</span><label for="pg-total" class="sr">Capítulos en total</label>
      <input id="pg-total" class="total" type="number" inputmode="numeric" min="0" value="${b.chapters||''}" placeholder="?">
      <span class="muted num"><span id="pgpct">${b.chapters?pct(b):'–'}</span> %</span></div>
    <p class="muted small">Pon cuántos capítulos tiene el libro para calcular el porcentaje.</p>`;
  else body=field('¿Por qué página vas?',b.page,b.pages,b.pages?`de ${b.pages} · <span id="pgpct">${pct(b)}</span> %`:'');
  return `<form class="prog" id="page-form" novalidate>
    <div class="seg" role="group" aria-label="Apuntar por">${Object.keys(PROG).map(k=>`<button type="button" data-progmode="${k}" aria-pressed="${m===k}">${PROG[k]}</button>`).join('')}</div>
    ${body}<button class="btn wide">Guardar avance</button></form>`;
}
function sheetBook(b){
  return `<div class="grab"></div><div class="sh-top">${cover(b)}<div class="stack-8"><h2>${esc(b.title)}</h2><p class="muted">${esc(b.author)}</p>${b.pages?`<p class="small muted num">${b.pages} páginas</p>`:''}</div>
    <button class="x" data-close aria-label="Cerrar">✕</button></div>
  ${coverPickHTML(b)}
  <div class="seg two" role="group" aria-label="Lista">${Object.keys(LABEL).map(s=>`<button data-status="${s}" aria-pressed="${b.status===s}">${LABEL[s]}</button>`).join('')}</div>
  <div class="stack-8"><b>${b.format?'Formato':'¿En qué formato lo tienes?'}</b>
    <div class="seg" role="group" aria-label="Formato">${Object.keys(FORMAT).map(f=>`<button data-format="${f}" aria-pressed="${b.format===f}">${FORMAT[f]}</button>`).join('')}</div></div>
  ${ebookHTML(b)}
  ${b.status==='reading'?progressForm(b):''}
  ${b.status==='reading'?`
    <button class="btn ghost wide" data-status="read">Lo he terminado</button>
    <button class="btn link" data-status="dnf">No me engancha: dejarlo sin terminar</button>`:''}
  ${b.status==='dnf'?`<p class="muted small">Lo dejaste${b.page?` en la página ${b.page}${b.pages?` (${pct(b)} %)`:''}`:''}${b.dateDnf?` el ${fmtDate(b.dateDnf)}`:''}. Si cambias de idea, pásalo a «Leyendo».</p>`:''}
  ${b.status==='read'&&b.dateRead?`<p class="muted small">Terminado el ${fmtDate(b.dateRead)}</p>`:''}
  ${b.status!=='want'?`<section class="review stack-10"><h3>Tu valoración</h3>
    <div class="stars" role="group" aria-label="Estrellas">${[1,2,3,4,5].map(n=>`<button data-rate="${n}" aria-label="${n} ${n===1?'estrella':'estrellas'}" aria-pressed="${n===b.rating}" class="${n<=b.rating?'on':''}">★</button>`).join('')}</div>
    ${b.rating?`<p class="muted small">✓ Tu nota está guardada. Escribir una opinión es opcional.</p>`
      :`<p class="muted small">Toca las estrellas para ponerle nota. Con eso basta: la opinión es opcional.</p>`}
    <label for="rv" class="small"><b>Tu opinión</b> <span class="muted">· opcional · ${b.hidden?'solo para ti (libro oculto)':'la verán tus amigos'}</span></label>
    <textarea id="rv" maxlength="2000" rows="4" placeholder="¿Qué te ha parecido? ¿A quién se lo recomendarías?"${b.rating?'':' disabled'}>${esc(b.review||'')}</textarea>
    <div class="row"><button class="btn" data-savereview${b.rating?'':' disabled'}>${b.review?'Guardar cambios':'Publicar opinión'}</button>
      ${b.review?`<button class="btn link" data-delreview>Borrar opinión</button>`:''}</div></section>`
  :`<p class="muted small">Podrás valorarlo y dar tu opinión cuando lo empieces.</p>`}
  ${friendOpinions(b)}
  ${mode==='cloud'?`<section class="stack-8 hide-box${b.hidden?' on':''}"><b>${b.hidden?'🔒 Libro oculto':'👁️ Visible para tus amigos'}</b>
    <p class="muted small">${b.hidden?'Solo lo ves tú. Tus amigos no lo ven en tu biblioteca, ni en el muro, ni en tus estadísticas.'
      :'Tus amigos lo ven en tu biblioteca y en el muro. Si lo ocultas, desaparece para ellos y se borra su actividad.'}</p>
    <button class="btn ghost" data-hide="${b.hidden?0:1}">${b.hidden?'Mostrar a mis amigos':'🔒 Ocultar a mis amigos'}</button></section>`:''}
  <button class="btn danger" data-remove>${armed==='remove'?'Pulsa otra vez para quitarlo':'Quitar de mi biblioteca'}</button>`;
}
// Lo que opinan los demás lectores del mismo libro (se reconoce por el título)
function friendOpinions(b){
  if(mode!=='cloud')return '';
  const k=norm(b.title),ops=[];
  Object.entries(libs).forEach(([id,L])=>{if(id===me.id)return;
    const f=(L.books||[]).find(x=>norm(x.title)===k&&(x.rating||x.review));if(f)ops.push([id,f])});
  if(!ops.length)return '';
  return `<section class="stack-10"><h3>Lo que opinan tus amigos</h3><ul class="ops">${ops.map(([id,f])=>`<li>${avatar(id)}<div class="stack-8">
    <p><b>${esc(nameOf(id))}</b> ${stars(f.rating)}${f.status==='dnf'?' <span class="muted small">· no lo terminó</span>':''}</p>
    ${f.review?`<p class="rv-text">${esc(f.review)}</p>`:''}</div></li>`).join('')}</ul></section>`;
}
function sheetPerson(id){
  const L=libs[id]||{books:[]},bs=L.books||[];
  const row=b=>`<li class="res"><div>${cover(b)}</div><div class="res-body"><b>${esc(b.title)}</b><span>${esc(b.author)}${b.status==='reading'?' · '+pct(b)+' %':b.rating?' · '+'★'.repeat(b.rating):''}</span>
    ${b.review?`<span class="rv-snip">«${esc(b.review)}»</span>`:''}</div>
    ${haveBook(b)?'<span class="status-chip">En tu biblioteca</span>':me&&id===me.id?'':`<button class="btn ghost" data-copy="${esc(id)}|${esc(b.id)}">+ Quiero leer</button>`}</li>`;
  const block=(t,list)=>list.length?`<section><h3>${t}</h3><ul class="res-list">${list.slice(0,40).map(row).join('')}</ul></section>`:'';
  const ry=readIn(bs).sort((a,b)=>String(b.dateRead).localeCompare(String(a.dateRead)));
  const f=me&&id!==me.id&&relation(id);
  const unfriend=f&&f.status==='accepted'?`<button class="btn danger" data-unfriend="${f.id}">${armed==='unfriend'?'Pulsa otra vez para dejar de ser amigos':'Eliminar de mis amigos'}</button>`:'';
  return `<div class="grab"></div><div class="sh-person">${avatar(id,'av lg')}<div class="stack-8"><h2>${esc(nameOf(id))}</h2>${nickLine(id)}
    <p class="muted small num">${ry.length} de ${L.goal||24} libros en ${YEAR} · ${bs.length} en su biblioteca</p></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
    ${f&&f.status==='accepted'?`<button class="btn wide" data-chat="${esc(id)}">💬 ${unreadFrom(id)?`Ver mensajes (${unreadFrom(id)} nuevos)`:'Enviar un mensaje'}</button>`:''}
    ${block('Leyendo ahora',bs.filter(b=>b.status==='reading'))}${block('Leídos en '+YEAR,ry)}${block('Quiere leer',bs.filter(b=>b.status==='want'))}${block('No terminados',bs.filter(b=>b.status==='dnf'))}
    ${bs.length?'':f&&f.status==='accepted'?'<p class="muted">Su biblioteca está vacía por ahora.</p>':'<p class="muted">Solo puedes ver la biblioteca de tus amigos.</p>'}
    ${me&&id!==me.id&&(!f||f.status!=='accepted')?relationButton(id):''}${unfriend}`;
}
function sheetAccount(){
  const wipe=`<button class="btn danger wide" data-wipe>${armed==='wipe'?'Pulsa otra vez: se borra toda tu biblioteca':'Empezar de cero'}</button>`;
  const data=S?`<section class="stack-10"><h3>Tus datos</h3>
    <p class="muted small">Descarga tu biblioteca cuando quieras. El archivo CSV tiene el mismo formato que el de Goodreads, así que puedes llevártelo a otra app o volver a importarlo aquí.</p>
    <div class="row"><button class="btn ghost" data-export="csv">Descargar CSV</button><button class="btn ghost" data-export="json">Copia completa (JSON)</button></div></section>`:'';
  const del=mode==='cloud'?`<section class="stack-10 danger-zone"><h3>Borrar mi cuenta</h3>
    <p class="muted small">Se borran para siempre tu cuenta, tu biblioteca, tus opiniones, tu actividad, tus comentarios, tus amistades y tu foto. No se puede deshacer. Si quieres conservar tus libros, descarga antes el CSV.</p>
    ${armed==='delacc'?`<label for="del-confirm" class="small"><b>Para confirmar, escribe BORRAR:</b></label>
      <div class="name-edit"><input id="del-confirm" autocomplete="off" autocapitalize="characters" placeholder="BORRAR"><button class="btn danger" data-delacc-go>Borrar para siempre</button></div>
      <button class="btn link" data-delacc-cancel>Mejor no</button>`
    :'<button class="btn danger wide" data-delacc>Borrar mi cuenta…</button>'}</section>`:'';
  const cur=getTheme(),theme=`<div class="stack-8"><b>Apariencia</b><div class="seg" role="group" aria-label="Apariencia">${[['auto','Automático'],['light','Claro'],['dark','Oscuro']]
    .map(([k,l])=>`<button data-theme-set="${k}" aria-pressed="${cur===k}">${l}</button>`).join('')}</div>
    ${cur==='auto'?'<p class="muted small">Automático usa el mismo modo que tu móvil u ordenador.</p>':''}</div>`;
  const imp=`${GOOGLE_CLIENT_ID?'<button class="btn ghost wide" data-gplay>Traer mi biblioteca de Google Play Libros</button>':''}
    <label class="btn ghost wide" for="csv">Traer mi biblioteca de Goodreads</label>
    <button class="btn ghost wide" data-kindle>Traer mi biblioteca de Amazon Kindle</button>
    <p class="muted small">Si ya tienes libros aquí, se actualizan y se añaden los nuevos, sin duplicar ninguno aunque venga de varios sitios; no se pierden portadas ni progreso. <button class="btn link inline" data-help="goodreads">¿Cómo consigo el archivo?</button></p>
    ${S&&!S.sample&&LIBROS.dupGroups(S.books).length?`<button class="btn ghost wide" data-dupes>Juntar libros repetidos (${LIBROS.dupGroups(S.books).length})</button>`:''}`;
  const help=`<button class="btn ghost wide" data-help="">Ayuda: cómo funciona Marcapaginapp</button>${apkHTML()}${appVerHTML()}
    <a class="btn link" href="conoce.html" target="_blank" rel="noopener">Conoce Marcapaginapp: cómo funciona</a>
    <a class="btn link" href="privacidad.html" target="_blank" rel="noopener">Política de privacidad</a>`;
  if(mode==='cloud')return `<div class="grab"></div><div class="sh-person">${avatar(me.id,'av lg')}<div class="stack-8"><h2>${esc(names[me.id]||'Tu cuenta')}</h2><p class="muted small">${esc(me.email||'')}</p></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <div class="row"><label class="btn ghost" for="avatar-file">${avatars[me.id]?'Cambiar foto':'Poner foto de perfil'}</label>${avatars[me.id]?'<button class="btn link" data-noavatar>Quitar foto</button>':''}</div>
    <form class="name-edit" id="name-form"><label for="n-name" class="sr">Tu nombre</label><input id="n-name" maxlength="40" value="${esc(names[me.id]||'')}" placeholder="Tu nombre"><button class="btn">Guardar</button></form>
    <form class="name-edit nick-form" data-nickform><label for="n-nick" class="sr">Tu nombre de usuario</label><span class="at">@</span><input id="n-nick" maxlength="20" autocapitalize="none" autocomplete="off" value="${esc(nicks[me.id]||'')}" placeholder="usuario"><button class="btn">Guardar</button></form>
    <p class="muted small">Tu @usuario es como te encuentran tus amigos. Letras minúsculas, números, punto o guion bajo.</p>${theme}${noticesHTML()}
    ${isAdmin?'<button class="btn ghost wide" data-admin>🛠️ Panel de administración</button>':''}
    <p class="note">Solo tus amigos ven tu biblioteca, tus opiniones y tu actividad. Cualquiera puede encontrarte por tu @usuario o tu correo, pero tiene que enviarte una solicitud y que la aceptes.</p>${help}${S?imp:''}${data}${S?wipe:''}
    <button class="btn link" data-logout>Cerrar sesión</button>${del}`;
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2>Sin cuenta</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <p class="note">Tus libros solo se guardan en este navegador y nadie más los ve.</p>${theme}${help}
    ${sb?'<button class="btn wide" data-goauth>Entrar o crear cuenta</button>':''}${S?imp:''}${data}${S?wipe:''}`;
}
/* Ayuda: preguntas desplegables. «help:goodreads» abre directamente la de exportar desde Goodreads. */
function sheetHelp(topic){
  const sec=(id,title,body)=>`<details${topic===id?' open':''}><summary>${title}</summary>${body}</details>`;
  const back=openFrom==='account'?'<button class="btn link" data-help-back>← Volver a tu cuenta</button>':'';
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">Ayuda</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>${back}
  <div class="help">
  ${sec('goodreads','Cómo sacar tu biblioteca de Goodreads (archivo .csv)',`
    <p class="tip">La app de Goodreads <b>no tiene</b> la opción de exportar: hay que hacerlo desde su web, en el ordenador o en el navegador del móvil. Tarda un par de minutos.</p>
    <p><b>Desde el ordenador</b></p>
    <ol>
      <li>Entra en <a href="https://www.goodreads.com" target="_blank" rel="noopener">goodreads.com</a> e inicia sesión.</li>
      <li>Arriba, pulsa <kbd>My Books</kbd>.</li>
      <li>En la columna de la izquierda, abajo del todo, en el apartado <i>Tools</i>, pulsa <kbd>Import and export</kbd>.</li>
      <li>Pulsa el botón <kbd>Export Library</kbd>.</li>
      <li>Espera unos segundos (o un par de minutos si tienes muchos libros). Debajo del botón aparece un enlace del tipo <i>«Your export from (fecha)»</i>.</li>
      <li>Pulsa ese enlace: se descarga el archivo <b>goodreads_library_export.csv</b> en tu carpeta de Descargas.</li>
    </ol>
    <p><b>Desde el móvil</b> (Android o iPhone)</p>
    <ol>
      <li>Abre el navegador (Chrome o Safari), no la app de Goodreads.</li>
      <li>Ve directamente a <a href="https://www.goodreads.com/review/import" target="_blank" rel="noopener">goodreads.com/review/import</a> e inicia sesión si te lo pide.</li>
      <li>Si la página sale cortada o no ves el botón, pide la versión de ordenador: en Chrome, menú <kbd>⋮</kbd> → <kbd>Sitio de escritorio</kbd>; en Safari, botón <kbd>aA</kbd> → <kbd>Solicitar sitio web de escritorio</kbd>.</li>
      <li>Pulsa <kbd>Export Library</kbd>, espera y pulsa el enlace <i>«Your export from…»</i> que aparece debajo.</li>
      <li>El archivo se guarda en <b>Descargas</b> (en iPhone, en la app <i>Archivos</i> → <i>Descargas</i>).</li>
    </ol>
    <p><b>Después, en Marcapaginapp</b></p>
    <ol>
      <li>Toca el círculo de arriba a la derecha (tu cuenta).</li>
      <li>Pulsa <kbd>Traer mi biblioteca de Goodreads</kbd> y elige el archivo <b>goodreads_library_export.csv</b>.</li>
      <li>Listo: se traen tus libros, en qué lista estaban, tus estrellas, tus reseñas, las fechas de lectura y si eran en papel o electrónicos. Las portadas se van buscando solas en los minutos siguientes.</li>
    </ol>
    <p class="tip">Puedes repetirlo cuando quieras: no se borra nada; se añaden los libros nuevos y se completa lo que falte.</p>
    <p class="tip"><b>¿Te sale «Este archivo no parece la exportación de Goodreads»?</b> Asegúrate de elegir el archivo que acaba en <b>.csv</b> y que no lo has abierto y guardado antes con Excel o Numbers, porque cambian su formato. Si es así, descárgalo otra vez.</p>`)}
  ${sec('kindle','Cómo traer tus libros de Amazon Kindle',`
    <p>Amazon no deja que otras apps lean tu biblioteca, pero te manda una copia de tus datos si se la pides. Marcapaginapp no tiene ninguna relación con Amazon.</p>
    <ol>
      <li>En el navegador, entra en tu cuenta de Amazon y abre <a href="https://www.amazon.es/hz/privacy-central/data-requests/preview.html" target="_blank" rel="noopener">Solicitar tus datos</a>.</li>
      <li>Elige <b>Kindle</b>, pulsa <b>Enviar solicitud</b> y confírmalo desde el correo que te llega.</li>
      <li>En unos días (a veces semanas) Amazon te manda un enlace para descargar un archivo <b>.zip</b>.</li>
      <li>Pulsa <kbd>Traer mi biblioteca de Amazon Kindle</kbd> (en tu cuenta o en la bienvenida) y elige ese archivo sin descomprimirlo.</li>
      <li>Revisa la lista, cambia lo que quieras y pulsa <kbd>Guardar</kbd>.</li>
    </ol>
    <p class="tip">El archivo se lee en tu dispositivo y no se sube a ningún sitio. Los libros que ya tenías no se duplican.</p>`)}
  ${sec('add','Añadir libros',`<ul>
    <li><b>Buscar:</b> pestaña <kbd>Buscar</kbd>, escribe el título, el autor o el ISBN y pulsa <kbd>Añadir</kbd>.</li>
    <li><b>Escanear:</b> en <kbd>Buscar</kbd>, pulsa <kbd>Escanear el código de barras</kbd> y apunta a la contraportada. También puedes hacer una foto al código o escribir el ISBN.</li>
    <li><b>De un amigo:</b> en su perfil o en la actividad, pulsa <kbd>+ Quiero leer</kbd>.</li></ul>`)}
  ${sec('progress','Apuntar por dónde vas',`<ul>
    <li>En <kbd>Leyendo ahora</kbd>, pulsa <kbd>Apuntar avance</kbd>.</li>
    <li>Elige cómo quieres llevarlo: por <b>página</b>, por <b>porcentaje</b> o por <b>capítulo</b>. Cada libro recuerda su forma.</li>
    <li>Cada día que apuntas algo suma a tu <b>racha</b> de días seguidos leyendo.</li></ul>`)}
  ${sec('friends','Amigos',`<ul>
    <li>En la pestaña <kbd>Amigos</kbd>, busca por <b>@usuario</b> o por <b>correo completo</b> y pulsa <kbd>Enviar solicitud</kbd>.</li>
    <li>Solo tus amigos aceptados ven tu biblioteca, tus opiniones y tu actividad.</li>
    <li>Tu @usuario y tu foto se cambian desde tu cuenta (círculo de arriba a la derecha).</li></ul>`)}
  ${sec('covers','Una portada sale mal o no sale',`<ul>
    <li>Abre el libro y pulsa <kbd>Cambiar portada</kbd> (o <kbd>Buscar portada</kbd>): verás las que hay en Google Books, Apple Books y Open Library para elegir.</li>
    <li>Las que faltan se vuelven a buscar solas cada cierto tiempo.</li></ul>`)}
  ${sec('install','Instalarla en el móvil como una app',`<ul>
    <li><b>iPhone (Safari):</b> botón Compartir → <kbd>Añadir a pantalla de inicio</kbd>.</li>
    <li><b>Android (Chrome):</b> menú <kbd>⋮</kbd> → <kbd>Instalar aplicación</kbd> o <kbd>Añadir a pantalla de inicio</kbd>.</li></ul>`)}
  </div>`;
}
/* Apariencia: se guarda en este dispositivo (cada móvil u ordenador puede tener la suya) */
const THEME_KEY='marcapaginas.theme';
function getTheme(){try{const t=localStorage.getItem(THEME_KEY);return t==='light'||t==='dark'?t:'auto'}catch(e){return 'auto'}}
function applyTheme(t){
  if(t==='auto')delete document.documentElement.dataset.theme;else document.documentElement.dataset.theme=t;
  try{t==='auto'?localStorage.removeItem(THEME_KEY):localStorage.setItem(THEME_KEY,t)}catch(e){}
  const dark=t==='dark'||(t==='auto'&&matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content=dark?'#17110E':'#C2410C';
}
// Foco del teclado y de los lectores de pantalla: al abrir una ficha se lleva dentro; al cerrarla, vuelve a donde estaba
let sheetShown=null,lastFocus=null,openFrom=null;
function focusSheet(){
  if(document.activeElement&&$('#sheet').contains(document.activeElement))return;
  const t=$('#sheet h2')||$('#sheet .x');if(t){if(!t.hasAttribute('tabindex'))t.setAttribute('tabindex','-1');t.focus({preventScroll:true})}
}
function renderSheet(){
  const w=$('#sheet-wrap');
  if(openId!=='scan')stopScanner();
  if(!openId){if(!w.hidden&&lastFocus&&document.contains(lastFocus))lastFocus.focus({preventScroll:true});
    w.hidden=true;sheetShown=null;return}
  if(!sheetShown&&$('#sheet-wrap').hidden)lastFocus=document.activeElement;
  const isNew=sheetShown!==openId;sheetShown=openId;
  if(isNew)setTimeout(focusSheet,0);
  // El escáner no se repinta entero: borraría la imagen de la cámara
  if(openId==='scan'&&$('#scan-view')){$('#scan-status').innerHTML=scanStatusHTML();w.hidden=false;return}
  let html='';
  if(openId==='scan')html=sheetScan();
  else if(openId.startsWith('help'))html=sheetHelp(openId.split(':')[1]||'');
  else if(openId==='notif')html=sheetNotif();
  else if(openId==='account')html=sheetAccount();
  else if(openId.startsWith('p:'))html=sheetPerson(openId.slice(2));
  else if(openId.startsWith('c:'))html=sheetChat(openId.slice(2));
  else if(openId==='admin')html=sheetAdmin();
  else if(openId==='gplay')html=sheetGplay();
  else if(openId==='kindle')html=sheetKindle();
  else if(openId==='impprev')html=sheetImpPrev();
  else if(openId==='dupes')html=sheetDupes();
  else{const b=S&&S.books.find(x=>x.id===openId);if(b)html=sheetBook(b)}
  if(!html){openId=null;w.hidden=true;return}
  // Los avisos en tiempo real repintan la ficha: se conserva lo que el lector esté escribiendo
  const sh=$('#sheet'),sc=sh.scrollTop;
  const drafts=['rv','pg','chat-in'].map(id=>{const el=$('#'+id);return el&&el.dataset.book===openId&&el.dataset.dirty?{id,v:el.value,f:document.activeElement===el}:null}).filter(Boolean);
  sh.innerHTML=html;sh.scrollTop=sc;w.hidden=false;
  ['rv','pg','chat-in'].forEach(id=>{const el=$('#'+id);if(el)el.dataset.book=openId});
  const cl=$('#chat-list');if(cl)cl.scrollTop=cl.scrollHeight; // en el chat, siempre se ve lo último
  drafts.forEach(d=>{const el=$('#'+d.id);if(!el)return;el.value=d.v;el.dataset.dirty='1';if(d.f)el.focus()});
}
function renderTop(){
  renderBell();
  $('#profile-btn').innerHTML=mode==='cloud'?avatar(me.id):`<span class="av" style="--avc:#5B6E6A">?</span>`;
  const chip=$('#mode-chip');
  const label=mode==='local'?'Sin cuenta':S&&S.sample?'Libros de ejemplo':'';
  chip.textContent=label;chip.hidden=!label;
  $('#rail-foot').textContent=mode==='cloud'?`Beta privada · ${Object.keys(names).length} lectores`:'Sin cuenta · solo en este navegador';
}
function renderAll(){
  $('#loading').hidden=mode==='auth'||libReady;
  $('#auth').hidden=mode!=='auth'&&!recovering;
  if(recovering)$('#loading').hidden=true;
  $('#login').hidden=mode==='auth'||recovering||!libReady||!!S;
  $('#login-note').innerHTML=mode==='cloud'
    ?'Tus amigos de la beta verán lo que lees y podrán comentarlo.'
    :'<b>Sin cuenta.</b> Tus libros se guardarán solo en este navegador.';
  $('#apk-auth').innerHTML=apkHTML('btn ghost');
  $('#gplay-start').hidden=!GOOGLE_CLIENT_ID;
  // En el navegador de un Android, aviso en «Leyendo» (se puede cerrar)
  let apkGone=false;try{apkGone=localStorage.getItem(STORE+'.apkbanner')==='no'}catch(e){}
  $('#apk-banner').hidden=!(showApk()&&IS_ANDROID&&!apkGone);
  renderPushCta();
  if(S){renderReading();renderLibrary();renderSearch();renderStats()}
  if(mode==='cloud'||mode==='local'){renderFriends();renderTop()}
  renderSheet();
  if(S&&libReady)kickCovers();
}
function go(v){
  if(!['leyendo','biblioteca','amigos','mensajes','buscar','progreso'].includes(v))v='leyendo';
  view=v;document.querySelectorAll('.view').forEach(el=>el.hidden=el.id!=='v-'+v);
  document.querySelectorAll('[data-nav]').forEach(b=>b.setAttribute('aria-current',b.dataset.nav===v?'page':'false'));
  if(v==='amigos'){seenFeed=Date.now();try{localStorage.setItem(STORE+'.seen',seenFeed)}catch(e){};$('#dot').hidden=true}
  // No tocar la dirección mientras trae el enlace del correo (Supabase la lee para recuperar la contraseña)
  if(!/access_token|type=recovery|error_description/.test(location.hash)&&!/[?&]code=/.test(location.search))
    try{history.replaceState(null,'','#'+v)}catch(e){}
  window.scrollTo(0,0);
}

/* ---------- Acciones ---------- */
const logToday=()=>{const t=iso(TODAY);if(!S.log.includes(t))S.log.push(t)};
function setStatus(b,s){
  if(b.status===s)return;b.status=s;touch(b);
  if(s!=='dnf')b.dateDnf='';
  if(s==='read'){b.page=b.pages;b.dateRead=iso(TODAY);logToday();bookEv('finish',b);toast('¡Terminado! Ponle nota cuando quieras')}
  else{b.dateRead='';
    if(s==='reading'){bookEv('start',b);toast('Movido a Leyendo')}
    else if(s==='dnf'){b.dateDnf=iso(TODAY);bookEv('dnf',b);toast('Movido a No terminados')}
    else{bookEv('want',b);toast('Movido a Quiero leer')}}
}
// Al añadir un libro se abre su ficha para elegir formato (papel o electrónico) y lista
function addWant(src){
  if(!S)return;
  // Si ya lo tiene (otra edición, otro título con subtítulo…), no se duplica: se completa lo que falte y se abre su ficha
  const own=ownBook(src);
  if(own){LIBROS.merge(own,{...src,status:'want',page:0,rating:0,review:''});toast(`«${own.title}» ya está en tu biblioteca`);openId=own.id;armed=null;return commit()}
  const b=mk(src.title,src.author,src.pages,'want',{cover:src.cover||'',format:src.format||'',isbn:src.isbn||''});S.books.push(b);bookEv('want',b);
  toast(`«${src.title}» añadido a Quiero leer`);openId=b.id;armed=null;commit();
}
// Cada libro tiene como mucho una entrada «ha opinado sobre» en la actividad: se crea, se actualiza o se borra
async function publishReview(b){
  if(mode!=='cloud'||b.hidden)return;
  const {data:ev}=await sb.from('feed').select('id').eq('user_id',me.id).eq('type','review').eq('book_id',b.id).maybeSingle();
  const r=!b.review?(ev?await sb.from('feed').delete().eq('id',ev.id):{})
    :ev?await sb.from('feed').update({review:b.review,rating:b.rating||0}).eq('id',ev.id)
    :await sb.from('feed').insert({type:'review',book_id:b.id,title:b.title,author:b.author,cover:b.cover||null,rating:b.rating||0,review:b.review});
  if(r.error)toast('Tu opinión está guardada, pero no se ha podido mostrar en la actividad');
  scheduleReload();
}
// Ocultar un libro: pasa a la parte privada de la biblioteca y se borra su actividad del muro (empezado, terminado, opinión…)
async function setHidden(b,v){
  b.hidden=v||undefined;touch(b);commit();
  toast(v?'🔒 Oculto: tus amigos ya no ven este libro':'Ahora tus amigos pueden ver este libro');
  if(v&&mode==='cloud'){
    const {error}=await sb.from('feed').delete().eq('user_id',me.id).eq('book_id',b.id);
    if(error)toast('El libro está oculto, pero no se ha podido borrar su actividad del muro');
    scheduleReload();
  }
}
function startLib(lib,evType,extra){S=lib;save();if(evType)post({type:evType,...extra});openId=null;renderAll()}
async function toggleLike(id){
  const ev=feed.find(x=>x.id===id);if(!ev)return;const on=ev.likes.includes(me.id);
  ev.likes=on?ev.likes.filter(u=>u!==me.id):[...ev.likes,me.id];renderFriends();
  const {error}=on?await sb.from('likes').delete().match({event_id:id,user_id:me.id}):await sb.from('likes').insert({event_id:id});
  if(error){toast('No se ha podido guardar el me gusta');scheduleReload()}
}

// Pasar por encima de una porción o de la leyenda resalta esa lista y muestra su % en el centro
const dashHover=k=>{if(dashOn!==k&&S){dashOn=k;renderDash()}};
document.addEventListener('pointerover',e=>{const el=e.target.closest('#dash [data-shelfgo]');if(el)dashHover(el.dataset.shelfgo)});
document.addEventListener('pointerout',e=>{if(e.target.closest('#dash')&&!e.relatedTarget?.closest?.('#dash [data-shelfgo]'))dashHover(null)});
document.addEventListener('click',e=>{
  if(e.target.id==='sheet-wrap'){openId=null;armed=null;renderSheet();return}
  const sg=e.target.closest('[data-shelfgo]');
  if(sg&&S){shelf=sg.dataset.shelfgo;fmtFilter='all';rateFilter=false;dashOn=null;go('biblioteca');return renderLibrary()}
  const t=e.target.closest('button');if(!t)return;const d=t.dataset;
  if('rdclose' in d)return closeReader();
  if('rdprev' in d){if(rend)rend.prev();return}
  if('rdnext' in d){if(rend)rend.next();return}
  if(d.rdfont)return setReaderFont(+d.rdfont);
  if(d.authmode){setAuthMode(d.authmode);if(d.authmode==='reset')$('#a-email').focus();return}
  if(t.id==='offline-btn')return startLocal();
  if(d.help!==undefined){openFrom=openId==='account'?'account':null;openId='help'+(d.help?':'+d.help:'');armed=null;return renderSheet()}
  if('helpBack' in d){openId='account';return renderSheet()}
  if(d.nav)return go(d.nav);
  if(d.start)return startLib(d.start==='sample'?seed():emptyLib(),'join');
  if(t.id==='profile-btn'||t.id==='nick-cta-btn'){openId='account';armed=null;return renderSheet()}
  if(t.id==='bell-btn'){openId='notif';renderSheet();
    // Se marcan como vistos al abrirlos (se siguen viendo resaltados hasta cerrar)
    seenNotif=Date.now();try{localStorage.setItem(STORE+'.notif',seenNotif)}catch(e){}renderBell();return}
  if('year' in d)return openStory();
  if('stclose' in d)return closeStory();
  if('stprev' in d)return showSlide(story.i-1);
  if('stnext' in d)return showSlide(story.i+1);
  if('stpause' in d){story.paused=!story.paused;return storyPlay()}
  if('stagain' in d){story.paused=reduceMotion();return showSlide(0)}
  if('stshare' in d)return shareYear();
  if('stcopy' in d)return copyShare();
  if(d.person){openId='p:'+d.person;return renderSheet()}
  if(d.chat){openId='c:'+d.chat;armed=null;renderSheet();markChatRead();const i=$('#chat-in');if(i)i.focus();return}
  if('close' in d){openId=null;armed=null;return renderSheet()}
  if('logout' in d){openId=null;sb.auth.signOut();return}
  if('goauth' in d){openId=null;return showAuth()}
  if('pushfix' in d)return pushFix();
  if(d.hide!==undefined){const b=S&&S.books.find(x=>x.id===openId);if(b)setHidden(b,d.hide==='1');return}
  if('gplay' in d){if(!GOOGLE_CLIENT_ID)return importPlayBooks();if(!NATIVE)loadGis().catch(()=>{}); // se va cargando mientras se lee el aviso
    openId='gplay';armed=null;return renderSheet()}
  if('gplaygo' in d){openId=null;renderSheet();return importPlayBooks()}
  if('kindle' in d){if(kImp.step!=='busy')kImp={step:'intro',items:[],err:'',untitled:0,enrich:{done:0,total:0}};openId='kindle';armed=null;return renderSheet()}
  if(d.kall!==undefined){kImp.items.forEach(x=>{x.on=d.kall==='1'});return renderSheet()}
  if('dupes' in d){openId='dupes';armed=null;return renderSheet()}
  if('dupesgo' in d)return joinDupes();
  if('impgo' in d){if(impPrev){const p=impPrev;saveImport(p.src,p.res,p.count)}return}
  if('kgo' in d)return kindleSave();
  if('kcancel' in d){kImp={step:'intro',items:[],err:'',untitled:0,enrich:{done:0,total:0}};openId=null;return renderSheet()}
  if('updreload' in d)return location.reload();
  if('apkcheck' in d)return checkApk().then(()=>{apkChecked=true;if(!updApk)toast('Ya tienes la última versión');renderSheet()});
  if('pushno' in d){try{localStorage.setItem(STORE+'.pushcta','no')}catch(e){}renderPushCta();return toast('Puedes activarlas cuando quieras desde tu cuenta')}
  if('apkno' in d){try{localStorage.setItem(STORE+'.apkbanner','no')}catch(e){}$('#apk-banner').hidden=true;return}
  if(d.like)return toggleLike(d.like);
  if(d.cmt){openCmt=openCmt===d.cmt?null:d.cmt;renderFriends();const i=document.getElementById('cmt-'+d.cmt);if(i)i.focus();return}
  if(d.wantEv){const ev=feed.find(x=>x.id===d.wantEv);if(ev){const src=(libs[ev.user_id]?.books||[]).find(b=>b.id===ev.book_id);addWant({title:ev.title,author:ev.author,pages:src?.pages||0,cover:ev.cover})}return}
  if(d.copy){const [pid,bid]=d.copy.split('|');const b=(libs[pid]?.books||[]).find(x=>x.id===bid);if(b)addWant(b);return}
  if(!S)return;
  if(d.shelf){shelf=d.shelf;fmtFilter='all';return renderLibrary()}
  if(d.themeSet){applyTheme(d.themeSet);return renderSheet()}
  if(d.pgstep){const inp=$('#pg');if(inp){inp.value=Math.max(0,(+inp.value||0)+ +d.pgstep);inp.dispatchEvent(new Event('input',{bubbles:true}))}return}
  if('noavatar' in d)return removeAvatar();
  if('admin' in d){openId='admin';armed=null;adminEdit=null;adminUsers=null;return renderSheet()}
  if('admBack' in d){openId='account';armed=null;return renderSheet()}
  if(d.admEdit){adminEdit=d.admEdit;renderSheet();const i=$('#adm-mail');if(i){i.focus();i.select()}return}
  if('admCancel' in d){adminEdit=null;return renderSheet()}
  if(d.admReset)return adminCall({action:'reset',id:d.admReset},'Correo enviado: podrá elegir una contraseña nueva');
  if(d.admDel){if(armed!=='del:'+d.admDel){armed='del:'+d.admDel;return renderSheet()}
    armed=null;return adminCall({action:'delete',id:d.admDel},'Cuenta borrada')}
  if('pushon' in d)return pushOn();
  if('pushoff' in d)return pushOff();
  if('mailtoggle' in d)return mailToggle();
  if(d.export)return exportData(d.export);
  if('delacc' in d){armed='delacc';renderSheet();const i=$('#del-confirm');if(i)i.focus();return}
  if('delaccCancel' in d){armed=null;return renderSheet()}
  if('delaccGo' in d)return deleteAccount();
  if(d.freq)return friendAction('req',d.freq);
  if(d.facc)return friendAction('acc',d.facc);
  if(d.fdel)return friendAction('del',d.fdel);
  if(d.unfriend){if(armed!=='unfriend'){armed='unfriend';return renderSheet()}armed=null;openId=null;renderSheet();return friendAction('del',d.unfriend)}
  if('findcovers' in d){const b=S&&S.books.find(x=>x.id===openId);if(b)loadCoverChoices(b);return}
  if('closepick' in d){coverPick={id:null,state:'idle',list:[]};return renderSheet()}
  if(d.pickcover){const b=S.books.find(x=>x.id===openId),h=d.pickcover==='none'?null:coverPick.list[+d.pickcover];
    if(!b||(d.pickcover!=='none'&&!h))return;
    Object.assign(b,{cover:h?h.cover:'',cv:COVER_V,cvAt:Date.now(),coverManual:true});touch(b);
    coverPick={id:null,state:'idle',list:[]};toast(h?'Portada cambiada':'Ahora usa la portada de colores');return commit()}
  if('readbook' in d){const b=S.books.find(x=>x.id===openId);if(b)openBook(b);return}
  if('unfile' in d){if(armed!=='unfile'){armed='unfile';return renderSheet()}
    armed=null;const b=S.books.find(x=>x.id===openId);if(b)removeEbook(b);return}
  if('scan' in d)return openScanner();
  if('scanadd' in d){if(scanResult&&!scanResult.own)addWant(scanResult);return}
  if(d.fmt){fmtFilter=d.fmt;return renderLibrary()}
  if('unrated' in d){rateFilter=!rateFilter;return renderLibrary()}
  if(d.format){const b=S.books.find(x=>x.id===openId);b.format=b.format===d.format?'':d.format;touch(b);return commit()}
  if(d.open){openId=d.open;armed=null;renderSheet();
    if('focuspage' in d){const inp=$('#pg');if(inp){inp.focus();inp.select()}}return}
  if(d.plus){const b=S.books.find(x=>x.id===d.plus),m=b.progMode||'page',step=quickStep(b)[1];
    setProgress(b,(m==='pct'?pct(b):m==='chapter'?(b.chapter||0):b.page)+step,null);return commit()}
  if(d.progmode){const b=S.books.find(x=>x.id===openId);if(!b||b.progMode===d.progmode)return;
    // Al cambiar de modo se parte de lo que ya llevaba: el % de las páginas, o al revés
    if(d.progmode==='pct')b.pctManual=pct(b);
    const old=$('#pg');if(old)delete old.dataset.dirty; // el número escrito era del otro modo
    b.progMode=d.progmode;touch(b);commit();const inp=$('#pg');if(inp){inp.focus();inp.select()}return}
  if(d.add){const [title,author,pages]=CATALOG[+d.add];return addWant({title,author,pages})}
  if(d.ol){const b=olResults[+d.ol];if(b)addWant(b);return}
  if(d.status){const b=S.books.find(x=>x.id===openId);setStatus(b,d.status);return commit()}
  if(d.rate){const b=S.books.find(x=>x.id===openId);
    if(+d.rate===b.rating&&b.review){toast('Para quitar las estrellas, borra antes tu opinión');return}
    b.rating=+d.rate===b.rating?0:+d.rate;touch(b);
    toast(b.rating?`${'★'.repeat(b.rating)} Nota guardada`:'Nota quitada');
    if(mode==='cloud')sb.from('feed').update({rating:b.rating}).eq('user_id',me.id).eq('book_id',b.id).in('type',['finish','review']).then(()=>scheduleReload());
    return commit()}
  if('savereview' in d){const b=S.books.find(x=>x.id===openId),text=$('#rv').value.trim().slice(0,2000);
    if(!b.rating){toast('Pon primero las estrellas');return}
    if(!text){toast('Escribe tu opinión antes de publicarla');return}
    const isNew=!b.review;b.review=text;b.reviewDate=iso(TODAY);touch(b);publishReview(b);
    toast(isNew?'Opinión publicada':'Opinión actualizada');return commit()}
  if('delreview' in d){const b=S.books.find(x=>x.id===openId);b.review='';b.reviewDate='';touch(b);publishReview(b);
    toast('Opinión borrada');return commit()}
  if('remove' in d){if(armed!=='remove'){armed='remove';return renderSheet()}
    const b=S.books.find(x=>x.id===openId);S.books=S.books.filter(x=>x.id!==openId);
    if(b.file&&mode==='cloud')sb.storage.from('ebooks').remove([ebookPath(b)]).catch(()=>{});S.removed={...(S.removed||{}),[b.id]:Date.now()};openId=null;armed=null;toast(`«${b.title}» quitado`);return commit()}
  if('wipe' in d){if(armed!=='wipe'){armed='wipe';return renderSheet()}
    armed=null;openId=null;S=null;clearTimeout(saveT);dirty=false;
    if(mode==='cloud')Promise.all([sb.from('libraries').delete().eq('user_id',me.id),sb.from('private_books').delete().eq('user_id',me.id)])
      .then(rs=>{if(rs.some(r=>r.error))toast('No se ha podido borrar');scheduleReload()});
    else{try{localStorage.removeItem(STORE)}catch(e){}}
    return renderAll()}
  if(d.goal){S.goal=Math.max(1,S.goal+ +d.goal);S.goalT=Date.now();return commit()}
});
document.addEventListener('submit',async e=>{
  const f=e.target;
  if(f.matches('[data-coverurl]')){e.preventDefault();
    const b=S&&S.books.find(x=>x.id===openId);let url=$('#cover-url').value.trim();if(!b||!url)return;
    if(!/^https?:\/\/\S+$/i.test(url))return toast('Pega una dirección que empiece por https://');
    url=url.replace(/^http:/i,'https:'); // la app va por https: una imagen por http no se vería
    const btn=f.querySelector('button');btn.disabled=true;btn.textContent='Probando…';
    const ok=await imgOk(url);btn.disabled=false;btn.textContent='Usar';
    if(!ok)return toast('No se puede cargar esa imagen. Comprueba que es la dirección de la imagen (no de la página) o descárgala y súbela.');
    return setOwnCover(b,url,'Portada cambiada')}
  if(f.matches('[data-cform]')){e.preventDefault();
    const inp=f.querySelector('input'),text=inp.value.trim().slice(0,280);if(!text)return;inp.value='';
    const ev=feed.find(x=>x.id===f.dataset.cform);if(ev){ev.comments.push({user_id:me.id,text,created_at:new Date().toISOString()});renderFriends()}
    const {error}=await sb.from('comments').insert({event_id:f.dataset.cform,text});
    if(error)toast('No se ha podido enviar el comentario');scheduleReload();return}
  if(f.matches('[data-admbcast]')){e.preventDefault();
    const text=$('#adm-bc').value.trim().slice(0,140);if(!text)return toast('Escribe el texto del aviso');
    if(armed!=='bcast'){armed='bcast';const keep=text;renderSheet();$('#adm-bc').value=keep;return}
    armed=null;const btn=f.querySelector('button');btn.disabled=true;btn.textContent='Enviando…';
    const {data,error}=await sb.functions.invoke('notify',{body:{action:'broadcast',text}});
    let msg=data&&data.error;if(error&&!msg){try{msg=(await error.context.json()).error}catch(x){msg='No se ha podido enviar'}}
    renderSheet();
    return toast(msg||`Aviso enviado a ${data.pushed} ${data.pushed===1?'dispositivo':'dispositivos'} de ${data.people} ${data.people===1?'persona':'personas'}`)}
  if(f.matches('[data-admform]')){e.preventDefault();
    const email=$('#adm-mail').value.trim();if(!email)return;
    return adminCall({action:'set_email',id:f.dataset.admform,email},'Correo cambiado. Ya puede entrar con '+email)}
  if(f.matches('[data-chatform]')){e.preventDefault();
    const to=f.dataset.chatform,inp=$('#chat-in'),text=inp.value.trim().slice(0,1000);if(!text)return;
    msgs.push({id:'tmp'+Date.now(),sender:me.id,recipient:to,text,created_at:new Date().toISOString(),read_at:null});
    inp.value='';delete inp.dataset.dirty;renderSheet();$('#chat-in').focus();
    const {data:sent,error}=await sb.from('messages').insert({recipient:to,text}).select('id').single();
    if(error){console.error(error);toast('No se ha podido enviar. Solo puedes escribir a tus amigos.')}
    // Avisa a tu amigo: notificación en su móvil o, si no las tiene, un correo
    else sb.functions.invoke('notify',{body:{id:sent.id}}).catch(()=>{});
    scheduleReload();return}
  if(f.id==='name-form'){e.preventDefault();
    const name=$('#n-name').value.trim().slice(0,40);if(!name)return;
    const {error}=await sb.from('profiles').update({name}).eq('id',me.id);
    if(error)toast('No se ha podido guardar el nombre');else{names[me.id]=name;toast('Nombre guardado');renderAll()}return}
  if(f.matches('[data-nickform]')){e.preventDefault();
    const nick=f.querySelector('input').value.trim().replace(/^@/,'').toLowerCase();
    if(!/^[a-z0-9._]{3,20}$/.test(nick)){toast('Usa de 3 a 20 letras minúsculas, números, punto o guion bajo');return}
    const {error}=await sb.from('profiles').update({nick}).eq('id',me.id);
    if(error)toast(error.code==='23505'?`@${nick} ya está cogido, prueba con otro`:'No se ha podido guardar');
    else{nicks[me.id]=nick;toast(`Ahora eres @${nick}`);renderAll()}return}
  if(f.id==='page-form'){e.preventDefault();return savePage()}
  if(f.id==='auth-form'){e.preventDefault();await doAuth()}
  if(f.id==='isbn-form'){e.preventDefault();const isbn=isbnFrom($('#isbn-in').value);await stopScanner();
    if(!isbn){scanState='badisbn';return renderScanStatus()}handleIsbn(isbn)}
});
document.addEventListener('input',e=>{
  if(e.target.id==='q'&&S){searchOpenLibrary();return renderSearch()}
  if(e.target.id==='fq')return searchFriends();
  if(e.target.id==='rv'||e.target.id==='pg'||e.target.id==='chat-in')e.target.dataset.dirty='1'; // lo que se está escribiendo sobrevive a los repintados
  if((e.target.id==='pg'||e.target.id==='pg-total')&&$('#pgpct')){
    const b=S.books.find(x=>x.id===openId),v=+$('#pg').value||0,m=b.progMode||'page';
    $('#pgpct').textContent=m==='pct'?(b.pages?Math.round(clampPct(v)*b.pages/100):''):
      m==='chapter'?(+$('#pg-total').value?clampPct(v/+$('#pg-total').value*100):'–'):b.pages?clampPct(v/b.pages*100):0;
  }
});
// Guardar el avance escrito a mano (botón «Guardar avance» o la tecla de aceptar del teclado).
// Si el libro tiene páginas, los modos % y capítulo también calculan la página aproximada.
function setProgress(b,v,total){
  const m=b.progMode||'page';
  if(m==='pct'){b.pctManual=clampPct(v);if(b.pages)b.page=Math.round(b.pctManual*b.pages/100)}
  else if(m==='chapter'){if(total!=null)b.chapters=Math.max(0,Math.round(total))||0;
    b.chapter=Math.max(0,Math.round(v));if(b.chapters)b.chapter=Math.min(b.chapter,b.chapters);
    if(b.chapters&&b.pages)b.page=Math.round(b.chapter/b.chapters*b.pages)}
  else{b.page=Math.max(0,Math.round(v));if(b.pages)b.page=Math.min(b.page,b.pages)}
  touch(b);logToday();
  const done=m==='pct'?b.pctManual>=100:m==='chapter'?b.chapters&&b.chapter>=b.chapters:b.pages&&b.page>=b.pages;
  if(done)setStatus(b,'read');else toast(progText(b));
}
function savePage(){
  const b=S.books.find(x=>x.id===openId),inp=$('#pg');if(!b||!inp)return;
  const tot=$('#pg-total');delete inp.dataset.dirty;setProgress(b,+inp.value||0,tot?+tot.value||0:null);commit();
}
document.addEventListener('keydown',e=>{
  if(story){
    if(e.key==='Escape')closeStory();
    else if(e.key==='ArrowLeft')showSlide(story.i-1);
    else if(e.key==='ArrowRight')showSlide(story.i+1);
    else if(e.key==='Tab'){const f=[...$('#story').querySelectorAll('button')].filter(x=>!x.hidden&&x.offsetParent);
      const i=f.indexOf(document.activeElement);e.preventDefault();f[(i+(e.shiftKey?-1:1)+f.length)%f.length].focus()}
    return}
  if(rend||!$('#reader').hidden){
    if(e.key==='Escape')closeReader();
    else if(e.key==='ArrowLeft'&&rend)rend.prev();
    else if(e.key==='ArrowRight'&&rend)rend.next();
    return}
  if(e.key==='Escape'&&openId){openId=null;armed=null;renderSheet();return}
  // Con una ficha abierta, el tabulador da vueltas dentro de ella en vez de irse a la página de detrás
  if(e.key==='Tab'&&openId&&!$('#sheet-wrap').hidden){
    const f=[...$('#sheet').querySelectorAll('button,a[href],input,textarea,select,summary,label[for]')].filter(x=>!x.disabled&&x.offsetParent);
    if(!f.length)return;const first=f[0],last=f[f.length-1];
    if(e.shiftKey&&(document.activeElement===first||!$('#sheet').contains(document.activeElement))){e.preventDefault();last.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
  }
});

/* ---------- Importar el CSV de Goodreads ---------- */
function parseCSV(text){const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
    else if(c==='"')q=true;else if(c===','){row.push(f);f=''}else if(c==='\n'){row.push(f);rows.push(row);row=[];f=''}else if(c!=='\r')f+=c}
  if(f||row.length){row.push(f);rows.push(row)}return rows}
function importGoodreads(text){
  const rows=parseCSV(text.replace(/^﻿/,''));const h=rows[0]||[];const col=n=>h.indexOf(n);
  const iT=col('Title'),iA=col('Author'),iR=col('My Rating'),iP=col('Number of Pages'),iD=col('Date Read'),iS=col('Exclusive Shelf'),
    i13=col('ISBN13'),i10=col('ISBN'),iB=col('Binding'),iSh=col('Bookshelves'),iRv=col('My Review');
  // Goodreads guarda las reseñas con etiquetas HTML (<br/>, <i>…): se pasan a texto normal
  const plain=s=>String(s||'').replace(/<br\s*\/?>/gi,'\n').replace(/<[^>]+>/g,'').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').trim().slice(0,2000);
  if(iT<0||iA<0||iS<0)throw new Error('formato');
  const map={'read':'read','currently-reading':'reading'};
  // Formato según la encuadernación que guarda Goodreads (Kindle Edition, Paperback, Tapa blanda…)
  const fmtOf=s=>{s=norm(s||'');if(/kindle|ebook|e-book|nook|kobo|digital|electron/.test(s))return 'ebook';
    if(/paperback|hardcover|tapa|bolsillo|rustica|cartone|mass market|libro de bolsillo|board book/.test(s))return 'paper';return ''};
  // Estanterías propias de Goodreads que significan «dejado a medias»
  const isDnf=s=>/(^|[\s,])(dnf|did-not-finish|abandon|abandoned|abandonados?|no-terminados?|dejados?)([\s,]|$)/.test(norm(s||''));
  return rows.slice(1).filter(r=>r[iT]).map(r=>{
    let st=map[r[iS]]||'want';if(st!=='read'&&iSh>=0&&isDnf(r[iSh]))st='dnf';
    const p=parseInt(r[iP])||0,dr=(r[iD]||'').replace(/\//g,'-');
    const isbn=((i13>=0?r[i13]:'')||(i10>=0?r[i10]:'')||'').replace(/[^0-9X]/gi,'');
    return mk(r[iT],r[iA],p,st,{isbn,format:iB>=0?fmtOf(r[iB]):'',review:iRv>=0?plain(r[iRv]):'',rating:parseInt(r[iR])||0,page:st==='read'?p:0,
      dateRead:st==='read'&&/^\d{4}-\d{2}-\d{2}$/.test(dr)?dr:'',
      cover:isbn?`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`:''})});
}
// Todos los importadores (Goodreads, Google Play Libros, Kindle) acaban aquí: lo que llega se junta con la biblioteca
// sin duplicar nada (LIBROS.mergeAll). Si algún libro ya estaba, antes de guardar se enseña cuáles se juntan.
let impPrev=null;
const nb=(n,one,many)=>`${n} ${n===1?one:many}`;
function importBooks(src,books,ask=true){
  const had=S&&S.books.length&&!S.sample,res=LIBROS.mergeAll(had?S.books:[],books);
  if(ask&&res.joined.length){impPrev={src,res,count:books.length};openId='impprev';armed=null;return renderSheet()}
  saveImport(src,res,books.length);
}
function saveImport(src,res,count){
  impPrev=null;
  // Solo se avisa a los amigos si llega algo nuevo (si solo se han juntado libros, no hay nada que contar)
  startLib({...(S||{}),books:res.books,goal:S?S.goal:24,log:S?S.log:[],sample:false},res.added?'import':null,{count:res.added});
  $('#imp-err').hidden=true;
  toast(`${src}: ${nb(res.added,'libro nuevo','libros nuevos')}${res.joined.length?` y ${nb(res.joined.length,'ya estaba','ya estaban')} (sin duplicar)`:''}`);
}
function sheetImpPrev(){
  if(!impPrev)return '';const {src,res,count}=impPrev,j=res.joined;
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">Antes de guardar</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>
  <div class="stack-10">
    <p>De ${esc(src)} llegan <b>${count}</b> libros: <b>${res.added}</b> ${res.added===1?'nuevo':'nuevos'} y <b>${j.length}</b> que ya tenías.</p>
    <p class="muted small">Los que ya tenías <b>no se duplican</b>: se juntan con el tuyo, se completa lo que le falte (portada, ISBN, páginas…)
      y se queda el estado más avanzado y la fecha en que lo terminaste.</p>
    <details${j.length<=8?' open':''}><summary>Ver ${j.length===1?'el que se junta':`los ${j.length} que se juntan`}</summary>
      <ul class="res-list">${j.slice(0,300).map(([b,inc])=>`<li class="res"><div>${cover(b)}</div><div class="res-body"><b>${esc(b.title)}</b><span>${esc(b.author)}</span>
        <span>${inc.title!==b.title?`llega como «${esc(inc.title)}» · `:''}queda en ${LABEL[b.status]}</span></div></li>`).join('')}</ul></details>
    <button class="btn wide" data-impgo>Guardar</button><button class="btn ghost wide" data-close>Cancelar</button>
  </div>`;
}
/* ---------- Traer la biblioteca de Google Play Libros ----------
   Google pide permiso (solo lectura de «Google Libros») en su propia ventana; la contraseña nunca pasa por aquí.
   Se traen los libros de las estanterías (título, autor, portada, ISBN, páginas y en qué estantería están).
   Los archivos de los libros comprados no: llevan protección anticopia (DRM) y solo se leen con la app de Google. */
// Estanterías fijas de Google Libros → estado aquí. Las de recomendaciones e historial (6, 8, 9) no se traen.
const GP_SHELF={4:'read',3:'reading',2:'want',0:'want',1:'want',7:'want',5:'read'};
const GP_RANK={read:3,reading:2,want:1};
let gisLoading=null;
function loadGis(){
  if(window.google?.accounts?.oauth2)return Promise.resolve();
  return gisLoading||=new Promise((ok,ko)=>{const s=document.createElement('script');s.src='https://accounts.google.com/gsi/client';
    s.onload=ok;s.onerror=()=>{gisLoading=null;ko(new Error('No se ha podido cargar Google'))};document.head.append(s)});
}
// En la app nativa, Google no deja dar permiso dentro de la app: se abre su página en una pestaña del navegador
// y, al terminar, google-volver.html devuelve el permiso a la app (window.onNativeGoogle).
let gNative=null;
window.onNativeGoogle=frag=>{
  const p=new URLSearchParams(String(frag||'').replace(/^#/,'')),w=gNative;gNative=null;if(!w)return;
  if(p.get('state')!==w.state)return w.ko(new Error('estado'));
  p.get('access_token')?w.ok(p.get('access_token')):w.ko(new Error(p.get('error')==='access_denied'?'cerrada':p.get('error')||'error'));
};
function googleToken(){
  if(NATIVE)return new Promise((ok,ko)=>{
    const state=Math.random().toString(36).slice(2)+Date.now().toString(36);gNative={ok,ko,state};
    const q=new URLSearchParams({client_id:GOOGLE_CLIENT_ID,redirect_uri:location.origin+'/google-volver.html',response_type:'token',
      scope:'https://www.googleapis.com/auth/books',state,include_granted_scopes:'true'});
    NATIVE.openExternal('https://accounts.google.com/o/oauth2/v2/auth?'+q);
  });
  return new Promise(async(ok,ko)=>{
    try{await loadGis()}catch(e){return ko(e)}
    const tc=google.accounts.oauth2.initTokenClient({client_id:GOOGLE_CLIENT_ID,scope:'https://www.googleapis.com/auth/books',
      callback:r=>r.error?ko(new Error(r.error)):ok(r.access_token),
      error_callback:e=>ko(new Error(e?.type==='popup_closed'?'cerrada':e?.type||'error'))});
    tc.requestAccessToken();
  });
}
async function gpGet(path,token){
  const r=await fetch('https://www.googleapis.com/books/v1/'+path,{headers:{Authorization:'Bearer '+token}});
  if(!r.ok)throw new Error('google '+r.status);return r.json();
}
async function fetchPlayBooks(token){
  const shelves=(await gpGet('mylibrary/bookshelves',token)).items||[];
  const byId=new Map(),diag=[];window.__gpDiag=diag;
  for(const sh of shelves){
    // Estanterías propias del lector (id ≥ 1000) cuentan como «quiero leer»; recomendaciones e historial (6, 8, 9) no
    const st=GP_SHELF[sh.id]||(sh.id>=1000?'want':null);
    diag.push({id:sh.id,title:sh.title,count:sh.volumeCount,used:!!st});
    if(!st)continue;
    // Google no siempre dice cuántos libros hay en cada estantería: se leen páginas hasta que no lleguen más
    for(let start=0;start<2000;start+=40){
      const page=await gpGet(`mylibrary/bookshelves/${sh.id}/volumes?maxResults=40&startIndex=${start}`,token);
      for(const v of page.items||[]){
        const prev=byId.get(v.id);
        // Si un libro está en varias estanterías, gana la más avanzada (leído > leyendo > quiero leer)
        if(!prev||GP_RANK[st]>GP_RANK[prev.st])byId.set(v.id,{v,st,own:prev?.own||sh.id===7||sh.id===1||!!v.userInfo?.isPurchased});
        else if(sh.id===7||sh.id===1)prev.own=true;
      }
      diag[diag.length-1].got=(diag[diag.length-1].got||0)+(page.items||[]).length;
      if((page.items||[]).length<40)break;
    }
  }
  console.info('Google Play Libros, estanterías:',JSON.stringify(diag));
  return [...byId.values()].map(({v,st,own})=>{
    const i=v.volumeInfo||{},ids=i.industryIdentifiers||[];
    const isbn=((ids.find(x=>x.type==='ISBN_13')||ids.find(x=>x.type==='ISBN_10')||{}).identifier||'').replace(/[^0-9X]/gi,'');
    const img=(i.imageLinks?.thumbnail||i.imageLinks?.smallThumbnail||'').replace(/^http:/,'https:').replace(/&edge=curl/,'');
    const p=+i.pageCount||0,rating=+(v.userInfo?.review?.rating)||0;
    return mk(i.title||'',(i.authors||[]).join(', ')||'Autor desconocido',p,st,
      {isbn,cover:img||(isbn?`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`:''),format:own?'ebook':'',
       rating:st==='read'?rating:0,page:st==='read'?p:0,gbid:v.id});
  }).filter(b=>b.title&&b.title!=='undefined');
}
// Antes de abrir Google se explica su aviso de «app no verificada» (el permiso de Libros es «sensible»
// y la app no ha pasado la verificación de Google), para que nadie se asuste y se quede a medias.
/* Juntar libros repetidos que ya estaban en la biblioteca (de antes de evitar duplicados, o de varios dispositivos).
   Se enseñan primero y el lector decide; de cada grupo se queda uno (el que tiene archivo subido o el más avanzado)
   con todo lo que tuvieran los demás, y los otros se quitan como cualquier libro borrado (también en sus otros dispositivos). */
function sheetDupes(){
  const gs=S?LIBROS.dupGroups(S.books):[];
  const head=`<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">Libros repetidos</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>`;
  if(!gs.length)return `${head}<p>No hay libros repetidos en tu biblioteca. 🎉</p><button class="btn ghost wide" data-close>Cerrar</button>`;
  return `${head}<div class="stack-10">
    <p>Estos libros están más de una vez. Al juntarlos, de cada grupo queda <b>uno</b> con todo lo que tenían los demás
      (portada, ISBN, opinión, nota, progreso) y el estado más avanzado.</p>
    <ul class="res-list">${gs.map(g=>{const k=LIBROS.keeper(g),many=g.filter(b=>b.file).length>1;
      return `<li class="res"><div>${cover(k)}</div><div class="res-body"><b>${esc(k.title)}</b><span>${esc(k.author)}</span>
        <span>${many?'Tiene dos archivos subidos: no se junta (quita uno a mano)':`${g.length} veces: ${g.map(b=>`${LABEL[b.status]}${b.format==='paper'?' (papel)':b.format==='ebook'?' (electrónico)':''}`).join(', ')}`}</span></div></li>`}).join('')}</ul>
    <button class="btn wide" data-dupesgo>Juntar repetidos</button><button class="btn ghost wide" data-close>Ahora no</button></div>`;
}
function joinDupes(){
  const gone=new Set();let n=0;
  for(const g of LIBROS.dupGroups(S.books)){
    if(g.filter(b=>b.file).length>1)continue;
    const k=LIBROS.keeper(g);for(const b of g)if(b!==k){LIBROS.merge(k,b);gone.add(b.id)}n++;
  }
  const now=Date.now();S.books=S.books.filter(b=>!gone.has(b.id));S.removed={...(S.removed||{})};gone.forEach(id=>S.removed[id]=now);
  openId=null;toast(n?`${nb(n,'libro juntado','libros juntados')}: ya no salen repetidos`:'No había nada que juntar');commit();
}
function sheetGplay(){
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">Traer de Google Play Libros</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>
  <div class="stack-10">
    <p>Se abrirá Google para que le des permiso de <b>solo lectura</b> a tu biblioteca. Tu contraseña no pasa por Marcapaginapp.</p>
    <p>Puede que Google te diga <b>«Google no ha verificado esta aplicación»</b>. Es normal: Marcapaginapp es pequeñita y no ha pasado su revisión. Para seguir:</p>
    <ol class="stack-8" style="padding-left:1.3em;margin:0">
      <li>Pulsa <b>Configuración avanzada</b>.</li>
      <li>Pulsa <b>Ir a marcapaginapp.pages.dev (no seguro)</b>.</li>
      <li>Marca el permiso de tus libros y pulsa <b>Continuar</b>.</li>
    </ol>
    <p class="muted small">Solo se leen tus estanterías una vez, y el permiso se retira en cuanto terminan de llegar los libros.</p>
    <button class="btn wide" data-gplaygo>Continuar a Google</button>
    <button class="btn ghost wide" data-close>Ahora no</button>
  </div>`;
}
async function importPlayBooks(){
  if(!GOOGLE_CLIENT_ID)return toast('La importación de Google Play Libros aún no está activada');
  let token;
  try{token=await googleToken()}
  catch(e){return toast(e.message==='cerrada'?'Has cerrado la ventana de Google sin dar permiso':'No se ha podido conectar con Google. Inténtalo de nuevo.')}
  toast('Trayendo tu biblioteca de Google Play Libros…');
  try{
    const books=await fetchPlayBooks(token);
    // El permiso solo se usa una vez: se retira (también en la app nativa, donde no se carga la librería de Google)
    fetch('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:'token='+encodeURIComponent(token)}).catch(()=>{});
    if(!books.length)return toast('No hay libros en tu biblioteca de Google Play Libros');
    importBooks('Google Play Libros',books);
  }catch(e){console.error('Google Play Libros:',e);toast('No se ha podido leer tu biblioteca de Google. Inténtalo de nuevo.')}
}
$('#csv').addEventListener('change',e=>{
  const file=e.target.files[0];if(!file)return;const rd=new FileReader();
  rd.onload=()=>{try{const books=importGoodreads(String(rd.result));if(!books.length)throw new Error('vacío');
      importBooks('Goodreads',books)}
    catch(err){const m='Este archivo no parece la exportación de Goodreads. Usa el archivo goodreads_library_export.csv.';
      if(S)toast(m);else{$('#imp-err').textContent=m;$('#imp-err').hidden=false}}
    e.target.value=''};
  rd.readAsText(file);
});

/* ---------- Traer la biblioteca de Amazon Kindle (archivo «Solicitar tus datos») ----------
   Amazon no tiene API para leer la biblioteca Kindle: el lector pide a Amazon la copia de sus datos (RGPD)
   y sube aquí el ZIP (o los CSV/JSON de dentro). Se lee entero en el navegador; el archivo no se envía a ningún sitio.
   Amazon no publica el formato y cambia los nombres de carpetas y columnas según la región y la época,
   así que no se depende de rutas fijas: se mira cada CSV/JSON y se reconocen las columnas por su nombre.
   Lo que se sabe del formato (fuentes públicas, sin un archivo real a mano):
   - Digital.Content.Ownership/…json: un JSON por libro con el ASIN, el título («Product Name») y los derechos (fecha de compra).
   - Digital-Ordering…/Digital Items.csv: pedidos digitales con ASIN, título, fecha del pedido y tipo de producto.
   - Kindle.Devices.ReadingSession/…csv: sesiones de lectura (start_timestamp, end_timestamp, ASIN, content_type,
     total_reading_millis…). No trae títulos: se cruza por ASIN.
   - Kindle.ReadingInsights/…UserUniqueTitlesCompleted…: libros terminados y cuándo.
   - Kindle.UnifiedLibraryIndex/…AuthorName…: autor de cada ASIN.
   - whispersync.csv: posiciones de lectura (Annotation Type = kindle.last_read…) con fechas tipo «Thu Apr 14 05:17:55 UTC 2016».
   KINDLE-INICIO (este bloque no usa la página: lo prueba pruebas/kindle.html) */
const KINDLE=(()=>{
  const nk=s=>String(s??'').replace(/([a-z])([A-Z])/g,'$1 $2').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const set=a=>new Set(a.map(nk));
  // Nombres de columna (o de clave JSON) que se reconocen, ya normalizados: «ProductName» = «product name»
  const COL={
    asin:set(['ASIN','Asin','ASIN Id','Book ASIN','Content ASIN','Item ASIN','asin_id']),
    title:set(['Title','Product Name','Book Title','Product Title','Title Name','Display Title','Item Name','Nombre del producto','Título','Titulo']),
    author:set(['Author','Authors','Author Name','Author Names','Contributor','Contributors','Autor','Autores']),
    type:set(['Content Type','Resource Type','Product Group','Product Type','Digital Content Type','Item Type','Category','Product Line']),
    note:set(['Annotation Type']),
    done:set(['Completion Date','Date Completed','Completed Date','Completed At','Completion Timestamp','Finish Date','Finished Date','Date Finished']),
    last:set(['end_timestamp','End Timestamp','End Time','Last Read','Last Read Date','Last Reading Date','LastUpdatedDate','Customer modified date on device',
      'Last Accessed','Last Accessed Date','Last Opened','start_timestamp','Start Timestamp','Start Time','Creation Date','Date']),
    got:set(['Order Date','Purchase Date','Acquired Date','Acquisition Date','Acquired Time','Fulfilled Date','Purchased Date','Date Acquired','Order Day']),
    pct:set(['Percent Read','Percentage Read','Percent','Percentage','Progress','Reading Progress','Percent Complete','Percent Completed','Read Percentage']),
  };
  // Lo que no es un libro (apps, música, vídeo, audiolibros, documentos personales, periódicos…)
  const NOT_BOOK=/\b(app|apps|application|software|game|music|mp3|song|album|video|movie|tv|audible|audio|audiobook|pdoc|personal|document|newspaper|magazine|periodical|subscription|gift|alexa|skill)\b/;
  // Carpetas del archivo que no son de Kindle o que no se deben leer (pedidos de la tienda física, Audible, música…)
  const SKIP_PATH=/(^|[\/._ -])(retail|audible|music|video|prime ?video|alexa|appstore|kindle ?docs|personal ?doc|photos?|drive|advertising|payments?|address)/i;

  // CSV con comillas y el separador que traiga la cabecera (coma, punto y coma o tabulador)
  function csv(text){
    text=String(text).replace(/^﻿/,'');const head=text.split('\n',5).join('\n');
    const sep=[',',';','\t'].map(c=>[c,head.split(c).length]).sort((a,b)=>b[1]-a[1])[0][0];
    const rows=[];let row=[],f='',q=false;
    for(let i=0;i<text.length;i++){const c=text[i];
      if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
      else if(c==='"')q=true;else if(c===sep){row.push(f);f=''}else if(c==='\n'){row.push(f);rows.push(row);row=[];f=''}else if(c!=='\r')f+=c}
    if(f||row.length){row.push(f);rows.push(row)}return rows;
  }
  const MON={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12,ene:1,abr:4,ago:8,dic:12};
  const pad=n=>String(n).padStart(2,'0');
  // Fecha a «AAAA-MM-DD». Admite ISO, milisegundos, «Thu Apr 14 05:17:55 UTC 2016» y dd/mm/aaaa (o mm/dd si no cabe otra)
  function day(v,now=Date.now()){
    let s=String(v??'').trim(),y,m,d;if(!s||/^(n\/?a|null|none|-)$/i.test(s))return '';
    let r;
    if(/^\d{12,13}$/.test(s)){const t=new Date(+s);y=t.getUTCFullYear();m=t.getUTCMonth()+1;d=t.getUTCDate()}
    else if(/^\d{10}$/.test(s)&&+s>7e8){const t=new Date(s*1000);y=t.getUTCFullYear();m=t.getUTCMonth()+1;d=t.getUTCDate()}
    else if(r=s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/)){y=+r[1];m=+r[2];d=+r[3]}
    else if(r=s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4})/)){y=+r[3];let a=+r[1],b=+r[2];if(a<=12&&b>12)[a,b]=[b,a];d=a;m=b}
    else if(r=s.match(/^(?:[a-z]{3},? )?([a-z]{3})[a-z]* (\d{1,2})(?: [\d:]+)?(?: [a-z]{2,5})? (\d{4})$/i)){m=MON[r[1].toLowerCase()];d=+r[2];y=+r[3]}
    else if(r=s.match(/^(\d{1,2}) ([a-z]{3})[a-z]*\.? (\d{4})/i)){d=+r[1];m=MON[r[2].toLowerCase()];y=+r[3]}
    else{const t=Date.parse(s);if(isNaN(t))return '';const o=new Date(t);y=o.getUTCFullYear();m=o.getUTCMonth()+1;d=o.getUTCDate()}
    if(!m||m>12||!d||d>31||y<1995||y>new Date(now).getUTCFullYear()+1)return '';
    return `${y}-${pad(m)}-${pad(d)}`;
  }
  const isAsin=v=>/^(B0[0-9A-Z]{8}|[0-9]{9}[0-9X])$/.test(v);
  // Amazon añade a veces «(Spanish Edition)», «Edición Kindle»… y en algunos listados «Título eBook : Autor: Tienda Kindle»
  function cleanTitle(t){
    t=String(t||'').replace(/\s+/g,' ').trim();let author='';
    const m=t.match(/^(.+?)\s+(?:e-?book(?: kindle)?|kindle edition|edici[oó]n kindle)\s*:\s*([^:]+?)(?:\s*:\s*(?:kindle store|tienda kindle|boutique kindle|kindle-shop)\b.*)?$/i);
    if(m){t=m[1];author=m[2].trim()}
    t=t.replace(/\s*[\(\[](?:spanish|english|french|german|italian|portuguese|catalan) edition[\)\]]/ig,'')
      .replace(/\s*[\(\[]?(?:edici[oó]n kindle|kindle edition|ebook kindle)[\)\]]?\s*$/i,'').trim();
    return {title:t,author};
  }
  // Una fila (CSV) o un objeto (JSON) como lista de [nombre normalizado, valor]
  const pick=(pairs,cols)=>{for(const [k,v] of pairs)if(cols.has(k)&&String(v??'').trim())return String(v).trim();return ''};
  function fromPairs(pairs,path,acc){
    const asin=pick(pairs,COL.asin).toUpperCase().replace(/[^0-9A-Z]/g,'');if(!isAsin(asin))return;
    const type=nk(pick(pairs,COL.type)),note=nk(pick(pairs,COL.note));
    if(type&&NOT_BOOK.test(type)&&!/\bbook\b|ebook|kindle/.test(type.replace(/audio ?book/,'')))return;
    if(note&&!/^kindle/.test(note))return; // whispersync: solo lo de Kindle (no Audible)
    const raw=pick(pairs,COL.title),{title,author:a2}=cleanTitle(raw),author=pick(pairs,COL.author)||a2;
    const doneFile=/complet|finish/i.test(path);
    const done=day(pick(pairs,COL.done))||(doneFile?day(pick(pairs,COL.last))||day(pick(pairs,COL.got)):'');
    const last=doneFile?'':day(pick(pairs,COL.last)),got=day(pick(pairs,COL.got));
    let pct=parseFloat(String(pick(pairs,COL.pct)).replace(',','.').replace('%',''));
    if(!(pct>=0))pct=-1;else if(pct<=1&&/[.,]/.test(pick(pairs,COL.pct))&&!/%/.test(pick(pairs,COL.pct)))pct*=100;
    const r=acc.get(asin)||{asin,title:'',author:'',got:'',last:'',done:'',pct:-1,src:new Set()};
    if(title&&(!r.title||title.length<r.title.length))r.title=title; // el más corto suele ser el limpio
    if(author&&!r.author)r.author=author.replace(/\s*\(.*?\)\s*/g,' ').trim();
    if(got&&(!r.got||got<r.got))r.got=got;
    if(last&&last>r.last)r.last=last;
    if(done&&done>r.done)r.done=done;
    if(doneFile&&!r.done)r.done='?'; // está en la lista de terminados aunque no diga cuándo
    if(pct>r.pct)r.pct=Math.min(100,pct);
    r.src.add(path.split('/').pop());acc.set(asin,r);acc.hits=(acc.hits||0)+1;
  }
  // JSON: cada objeto con un único ASIN dentro (contando sus hijos) es un libro; si tiene varios, se baja un nivel
  function fromJSON(o,path,acc){
    const leaves=(n,out=[])=>{if(Array.isArray(n))n.forEach(x=>leaves(x,out));else if(n&&typeof n==='object')
      for(const [k,v] of Object.entries(n)){if(v&&typeof v==='object')leaves(v,out);else out.push([nk(k),v])}return out};
    const walk=n=>{
      if(Array.isArray(n))return n.forEach(walk);if(!n||typeof n!=='object')return;
      const ls=leaves(n),asins=new Set(ls.filter(([k,v])=>COL.asin.has(k)&&v).map(([,v])=>String(v).toUpperCase()));
      if(asins.size===1)fromPairs(ls,path,acc);else if(asins.size>1)Object.values(n).forEach(walk);
    };
    walk(o);
  }
  // files: [{path, text}]. Devuelve los libros (con título) y cuántos ASIN quedaron sin título
  function parse(files,now=Date.now()){
    const acc=new Map();let used=0;
    for(const {path,text} of files){
      if(SKIP_PATH.test(path))continue;const h0=acc.hits||0;
      try{
        if(/\.json$/i.test(path)||/^\s*[\[{]/.test(text.slice(0,50)))fromJSON(JSON.parse(text),path,acc);
        else{const rows=csv(text);if(rows.length<2)continue;
          // Algunos CSV traen líneas de título antes de la cabecera: se busca la primera fila con una columna ASIN
          const hi=rows.slice(0,5).findIndex(r=>r.some(h=>COL.asin.has(nk(h))));if(hi<0)continue;
          const head=rows[hi].map(nk);
          for(const row of rows.slice(hi+1))if(row.length>1)fromPairs(head.map((h,i)=>[h,row[i]]),path,acc);}
      }catch(e){continue}
      if((acc.hits||0)>h0)used++;
    }
    const recent=iso=>iso&&now-Date.parse(iso+'T12:00:00Z')<120*864e5;
    const all=[...acc.values()],books=[];let untitled=0;
    for(const r of all){
      if(!r.title){untitled++;continue}
      // Terminado (o casi al 100 %) → leído; leído en los últimos 4 meses → leyendo; el resto → quiero leer
      const status=r.done||r.pct>=97?'read':recent(r.last)?'reading':'want';
      books.push({asin:r.asin,title:r.title,author:r.author,status,dateRead:r.done&&r.done!=='?'?r.done:status==='read'?r.last:'',
        last:r.last,got:r.got,pct:r.pct,src:[...r.src]});
    }
    const ord={reading:0,read:1,want:2};
    books.sort((a,b)=>ord[a.status]-ord[b.status]||(b.dateRead||b.last||b.got).localeCompare(a.dateRead||a.last||a.got)||a.title.localeCompare(b.title));
    return {books,untitled,files:used};
  }
  return {parse,csv,day,cleanTitle};
})();
/* KINDLE-FIN */
// Estado de la importación de Kindle: paso (intro, leyendo, revisar), libros encontrados y cómo va el completar datos
let kImp={step:'intro',items:[],err:'',untitled:0,enrich:{done:0,total:0}};
const KST={read:'Leído',reading:'Leyendo',want:'Quiero leer'};
function loadJSZip(){return window.JSZip?Promise.resolve():new Promise((ok,ko)=>{const s=document.createElement('script');s.src=EPUB_LIBS[0];s.onload=ok;s.onerror=ko;document.head.append(s)})}
// Saca los CSV/JSON del ZIP de Amazon (que a veces trae otros ZIP dentro, uno por categoría) o de los archivos sueltos
async function kindleTexts(files){
  const out=[];
  const fromZip=async(data,base,depth)=>{
    await loadJSZip();const z=await JSZip.loadAsync(data);
    for(const e of Object.values(z.files)){
      if(e.dir)continue;const p=base+e.name;
      if(/\.zip$/i.test(p)&&depth<2){await fromZip(await e.async('arraybuffer'),p+'/',depth+1);continue}
      if(/\.(csv|json|txt)$/i.test(p)&&!/(^|\/)(__macosx|\.)/i.test(p))out.push({path:p,text:await e.async('string')});
    }
  };
  for(const f of files){
    if(/\.zip$/i.test(f.name))await fromZip(f,'',0);
    else out.push({path:f.name,text:await f.text()});
  }
  return out;
}
async function kindleRead(files){
  kImp={step:'busy',items:[],err:'',untitled:0,enrich:{done:0,total:0}};openId='kindle';renderSheet();
  try{
    const texts=await kindleTexts(files);
    const res=KINDLE.parse(texts);
    if(!res.books.length){
      kImp={...kImp,step:'intro',err:res.untitled?`El archivo tiene ${res.untitled} libros, pero sin título (solo el código de Amazon), así que no se pueden reconocer. Prueba con el ZIP completo de Amazon, no solo con un archivo de dentro.`
        :'No he encontrado libros de Kindle en este archivo. Elige el ZIP que te ha mandado Amazon tal cual, sin descomprimir.'};
      return renderSheet();
    }
    // Ya en la biblioteca (dup) o repetido dentro del propio archivo (rep, p. ej. dos ediciones): se juntan al guardar
    const mine=LIBROS.index(S&&!S.sample?S.books:[]),seen=LIBROS.index([]);
    kImp={...kImp,step:'review',untitled:res.untitled,items:res.books.map((b,i)=>{const d=mine.find(b),r=!d&&seen.find(b);seen.add(b);
      return {...b,i,dup:d?d.id:'',rep:r?r.title:'',on:true,author:b.author||(d?d.author:''),pages:0,isbn:'',cover:d&&d.cover||''}})};
    renderSheet();kindleEnrich();
  }catch(e){console.error('Kindle:',e);kImp={...kImp,step:'intro',err:'No se ha podido leer el archivo. Comprueba que es el ZIP de Amazon (o un CSV/JSON de dentro) y vuelve a probar.'};renderSheet()}
}
// Completa autor, páginas, ISBN y portada con la búsqueda de libros de siempre (Google Books → Open Library),
// de uno en uno para no pasar del límite de Google. Primero los que no tienen autor.
async function kindleEnrich(){
  const todo=kImp.items.filter(x=>!x.dup&&!x.rep),run=kImp,list=[...todo.filter(x=>!x.author),...todo.filter(x=>x.author).slice(0,80)];
  run.enrich={done:0,total:list.length};
  for(const it of list){
    if(kImp!==run||run.step!=='review')return;
    const t=cleanT(it.title),q=`intitle:${t}${it.author?` inauthor:${cleanT(it.author)}`:''}`;
    let hits=[];
    if(Date.now()>=googlePause){try{hits=await googleBooks(q,3)}catch(e){googlePause=Date.now()+(e.message==='403'?864e5:9e4)}}
    let h=hits.find(x=>sameBook(it,x.title,x.author));
    if(!h){hits=await openLibraryBooks(`title=${encodeURIComponent(t)}${it.author?`&author=${encodeURIComponent(cleanT(it.author))}`:''}`,3);h=hits.find(x=>sameBook(it,x.title,x.author))}
    if(h){if(!it.author&&h.author!=='Autor desconocido')it.author=h.author;it.pages=it.pages||h.pages||0;it.isbn=it.isbn||String(h.isbn||'').replace(/[^0-9X]/gi,'');it.cover=it.cover||h.cover||''}
    run.enrich.done++;kindleRow(it);
    await new Promise(r=>setTimeout(r,Date.now()<googlePause?300:1100));
  }
}
// Repinta solo una fila y el contador (no toda la ficha, para no mover lo que el lector está tocando)
function kindleRow(it){
  const li=$('#ki-'+it.i);if(li)li.outerHTML=kindleItemHTML(it);
  const p=$('#ki-prog');if(p)p.innerHTML=kindleProgHTML();
}
const kindleProgHTML=()=>{const e=kImp.enrich;return e.total&&e.done<e.total?`Buscando autores y portadas… ${e.done} de ${e.total}. Puedes guardar ya: las portadas que falten se buscan después.`:''};
function kindleItemHTML(it){
  const when=it.status==='read'&&it.dateRead?`terminado el ${fmtDate(it.dateRead)}`:it.last?`leído por última vez el ${fmtDate(it.last)}`:it.got?`conseguido el ${fmtDate(it.got)}`:'';
  const pct=it.pct>0&&it.pct<100?` · ${Math.round(it.pct)} %`:'';
  return `<li class="res ki${it.on?'':' off'}" id="ki-${it.i}"><input type="checkbox" id="kc-${it.i}" data-kon="${it.i}"${it.on?' checked':''} aria-label="Traer «${esc(it.title)}»">
    <label for="kc-${it.i}" class="ki-cv">${cover({title:it.title,author:it.author,cover:it.cover})}</label>
    <label for="kc-${it.i}" class="res-body"><b>${esc(it.title)}</b><span>${esc(it.author||'Autor desconocido')}</span>
      <span>${it.dup?'<em>Ya lo tienes: se junta con el tuyo, sin duplicarse</em>':it.rep?'<em>Repetido en el archivo: se guarda una sola vez</em>':esc(when+pct)}</span></label>
    <select data-kst="${it.i}" aria-label="Estado de «${esc(it.title)}»">${Object.entries(KST).map(([k,l])=>`<option value="${k}"${k===it.status?' selected':''}>${l}</option>`).join('')}</select></li>`;
}
function sheetKindle(){
  const head=t=>`<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2 tabindex="-1">${t}</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>`;
  const indep='<p class="note">Marcapaginapp es un proyecto independiente y no tiene ninguna relación con Amazon. Kindle es una marca de Amazon.</p>';
  if(kImp.step==='busy')return `${head('Traer de Amazon Kindle')}<p>Leyendo el archivo de Amazon en tu dispositivo…</p><p class="muted small">Puede tardar un poco si tienes muchos libros.</p>`;
  if(kImp.step==='review'){
    const its=kImp.items,n=its.filter(x=>x.on).length,dups=its.filter(x=>x.dup).length,reps=its.filter(x=>x.rep).length;
    return `${head('Revisa tus libros de Kindle')}<div class="stack-10">
      <p class="muted small">He encontrado <b>${its.length}</b> libros${dups?`; <b>${dups}</b> ya estaban en tu biblioteca y se juntan con los tuyos, sin duplicarse`:''}${reps?`; ${reps} salen repetidos en el archivo y se guardan una sola vez`:''}.
        Elige cuáles traer y en qué lista va cada uno.${kImp.untitled===1?' Otro no traía título y no se puede reconocer.':kImp.untitled?` Otros ${kImp.untitled} no traían título y no se pueden reconocer.`:''}</p>
      <p class="muted small" id="ki-prog" aria-live="polite">${kindleProgHTML()}</p>
      <div class="row"><button class="btn ghost" data-kall="1">Marcar todos</button><button class="btn ghost" data-kall="0">Ninguno</button></div>
      <ul class="res-list ki-list">${its.map(kindleItemHTML).join('')}</ul>
      <div class="ki-save"><button class="btn wide" data-kgo${n?'':' disabled'}>${n?`Guardar ${n} ${n===1?'libro':'libros'}`:'Marca algún libro'}</button>
      <button class="btn link" data-kcancel>Cancelar</button></div>${indep}</div>`;
  }
  return `${head('Traer de Amazon Kindle')}<div class="stack-10">
    <p>Amazon no deja que otras apps lean tu biblioteca Kindle, pero te da una copia de tus datos si se la pides. Con ese archivo traemos tus libros.</p>
    ${kImp.err?`<p class="err" role="alert">${esc(kImp.err)}</p>`:''}
    <details${kImp.err?'':' open'}><summary><b>Cómo pedirle el archivo a Amazon</b></summary><ol class="stack-8" style="padding-left:1.3em">
      <li>Entra en Amazon desde el navegador (mejor en el ordenador) e inicia sesión.</li>
      <li>Abre <a href="https://www.amazon.es/hz/privacy-central/data-requests/preview.html" target="_blank" rel="noopener">Solicitar tus datos</a>
        (en tu cuenta de Amazon, apartado de privacidad). Si compras en otra tienda, como amazon.com, usa esa.</li>
      <li>En la lista, elige <b>Kindle</b> y pulsa <b>Enviar solicitud</b>.</li>
      <li>Confirma con el enlace que te manda Amazon por correo.</li>
      <li>Amazon tarda unos días (a veces varias semanas). Cuando esté, te escribe con un enlace para descargar un archivo <b>.zip</b>.</li>
      <li>Vuelve aquí y elige ese archivo tal cual, sin descomprimir.</li></ol></details>
    <p class="tip">El archivo se lee aquí mismo, en tu dispositivo: no se sube a ningún sitio. Solo se guardan los libros que elijas, con su título, autor y estado.</p>
    <label class="btn wide" for="kindle-file">Elegir el archivo de Amazon</label>
    <p class="muted small">También vale con los archivos .csv o .json que hay dentro del ZIP.</p>${indep}</div>`;
}
function kindleSave(){
  const sel=kImp.items.filter(x=>x.on);if(!sel.length)return;
  const books=sel.map(it=>{const p=it.pages||0;return mk(it.title,it.author||'Autor desconocido',p,it.status,{asin:it.asin,isbn:it.isbn,format:'ebook',
    cover:it.cover||(it.isbn?`https://covers.openlibrary.org/b/isbn/${it.isbn}-M.jpg?default=false`:''),
    dateRead:it.status==='read'?it.dateRead:'',page:it.status==='read'?p:0})});
  kImp={step:'intro',items:[],err:'',untitled:0,enrich:{done:0,total:0}};
  importBooks('Kindle',books,false); // la revisión de Kindle ya enseña cuáles se juntan
}
$('#kindle-file').addEventListener('change',e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)kindleRead(fs)});
// Marcar/desmarcar y cambiar de lista en la revisión, sin repintar toda la ficha
document.addEventListener('change',e=>{
  const t=e.target,d=t.dataset||{};if(openId!=='kindle'||kImp.step!=='review')return;
  const it=kImp.items[d.kon??d.kst];if(!it)return;
  if(d.kon!==undefined){it.on=t.checked;t.closest('li').classList.toggle('off',!it.on)}
  if(d.kst!==undefined)it.status=t.value;
  kindleSaveBtn();
});
function kindleSaveBtn(){const n=kImp.items.filter(x=>x.on).length,b=$('[data-kgo]');if(!b)return;
  b.disabled=!n;b.textContent=n?`Guardar ${n} ${n===1?'libro':'libros'}`:'Marca algún libro'}

/* ---------- Mensajes privados entre amigos (solo texto) ----------
   La base de datos solo deja escribir a amigos aceptados y cada mensaje lo ven solo los dos. */
let msgs=[],msgsReady=false;
const unreadFrom=id=>msgs.filter(m=>m.sender===id&&m.recipient===me.id&&!m.read_at).length;
const unreadAll=()=>me?msgs.filter(m=>m.recipient===me.id&&!m.read_at).length:0;
function msgTime(s){const d=new Date(s),hm=d.toLocaleTimeString('es-ES',{hour:'2-digit',minute:'2-digit'});
  return d.toDateString()===new Date().toDateString()?hm:d.toLocaleDateString('es-ES',{day:'numeric',month:'short'})+' · '+hm}
function sheetChat(id){
  const f=relation(id);if(!me||!f||f.status!=='accepted')return '';
  const conv=msgs.filter(m=>(m.sender===id&&m.recipient===me.id)||(m.sender===me.id&&m.recipient===id));
  return `<div class="grab"></div><div class="sh-person">${avatar(id)}<div class="stack-8"><h2>${esc(nameOf(id))}</h2><p class="muted small">Solo lo veis vosotros dos</p></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <ol class="chat" id="chat-list" aria-label="Mensajes">${conv.length?conv.map(m=>`<li class="${m.sender===me.id?'mine':''}"><p>${esc(m.text)}</p><time class="small">${msgTime(m.created_at)}</time></li>`).join('')
      :'<li class="chat-empty muted small">Aún no os habéis escrito. ¡Empieza tú!</li>'}</ol>
    <form class="chat-form" data-chatform="${esc(id)}"><label for="chat-in" class="sr">Tu mensaje</label><input id="chat-in" maxlength="1000" autocomplete="off" enterkeyhint="send" placeholder="Escribe un mensaje…"><button class="btn">Enviar</button></form>`;
}
// Apartado «Mensajes»: una conversación por amigo, la más reciente arriba
function renderMessages(){
  const box=$('#msg-list'),n=unreadAll(),badge=$('#msg-n');
  badge.textContent=n>9?'9+':n;badge.hidden=!n;
  if(mode!=='cloud'){box.innerHTML='<div class="empty">Los mensajes con tus amigos aparecen aquí cuando entras con tu cuenta.</div>';return}
  const last={};msgs.forEach(m=>{const o=m.sender===me.id?m.recipient:m.sender;last[o]=m});
  const ids=friendIds().sort((a,b)=>String(last[b]?.created_at||'').localeCompare(String(last[a]?.created_at||'')));
  if(!ids.length){box.innerHTML='<div class="empty">Cuando tengas amigos podrás escribirles aquí. Búscalos en <button class="btn link inline" data-nav="amigos">Amigos</button>.</div>';return}
  box.innerHTML=ids.map(id=>{const m=last[id],u=unreadFrom(id);
    return `<button class="pcard" data-chat="${esc(id)}" aria-label="Chat con ${esc(nameOf(id))}${u?`, ${u} sin leer`:''}">${avatar(id)}<div class="p-body"><b>${esc(nameOf(id))}</b>
      <span class="msg-snip${u?' unread':''}">${m?(m.sender===me.id?'Tú: ':'')+esc(m.text):'Aún no os habéis escrito'}</span></div>
      <div class="msg-side">${m?`<span>${msgTime(m.created_at)}</span>`:''}${u?`<span class="msg-n num">${u}</span>`:''}</div></button>`}).join('');
}
/* Avisos de mensajes nuevos con la app cerrada. Dos caminos según dónde se use Marcapaginapp:
   - App nativa de Android: notificaciones de la propia app por Firebase (el dispositivo se guarda como «fcm:<código>»).
   - Web (y app instalada desde el navegador): Web Push del navegador.
   Si alguien no tiene ninguno activo, le llega un correo. Los envía la función «notify» de Supabase. */
let pushState='?',mailOn=true,pushSilent=false;
const pushCapable=()=>!!NATIVE||('serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window);
const isIOS=()=>/iPhone|iPad|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
// Permiso del sistema: 'granted' | 'denied' | 'default' (aún sin preguntar)
const pushPerm=()=>{try{return NATIVE?NATIVE.pushState():Notification.permission}catch(e){return 'default'}};
const lsGet=k=>{try{return localStorage.getItem(STORE+'.'+k)}catch(e){return null}};
const lsSet=(k,v)=>{try{v==null?localStorage.removeItem(STORE+'.'+k):localStorage.setItem(STORE+'.'+k,v)}catch(e){}};
async function refreshPush(){
  if(!pushCapable())pushState='unsupported';
  else if(pushPerm()==='denied')pushState='denied';
  else if(NATIVE)pushState=pushPerm()==='granted'&&lsGet('fcm')&&lsGet('pushoff')!=='1'?'on':'off';
  else{try{const reg=await navigator.serviceWorker.ready;pushState=await reg.pushManager.getSubscription()?'on':'off'}catch(e){pushState='off'}}
  if(openId==='account')renderSheet();
  renderPushCta();
}
// Al entrar: si ya hay permiso, el dispositivo se apunta solo (salvo que lo hayas desactivado aquí a propósito).
// Si ya estaba apuntado, se vuelve a guardar a nombre de quien ha entrado (por si en el dispositivo había otra cuenta).
async function autoPush(){
  if(mode!=='cloud'||!pushCapable())return refreshPush();
  if(lsGet('pushoff')==='1')return refreshPush();
  const perm=pushPerm();
  if(perm==='granted')return pushOn(true);
  // Dentro de la app, la primera vez se pide el permiso directamente: sale el aviso del sistema.
  // Solo una vez por dispositivo; si se dice que no, queda el botón de Mensajes y de la cuenta.
  if(IN_APP&&perm==='default'&&lsGet('pushasked')!=='1'){lsSet('pushasked','1');return pushOn()}
  refreshPush();
}
// Al tocar «Notificaciones desactivadas»: en la app nativa se abren sus ajustes de notificaciones de Android;
// en la web se vuelve a pedir el permiso y, si no se puede, se explica cómo hacerlo.
async function pushFix(){
  if(NATIVE){NATIVE.openNotificationSettings();return}
  try{if(await Notification.requestPermission()==='granted')return pushOn()}catch(e){}
  if(IS_TWA&&IS_ANDROID){
    location.href=`intent:#Intent;action=android.settings.APP_NOTIFICATION_SETTINGS;S.android.provider.extra.APP_PACKAGE=${APK_PACKAGE};S.browser_fallback_url=${encodeURIComponent(location.href)};end`;
    return}
  toast('Sigue los pasos del aviso para activarlas');
}
// Al volver a la app (por ejemplo, desde los ajustes de Android) se comprueba si ya hay permiso
const onBack=()=>{if(mode==='cloud'&&me&&pushCapable()&&pushState!=='on')autoPush()};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)onBack()});
window.onNativeResume=onBack;
// Cómo desbloquear las notificaciones: en la app de Android es en los ajustes del móvil; en la web, en los del navegador
const pushBlockedHelp=()=>IN_APP&&IS_ANDROID
  ?'Están desactivadas para la app. Para activarlas: <b>Ajustes del móvil → Aplicaciones → Marcapaginapp → Notificaciones</b> y activa «Permitir notificaciones».'
  :IN_APP?'Están desactivadas. Actívalas en los ajustes del móvil, en Notificaciones → Marcapaginapp, y vuelve a abrir la app.'
  :'Has bloqueado las notificaciones de esta web. Para activarlas, toca el candado junto a la dirección (marcapaginapp.pages.dev) → Permisos → Notificaciones → Permitir, y recarga la página.';
// Aviso para activar las notificaciones, en «Mensajes» (y en «Leyendo» dentro de la app). Se puede cerrar.
function renderPushCta(){
  const gone=lsGet('pushcta')==='no';
  const can=mode==='cloud'&&!!me&&pushCapable()&&!gone;
  const html=can&&pushState==='off'&&pushPerm()!=='denied'?`<div class="apk-banner"><button class="cta-main" data-pushon><span aria-hidden="true">🔔</span><span><b>Activa las notificaciones</b>
    <small>Para enterarte al momento cuando un amigo te escriba, aunque tengas la app cerrada.</small></span></button><button class="x" data-pushno aria-label="Ahora no">✕</button></div>`
    // Bloqueadas: dentro de la app se explica cómo activarlas (en la web solo en «Mensajes» y la cuenta)
    :can&&pushState==='denied'&&IN_APP?`<div class="apk-banner"><button class="cta-main" data-pushfix><span aria-hidden="true">🔕</span><span><b>Notificaciones desactivadas · Toca para activarlas</b>
    <small>${NATIVE?'Se abrirán los ajustes de notificaciones de la app: activa «Permitir notificaciones» y vuelve.':'Si no se abre nada: '+pushBlockedHelp()}</small></span></button><button class="x" data-pushno aria-label="Ahora no">✕</button></div>`:'';
  const m=$('#push-cta-m'),l=$('#push-cta-l');
  if(m)m.innerHTML=html;if(l)l.innerHTML=IN_APP||IS_ANDROID?html:'';
}
function noticesHTML(){
  if(pushState==='?')refreshPush();
  const push=pushState==='on'?`<p class="small">✅ Las notificaciones están activadas en este dispositivo.</p><button class="btn link" data-pushoff>Desactivarlas aquí</button>`
    :pushState==='denied'?`<p class="muted small">${pushBlockedHelp()}</p>${NATIVE?'<button class="btn ghost wide" data-pushfix>Abrir los ajustes de notificaciones</button>':''}`
    :pushState==='unsupported'?`<p class="muted small">${isIOS()?'En iPhone, las notificaciones solo funcionan con la app añadida a la pantalla de inicio: en Safari pulsa Compartir → «Añadir a pantalla de inicio» y abre Marcapaginapp desde ese icono.':'Este navegador no permite notificaciones.'}</p>`
    :`<button class="btn ghost wide" data-pushon>🔔 Activar notificaciones en este dispositivo</button>`;
  return `<section class="stack-8"><b>Avisos de mensajes</b>
    <p class="muted small">Para enterarte cuando un amigo te escribe y no tienes la app abierta.</p>${push}
    <button class="btn ghost wide" data-mailtoggle aria-pressed="${mailOn}">${mailOn?'✉️ Correo de aviso: activado':'✉️ Correo de aviso: desactivado'}</button>
    <p class="muted small">El correo solo llega si no tienes notificaciones activas en ningún dispositivo, y solo con el primer mensaje sin leer de cada amigo.</p></section>`;
}
const b64uToBytes=s=>{s=s.replace(/-/g,'+').replace(/_/g,'/');const b=atob(s+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))};
// App nativa: guarda (o renueva) el código de este dispositivo de Firebase
async function saveFcm(token,silent){
  const old=lsGet('fcm');
  const r=await sb.from('push_subs').upsert({endpoint:'fcm:'+token,user_id:me.id,p256dh:null,auth:null});
  if(r.error)throw r.error;
  if(old&&old!==token)await sb.from('push_subs').delete().eq('endpoint','fcm:'+old);
  lsSet('fcm',token);lsSet('pushoff',null);
  if(!silent)toast('Notificaciones activadas en este dispositivo');
}
// La app nativa responde aquí cuando se le piden los avisos: estado del permiso y código de Firebase
window.onNativePush=async(state,token)=>{
  const silent=pushSilent;pushSilent=false;
  try{
    if(state!=='granted'){if(!silent)toast(state==='denied'?'Notificaciones desactivadas en los ajustes del móvil':'Sin permiso no se pueden enviar notificaciones')}
    else if(!token){if(!silent)toast('Las notificaciones aún no están listas en la app. Inténtalo en un rato.')}
    else if(mode==='cloud'&&me)await saveFcm(token,silent);
  }catch(e){console.error('Notificaciones:',e);if(!silent)toast('No se han podido activar las notificaciones')}
  refreshPush();
};
// Firebase cambia a veces el código del dispositivo: se actualiza sin decir nada
window.onNativePushToken=token=>{if(mode==='cloud'&&me&&lsGet('fcm')&&lsGet('pushoff')!=='1')saveFcm(token,true).catch(()=>{})};
async function pushOn(silent=false){
  if(!silent)lsSet('pushoff',null);
  if(NATIVE){pushSilent=silent;NATIVE.requestPush();return}
  try{
    if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted'){
      await refreshPush();return silent?0:toast('Sin permiso no se pueden enviar notificaciones')}
    const reg=await navigator.serviceWorker.ready;
    let sub=await reg.pushManager.getSubscription();
    if(!sub){
      const {data,error}=await sb.functions.invoke('notify',{body:{action:'key'}});if(error||!data?.key)throw error||new Error('sin clave');
      sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64uToBytes(data.key)});
    }
    const j=sub.toJSON();
    const r=await sb.from('push_subs').upsert({endpoint:j.endpoint,user_id:me.id,p256dh:j.keys?.p256dh,auth:j.keys?.auth});
    if(r.error)throw r.error;
    if(!silent)toast('Notificaciones activadas en este dispositivo');
  }catch(e){console.error('Notificaciones:',e);if(!silent)toast('No se han podido activar las notificaciones')}
  refreshPush();
}
// Desactivar aquí: se borra este dispositivo y se recuerda para no volver a apuntarlo solo al entrar
async function pushOff(){
  lsSet('pushoff','1');
  try{
    if(NATIVE){const t=lsGet('fcm');if(t)await sb.from('push_subs').delete().eq('endpoint','fcm:'+t)}
    else{const reg=await navigator.serviceWorker.ready,sub=await reg.pushManager.getSubscription();
      if(sub){await sb.from('push_subs').delete().eq('endpoint',sub.endpoint);await sub.unsubscribe()}}
    toast('Notificaciones desactivadas aquí')}catch(e){toast('No se han podido desactivar')}
  refreshPush();
}
// Botón «atrás» de Android en la app nativa: cierra lo que haya abierto; si no hay nada, vuelve a «Leyendo»; si ya estás ahí, sale
window.MarcapaginappBack=()=>{
  if(story){closeStory();return true}
  if(!$('#reader').hidden){closeReader();return true}
  if(openId){openId=null;armed=null;renderSheet();return true}
  if(view!=='leyendo'){go('leyendo');return true}
  return false;
};
async function mailToggle(){
  const v=!mailOn;const {error}=await sb.from('profiles').update({notify_email:v}).eq('id',me.id);
  if(error)return toast('No se ha podido guardar');mailOn=v;toast(v?'Te avisaremos por correo':'Ya no te enviaremos correos de aviso');renderSheet();
}
/* ---------- Panel de administración (solo para quien esté en la tabla «admins») ----------
   Lo hace la función «admin» de Supabase, que vuelve a comprobar que eres administrador. */
let isAdmin=false,adminUsers=null,adminEdit=null,adminBusy=false;
async function adminCall(body,okMsg){
  if(adminBusy)return;adminBusy=true;
  const {data,error}=await sb.functions.invoke('admin',{body});adminBusy=false;
  let msg=data&&data.error;
  if(error&&!msg){try{msg=(await error.context.json()).error}catch(e){msg='No se ha podido completar'}}
  if(msg){toast(msg);return null}
  if(body.action==='list'){adminUsers=data.users;renderSheet();return data}
  toast(okMsg);adminEdit=null;adminUsers=null;renderSheet();return data;
}
function sheetAdmin(){
  if(!isAdmin)return '';
  if(!adminUsers&&!adminBusy)setTimeout(()=>adminCall({action:'list'}),0);
  const day=s=>s?new Date(s).toLocaleDateString('es-ES',{day:'numeric',month:'short'}):'nunca';
  const list=adminUsers?adminUsers.map(u=>`<li class="adm-user stack-8">
      <p><b>${esc(u.name||'Sin nombre')}</b>${u.nick?` <span class="muted">@${esc(u.nick)}</span>`:''}${u.me?' <span class="status-chip">Tú</span>':''}<br>
      <span class="small">${esc(u.email||'')}</span><br>
      <span class="muted small num">Alta ${day(u.created_at)} · Último acceso ${day(u.last_sign_in_at)} · ${u.books} libros</span></p>
      ${adminEdit===u.id?`<form class="name-edit" data-admform="${esc(u.id)}"><label for="adm-mail" class="sr">Correo nuevo</label><input id="adm-mail" type="email" value="${esc(u.email||'')}" autocomplete="off" autocapitalize="none"><button class="btn">Guardar</button></form>
        <button class="btn link" data-adm-cancel>Cancelar</button>`
      :`<div class="row wrap"><button class="btn ghost" data-adm-edit="${esc(u.id)}">Cambiar correo</button>
        <button class="btn ghost" data-adm-reset="${esc(u.id)}">Enviar correo de nueva contraseña</button>
        ${u.me?'':`<button class="btn danger" data-adm-del="${esc(u.id)}">${armed==='del:'+u.id?'Pulsa otra vez: se borra todo':'Borrar cuenta'}</button>`}</div>`}</li>`).join('')
    :'<li class="muted">Cargando usuarios…</li>';
  return `<div class="grab"></div><div class="adm-head"><div class="stack-8"><h2>Administración</h2><p class="muted small">${adminUsers?adminUsers.length+' cuentas':''}</p></div><button class="x" data-close aria-label="Cerrar">✕</button></div>
    <button class="btn link" data-adm-back>← Volver a tu cuenta</button>
    <section class="stack-8 adm-box"><h3>📣 Avisar a todos</h3>
      <p class="muted small">Manda una notificación a todos los móviles y ordenadores con los avisos activados. Úsalo para anunciar una versión nueva de la app o una novedad importante.</p>
      <form class="stack-8" data-admbcast><label for="adm-bc" class="sr">Texto del aviso</label>
        <textarea id="adm-bc" rows="2" maxlength="140">Hay una versión nueva de Marcapaginapp. Ábrela para actualizar.</textarea>
        <button class="btn">${armed==='bcast'?'Pulsa otra vez para enviarlo a todos':'Enviar a todos'}</button></form></section>
    <p class="muted small">Las contraseñas no se ven ni se escriben aquí: con «Enviar correo de nueva contraseña», cada persona elige la suya.</p>
    <ul class="adm-list">${list}</ul>`;
}
function markChatRead(){
  if(mode!=='cloud'||!openId||!openId.startsWith('c:'))return;
  const id=openId.slice(2),un=msgs.filter(m=>m.sender===id&&m.recipient===me.id&&!m.read_at);if(!un.length)return;
  const now=new Date().toISOString();un.forEach(m=>m.read_at=now);renderFriends();
  sb.from('messages').update({read_at:now}).eq('sender',id).eq('recipient',me.id).is('read_at',null).then(()=>{});
}

/* ---------- Libro digital: subir el EPUB o PDF y leerlo aquí ----------
   Los archivos van al almacén privado «ebooks» de Supabase, en la carpeta de cada lector:
   nadie más puede verlos, ni siquiera sus amigos. El lector de EPUB (epub.js) solo se
   descarga la primera vez que alguien abre un libro. */
const EPUB_LIBS=['https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js','https://cdn.jsdelivr.net/npm/epubjs@0.3.93/dist/epub.min.js'];
const MAX_EBOOK=50*1024*1024;
let upBusy=null,rbook=null,rend=null,rdBook=null,rdSaveT=null,rdFont=100,rdX=null;
try{rdFont=+localStorage.getItem(STORE+'.rdfont')||100}catch(e){}
const ebookPath=b=>`${me.id}/${b.id}.${b.file}`;
const mb=n=>n?(n/1048576).toFixed(n<10485760?1:0).replace('.',',')+' MB':'';
function ebookHTML(b){
  if(mode!=='cloud')return '';
  if(!b.file)return `<section class="stack-8"><b>Tu libro digital</b>
    <p class="muted small">Sube el archivo EPUB o PDF para leerlo aquí mismo. Solo lo ves tú.</p>
    <label class="btn ghost wide" for="ebook-file">${upBusy===b.id?'Subiendo…':'Subir EPUB o PDF'}</label></section>`;
  return `<section class="stack-8"><b>Tu libro digital</b>
    <button class="btn wide" data-readbook>${b.file==='pdf'?'Abrir el PDF':b.cfi?'Seguir leyendo':'Empezar a leer'}</button>
    <p class="muted small">${esc(b.fileName||'')}${b.fileSize?' · '+mb(b.fileSize):''} · solo lo ves tú</p>
    <button class="btn link" data-unfile>${armed==='unfile'?'Pulsa otra vez para quitar el archivo':'Quitar el archivo'}</button></section>`;
}
$('#ebook-file').addEventListener('change',async e=>{
  const f=e.target.files[0];e.target.value='';
  const b=S&&S.books.find(x=>x.id===openId);if(!f||!b||mode!=='cloud')return;
  const ext=((f.name.match(/\.(epub|pdf)$/i)||[])[1]||'').toLowerCase();
  if(!ext)return toast('Elige un archivo EPUB o PDF');
  if(f.size>MAX_EBOOK)return toast('El archivo pasa de 50 MB y no cabe');
  upBusy=b.id;renderSheet();toast('Subiendo el libro…');
  const old=b.file&&b.file!==ext?ebookPath(b):null;
  const {error}=await sb.storage.from('ebooks').upload(`${me.id}/${b.id}.${ext}`,f,{upsert:true,contentType:ext==='pdf'?'application/pdf':'application/epub+zip'});
  upBusy=null;
  if(error){console.error(error);toast('No se ha podido subir: '+error.message);return renderSheet()}
  if(old)sb.storage.from('ebooks').remove([old]).catch(()=>{});
  Object.assign(b,{file:ext,fileName:f.name.slice(0,120),fileSize:f.size});delete b.cfi;
  b.format=!b.format?'ebook':b.format==='paper'?'both':b.format;
  touch(b);toast('Libro subido. Ya puedes leerlo aquí');commit();
});
async function removeEbook(b){
  const {error}=await sb.storage.from('ebooks').remove([ebookPath(b)]);
  if(error)return toast('No se ha podido quitar el archivo');
  delete b.file;delete b.fileName;delete b.fileSize;delete b.cfi;touch(b);toast('Archivo quitado');commit();
}
function loadEpubLibs(){
  const one=src=>new Promise((ok,ko)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=ko;document.head.appendChild(s)});
  return (window.JSZip?Promise.resolve():one(EPUB_LIBS[0])).then(()=>window.ePub?null:one(EPUB_LIBS[1]));
}
async function openBook(b){
  if(b.status==='want'){setStatus(b,'reading');commit()}
  if(b.file==='pdf'){
    // La ventana se abre ya, con el toque, para que el móvil no la bloquee; luego se le pone el enlace
    const w=window.open('','_blank');
    const {data,error}=await sb.storage.from('ebooks').createSignedUrl(ebookPath(b),3600);
    if(error||!data){if(w)w.close();return toast('No se ha podido abrir el PDF')}
    if(w)w.location.href=data.signedUrl;else location.href=data.signedUrl;
    return;
  }
  const R=$('#reader'),area=$('#rd-area');rdBook=b;
  $('#rd-title').textContent=b.title;$('#rd-pos').textContent='';
  area.innerHTML='<p class="rd-msg">Abriendo el libro…</p>';
  R.hidden=false;document.body.style.overflow='hidden';$('[data-rdclose]').focus();
  try{
    const [,file]=await Promise.all([loadEpubLibs(),sb.storage.from('ebooks').download(ebookPath(b))]);
    if(file.error||!file.data)throw file.error||new Error('sin archivo');
    if(rdBook!==b)return; // lo cerró mientras cargaba
    area.innerHTML='';
    rbook=window.ePub(await file.data.arrayBuffer());
    rend=rbook.renderTo(area,{width:'100%',height:'100%',spread:'none',flow:'paginated'});
    readerTheme();
    rend.on('relocated',loc=>readerMoved(b,loc));
    rend.on('keyup',e=>{if(e.key==='ArrowLeft')rend.prev();else if(e.key==='ArrowRight')rend.next();else if(e.key==='Escape')closeReader()});
    rend.on('touchstart',e=>{rdX=e.changedTouches[0].screenX});
    rend.on('touchend',e=>{if(rdX==null)return;const dx=e.changedTouches[0].screenX-rdX;rdX=null;
      if(dx<-40)rend.next();else if(dx>40)rend.prev()});
    await rend.display(b.cfi||undefined);
    // Las «posiciones» permiten calcular el % leído; con libros largos tardan unos segundos
    rbook.ready.then(()=>rbook.locations.generate(1200)).then(()=>{if(rend&&rend.currentLocation())readerMoved(b,rend.currentLocation())}).catch(()=>{});
  }catch(err){console.error(err);
    if(rdBook===b)area.innerHTML='<p class="rd-msg">No se ha podido abrir este libro. Prueba a subir otra vez el archivo.</p>'}
}
function readerMoved(b,loc){
  if(!loc||!loc.start)return;b.cfi=loc.start.cfi;
  const n=rbook&&rbook.locations.length();
  if(n){const p=clampPct(Math.round(rbook.locations.percentageFromCfi(loc.start.cfi)*100));
    b.progMode='pct';b.pctManual=p;if(b.pages)b.page=Math.round(p*b.pages/100);
    $('#rd-pos').textContent=`${p} % leído`}
  else $('#rd-pos').textContent=loc.start.displayed&&loc.start.displayed.total?`Pág. ${loc.start.displayed.page} de ${loc.start.displayed.total} del capítulo`:'';
  touch(b);clearTimeout(rdSaveT);rdSaveT=setTimeout(()=>{if(S){logToday();save()}},3000);
}
function readerTheme(){
  if(!rend)return;const cs=getComputedStyle(document.body),bg=cs.backgroundColor,fg=cs.color;
  rend.themes.default({body:{background:bg+' !important',color:fg+' !important','line-height':'1.6'},
    'p, li, span, div, h1, h2, h3, h4, blockquote':{color:fg+' !important'},a:{color:'inherit !important'}});
  rend.themes.fontSize(rdFont+'%');
}
function setReaderFont(step){
  rdFont=Math.min(180,Math.max(70,rdFont+step*10));try{localStorage.setItem(STORE+'.rdfont',rdFont)}catch(e){}
  if(rend)rend.themes.fontSize(rdFont+'%');toast(`Letra al ${rdFont} %`);
}
function closeReader(){
  const b=rdBook;rdBook=null;clearTimeout(rdSaveT);
  try{if(rend)rend.destroy();if(rbook)rbook.destroy()}catch(e){}
  rend=null;rbook=null;$('#rd-area').innerHTML='';$('#reader').hidden=true;document.body.style.overflow='';
  if(b&&S){logToday();commit();if(b.status==='reading'&&b.pctManual!=null)toast(progText(b))}
  const back=document.querySelector('[data-readbook]');if(back)back.focus();
}
// Si se cambia el tema (claro/oscuro) con el lector abierto, el texto del libro también cambia
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',()=>setTimeout(readerTheme,50));

/* ---------- Escanear el ISBN (cámara, foto o a mano) ----------
   El lector de códigos (html5-qrcode) solo se descarga la primera vez que alguien lo usa. */
let scanner=null,scanState='idle',scanIsbn='',scanResult=null;
const SCAN_LIB='https://unpkg.com/html5-qrcode@2.3.8/html5-qrcode.min.js';
function loadScanLib(){return window.Html5Qrcode?Promise.resolve():new Promise((ok,ko)=>{
  const s=document.createElement('script');s.src=SCAN_LIB;s.onload=ok;s.onerror=ko;document.head.appendChild(s)})}
const scanFormats=()=>{const F=window.Html5QrcodeSupportedFormats;return [F.EAN_13,F.EAN_8,F.UPC_A,F.UPC_E,F.QR_CODE]};
// Los libros llevan un código EAN-13 que empieza por 978 o 979; también vale un ISBN-10 o un QR que lo contenga
function isbnFrom(txt){const s=String(txt||'').replace(/[-\s]/g,'');const m=s.match(/97[89]\d{10}/)||s.match(/(^|\D)(\d{9}[\dX])(\D|$)/i);return m?(m[2]||m[0]).toUpperCase():''}
async function lookupIsbn(isbn){
  try{
    const key=CFG.googleBooksApiKey?`&key=${encodeURIComponent(CFG.googleBooksApiKey)}`:'';
    const r=await fetch(`https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=1${key}`);
    const v=r.ok&&((await r.json()).items||[])[0]?.volumeInfo;
    if(v&&v.title){const l=v.imageLinks||{};return {title:v.title,author:(v.authors||['Autor desconocido'])[0],pages:v.pageCount||0,isbn,
      cover:(l.thumbnail||l.smallThumbnail||'').replace(/^http:/,'https:').replace('&edge=curl','')}}
  }catch(e){}
  try{
    const r=await fetch(`https://openlibrary.org/search.json?isbn=${isbn}&limit=1&fields=title,author_name,number_of_pages_median,cover_i`);
    const d=r.ok&&((await r.json()).docs||[])[0];
    if(d&&d.title)return {title:d.title,author:(d.author_name||['Autor desconocido'])[0],pages:d.number_of_pages_median||0,isbn,
      cover:d.cover_i?`https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`:`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`};
  }catch(e){}
  return null;
}
function sheetScan(){
  return `<div class="grab"></div><div style="display:flex;justify-content:space-between;align-items:center"><h2>Añadir por ISBN</h2><button class="x" data-close aria-label="Cerrar">✕</button></div>
  <div id="scan-view" class="scan-view"></div>
  <div id="scan-status" class="stack-10">${scanStatusHTML()}</div>
  <label class="btn ghost wide" for="scan-file">Hacer o elegir una foto del código</label>
  <form id="isbn-form" class="name-edit"><label for="isbn-in" class="sr">ISBN</label><input id="isbn-in" inputmode="numeric" autocomplete="off" placeholder="O escribe el ISBN"><button class="btn">Buscar</button></form>`;
}
function scanStatusHTML(){
  const again='<button class="btn ghost" data-scan>Escanear otro</button>';
  switch(scanState){
    case 'starting':return '<p class="muted">Abriendo la cámara…</p>';
    case 'scanning':return '<p>Apunta al <b>código de barras</b> de la contraportada, el que empieza por 978 o 979.</p>';
    case 'nocam':return '<p class="muted">No se ha podido abrir la cámara. Revisa que la web tenga permiso para usarla, o haz una foto al código.</p>';
    case 'nolib':return '<p class="muted">No se ha podido cargar el lector de códigos. Comprueba tu conexión y vuelve a intentarlo.</p>';
    case 'nocode':return `<p>No encuentro ningún código de barras en esa foto. Prueba con otra más cerca, recta y con buena luz.</p>${again}`;
    case 'badisbn':return '<p>Eso no parece un ISBN. Tiene 13 cifras (empieza por 978 o 979) o 10 en libros antiguos.</p>';
    case 'looking':return `<p class="muted">Buscando el ISBN ${esc(scanIsbn)}…</p>`;
    case 'notfound':return `<p>No encuentro ningún libro con el ISBN <b>${esc(scanIsbn)}</b>. Prueba a buscarlo por título en la pestaña Buscar.</p>${again}`;
    case 'found':{const b=scanResult;return `<div class="scan-hit">${cover(b)}<div class="stack-8"><h3>${esc(b.title)}</h3><p class="muted small">${esc(b.author)}${b.pages?` · ${b.pages} pág.`:''}</p><p class="muted small num">ISBN ${esc(scanIsbn)}</p></div></div>
      <div class="row">${b.own?`<button class="btn" data-open="${b.id}">Ya lo tienes: abrir ficha</button>`:'<button class="btn" data-scanadd>Añadir a mi biblioteca</button>'}${again}</div>`}
    default:return '';
  }
}
function renderScanStatus(){const el=$('#scan-status');if(el&&openId==='scan')el.innerHTML=scanStatusHTML()}
async function stopScanner(){
  const s=scanner;scanner=null;if(!s)return;
  try{await s.stop()}catch(e){}try{s.clear()}catch(e){}
}
async function openScanner(){
  await stopScanner();
  openId='scan';scanState='starting';scanResult=null;armed=null;
  const old=$('#scan-view');if(old)old.innerHTML='';renderSheet();
  try{await loadScanLib()}catch(e){scanState='nolib';return renderScanStatus()}
  if(openId!=='scan')return;
  try{
    const s=new Html5Qrcode('scan-view',{formatsToSupport:scanFormats(),verbose:false});scanner=s;
    await s.start({facingMode:'environment'},{fps:10,qrbox:(w,h)=>({width:Math.floor(Math.min(w*.9,340)),height:Math.floor(Math.min(h*.6,170))})},onScanText,()=>{});
    if(scanner!==s){try{await s.stop();s.clear()}catch(e){}return}
    scanState='scanning';
  }catch(e){scanner=null;scanState='nocam'}
  renderScanStatus();
}
async function onScanText(txt){
  const isbn=isbnFrom(txt);if(!isbn||scanState==='looking'||scanState==='found')return;
  if(navigator.vibrate)try{navigator.vibrate(60)}catch(e){}
  await stopScanner();handleIsbn(isbn);
}
async function handleIsbn(isbn){
  scanIsbn=isbn;scanState='looking';renderScanStatus();
  const own=ownBook({isbn});
  if(own){scanResult={...own,own:true};scanState='found';return renderScanStatus()}
  scanResult=await lookupIsbn(isbn);
  const mine=scanResult&&ownBook(scanResult);if(mine)scanResult={...mine,own:true};
  scanState=scanResult?'found':'notfound';renderScanStatus();
}
$('#scan-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';if(!file)return;
  await stopScanner();scanState='looking';scanIsbn='…';renderScanStatus();
  try{await loadScanLib()}catch(err){scanState='nolib';return renderScanStatus()}
  try{const txt=await new Html5Qrcode('scan-file-box',{formatsToSupport:scanFormats(),verbose:false}).scanFile(file,false);
    const isbn=isbnFrom(txt);if(isbn)return handleIsbn(isbn);scanState='nocode'}
  catch(err){scanState='nocode'}
  renderScanStatus();
});

/* ---------- Portadas y datos: Open Library (ISBN) → Google Books → Apple Books → Open Library (título) → generada ----------
   La portada encontrada se guarda en la biblioteca. Si ninguna fuente la tiene, se vuelve a intentar a los 30 días,
   porque las tiendas van añadiendo libros. La que elige el lector a mano no se toca nunca. */
const COVER_V=2,RETRY_MS=30*864e5;
let coversRunning=false,coverRenderT;
const isbnOf=b=>b.isbn||((b.cover||'').match(/\/isbn\/([0-9X]+)-/i)||[])[1]||'';
const needsCover=b=>!b.coverManual&&(!b.cv||(!b.cover&&(b.cv!==COVER_V||Date.now()-(b.cvAt||0)>RETRY_MS)));
function imgOk(url){return new Promise(res=>{const i=new Image(),t=setTimeout(()=>res(false),8000);
  i.onload=()=>{clearTimeout(t);res(i.naturalWidth>2)};i.onerror=()=>{clearTimeout(t);res(false)};i.src=url})}
const cleanT=s=>String(s||'').replace(/\(.*?\)/g,'').split(':')[0].trim();
const words=s=>norm(cleanT(s)).replace(/[^a-z0-9]+/g,' ').trim();
// Mismo libro: el título empieza igual y coincide algún apellido del autor (evita «Después de leer Nunca mientas»)
function sameBook(b,title,authors){
  const want=words(b.title),got=words(title);
  if(!got||!want||!(got.startsWith(want)||want.startsWith(got)))return false;
  const names=norm(b.author||'').split(/[^a-z]+/).filter(w=>w.length>2);
  if(!names.length||!authors)return true;
  const a=norm(String(authors));return names.some(w=>a.includes(w));
}
const gImg=l=>l?(l.thumbnail||l.smallThumbnail||'').replace(/^http:/,'https:').replace('&edge=curl',''):'';
async function googleBooks(q,n=5){
  const key=CFG.googleBooksApiKey?`&key=${encodeURIComponent(CFG.googleBooksApiKey)}`:'';
  const r=await fetch(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=${n}&printType=books&fields=items(volumeInfo(title,authors,pageCount,imageLinks,industryIdentifiers,publishedDate))${key}`);
  if(r.status===429||r.status===403)throw new Error(String(r.status));
  if(!r.ok)return [];
  return ((await r.json()).items||[]).map(i=>i.volumeInfo||{}).map(v=>{const ids=v.industryIdentifiers||[];
    return {title:v.title,author:(v.authors||[]).join(', ')||'Autor desconocido',pages:v.pageCount||0,cover:gImg(v.imageLinks),
      isbn:((ids.find(x=>x.type==='ISBN_13')||ids.find(x=>x.type==='ISBN_10')||{}).identifier)||'',year:(v.publishedDate||'').slice(0,4)}});
}
// Apple Books (la tienda de libros de Apple): sin clave, muy completa en ediciones españolas. Admite unas 20 búsquedas por minuto.
let appleNext=0;
async function appleBooks(term,n=5){
  const wait=appleNext-Date.now();appleNext=Math.max(Date.now(),appleNext)+3100;
  if(wait>0)await new Promise(r=>setTimeout(r,wait));
  try{const r=await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=ebook&entity=ebook&country=es&limit=${n}`);if(!r.ok)return [];
    return ((await r.json()).results||[]).map(x=>({title:x.trackName,author:x.artistName||'Autor desconocido',pages:0,
      cover:(x.artworkUrl100||'').replace(/\/\d+x\d+bb\./,'/400x600bb.'),isbn:'',year:(x.releaseDate||'').slice(0,4)}))}catch(e){return []}
}
async function openLibraryBooks(params,n=5){
  try{const r=await fetch(`https://openlibrary.org/search.json?${params}&limit=${n}&fields=title,author_name,number_of_pages_median,cover_i,isbn,first_publish_year`);if(!r.ok)return [];
    return ((await r.json()).docs||[]).map(d=>({title:d.title,author:(d.author_name||['Autor desconocido']).join(', '),pages:d.number_of_pages_median||0,
      cover:d.cover_i?`https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`:'',isbn:(d.isbn||[]).find(i=>i.length===13)||'',year:d.first_publish_year||''}))}catch(e){return []}
}
// Lo que falte del libro (páginas, ISBN) se completa con lo que traiga la fuente
function fillMeta(b,h){if(!b.pages&&h.pages)b.pages=h.pages;if(!b.isbn&&h.isbn)b.isbn=h.isbn}
// Devuelve la URL encontrada, '' si ninguna fuente tiene portada, o null si Google no responde ahora mismo
// y nadie más la tenía: ese libro se reintenta tras la pausa (90 s si es el límite por minuto, un día si es el diario).
let googlePause=0;
async function findCover(b){
  if(b.cover&&await imgOk(b.cover))return b.cover;
  const isbn=isbnOf(b),ol=isbn&&`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`;
  if(ol&&ol!==b.cover&&await imgOk(ol))return ol;
  const pickHit=async(hits,trust)=>{for(const h of hits)if(h.cover&&(trust||sameBook(b,h.title,h.author))&&await imgOk(h.cover)){fillMeta(b,h);return h.cover}return ''};
  let googleDown=Date.now()<googlePause,u='';
  if(!googleDown){try{
    if(isbn)u=await pickHit(await googleBooks(`isbn:${isbn}`,3),true);
    if(!u)u=await pickHit(await googleBooks(`intitle:${cleanT(b.title)} inauthor:${cleanT(b.author)}`));
  }catch(e){googlePause=Date.now()+(e.message==='403'?864e5:9e4);googleDown=true}}
  if(!u)u=await pickHit(await appleBooks(`${cleanT(b.title)} ${cleanT(b.author)}`));
  if(!u)u=await pickHit(await openLibraryBooks(`title=${encodeURIComponent(cleanT(b.title))}&author=${encodeURIComponent(cleanT(b.author))}`));
  return u||(googleDown?null:'');
}
// Elegir la portada a mano: todas las candidatas de las tres fuentes para que el lector escoja
let coverPick={id:null,state:'idle',list:[]};
async function loadCoverChoices(b){
  coverPick={id:b.id,state:'loading',list:[]};renderSheet();
  const t=cleanT(b.title),a=cleanT(b.author),isbn=isbnOf(b);
  const [g,ap,o]=await Promise.all([googleBooks(`intitle:${t} inauthor:${a}`,8).catch(()=>[]),appleBooks(`${t} ${a}`,8),
    openLibraryBooks(`title=${encodeURIComponent(t)}&author=${encodeURIComponent(a)}`,8)]);
  const all=[...(isbn?[{cover:`https://covers.openlibrary.org/b/isbn/${isbn}-M.jpg?default=false`,title:b.title}]:[]),
    ...g.map(h=>({...h,src:'Google'})),...ap.map(h=>({...h,src:'Apple'})),...o.map(h=>({...h,src:'Open Library'}))];
  const seen=new Set(),cands=all.filter(h=>h.cover&&!seen.has(h.cover)&&seen.add(h.cover)).slice(0,18);
  const ok=await Promise.all(cands.map(h=>imgOk(h.cover)));
  if(coverPick.id!==b.id)return;
  coverPick={id:b.id,state:'done',list:cands.filter((_,i)=>ok[i])};renderSheet();
}
// Además de elegir entre las encontradas, el lector puede subir su propia imagen o pegar la dirección de una de internet
const ownCoverHTML=()=>`<div class="stack-8"><b class="small">O pon la tuya</b>
  <div class="row"><label class="btn ghost" for="cover-file">Subir una imagen</label></div>
  <form class="name-edit" data-coverurl><label for="cover-url" class="sr">Dirección (URL) de la imagen</label>
    <input id="cover-url" type="url" inputmode="url" autocomplete="off" autocapitalize="none" placeholder="Pega la dirección de la imagen (https://…)"><button class="btn">Usar</button></form>
  <p class="muted small">En la web donde esté la portada, mantén pulsada la imagen (o clic derecho) y elige «Copiar dirección de la imagen».</p></div>`;
function coverPickHTML(b){
  if(coverPick.id!==b.id)return `<button class="btn link" data-findcovers>${b.cover?'Cambiar portada':'Buscar portada'}</button>`;
  if(coverPick.state==='loading')return `<section class="stack-10"><h3>Elige la portada</h3><p class="muted small">Buscando portadas en Google Books, Apple Books y Open Library…</p>
    ${ownCoverHTML()}<div class="row"><button class="btn link" data-closepick>Cancelar</button></div></section>`;
  return `<section class="stack-10"><h3>Elige la portada</h3>${coverPick.list.length?`<div class="cover-pick">${coverPick.list.map((h,i)=>`<button data-pickcover="${i}" aria-label="Usar esta portada">${cover({title:h.title||b.title,author:h.author||'',cover:h.cover})}<small>${esc(h.src||'')}</small></button>`).join('')}</div>`
    :'<p class="muted small">No he encontrado ninguna portada para este libro.</p>'}
    ${ownCoverHTML()}
    <div class="row"><button class="btn ghost" data-pickcover="none">Usar la portada de colores</button><button class="btn link" data-closepick>Cancelar</button></div></section>`;
}
// Las portadas subidas van al almacén público de imágenes («avatars»), en la carpeta del lector: <id>/portadas/…
// (las mismas reglas que la foto de perfil: cada uno solo escribe en la suya). Sin cuenta, se guardan dentro de la biblioteca.
const myCoverPrefix=()=>mode==='cloud'&&me?sb.storage.from('avatars').getPublicUrl(`${me.id}/portadas/`).data.publicUrl:'';
function setOwnCover(b,url,msg){
  const pre=myCoverPrefix(),old=b.cover||'';
  if(pre&&old.startsWith(pre)&&old!==url)sb.storage.from('avatars').remove([`${me.id}/portadas/`+old.slice(pre.length).split('?')[0]]).catch(()=>{});
  Object.assign(b,{cover:url,cv:COVER_V,cvAt:Date.now(),coverManual:true});touch(b);
  coverPick={id:null,state:'idle',list:[]};toast(msg);commit();
}
// La imagen se reduce (como mucho 600 px de alto) y se guarda en JPG, para que pese poco
async function coverJpeg(file,maxH=600,maxW=420){
  const img=await decodeImage(file),w=img.naturalWidth||img.width,h=img.naturalHeight||img.height;
  if(!w||!h)throw new Error('decode');
  const k=Math.min(1,maxH/h,maxW/w),c=document.createElement('canvas');c.width=Math.round(w*k);c.height=Math.round(h*k);
  c.getContext('2d').drawImage(img,0,0,c.width,c.height);return c;
}
$('#cover-file').addEventListener('change',async e=>{
  const file=e.target.files[0];e.target.value='';const b=S&&S.books.find(x=>x.id===openId);if(!file||!b)return;
  let c;
  try{c=await coverJpeg(file)}
  catch(err){return toast(/hei[cf]/i.test(file.type+file.name)
    ?'Esa imagen está en formato HEIC y este navegador no la abre. Haz una captura de pantalla y sube la captura.'
    :'No se puede abrir esa imagen. Prueba con otra (JPG o PNG).')}
  if(mode!=='cloud')return setOwnCover(b,c.toDataURL('image/jpeg',.8),'Portada cambiada');
  toast('Subiendo la portada…');
  const blob=await new Promise(r=>c.toBlob(r,'image/jpeg',.85));if(!blob)return toast('No se puede abrir esa imagen. Prueba con otra (JPG o PNG).');
  const path=`${me.id}/portadas/${b.id}-${Date.now()}.jpg`;
  const up=await sb.storage.from('avatars').upload(path,blob,{contentType:'image/jpeg',cacheControl:'31536000'});
  if(up.error){console.error('Portada:',up.error);return toast('No se ha podido subir la portada: '+(up.error.message||'revisa tu conexión'))}
  setOwnCover(b,sb.storage.from('avatars').getPublicUrl(path).data.publicUrl,'Portada subida');
});
function renderCoversSoon(){clearTimeout(coverRenderT);coverRenderT=setTimeout(()=>{if(S){renderReading();renderLibrary()}},300)}
async function kickCovers(){
  if(coversRunning||!S)return;coversRunning=true;
  const lib=S,skip=new Set();let pending=0;
  const next=()=>{for(const s of ['reading','want','read','dnf']){const b=lib.books.find(x=>x.status===s&&needsCover(x)&&!skip.has(x));if(b)return b}};
  try{
    for(let b=next();b&&S===lib;b=next()){
      const url=await findCover(b);
      if(url===null){skip.add(b);continue}
      b.cover=url;b.cv=COVER_V;b.cvAt=Date.now();pending++;
      if(pending>=15){pending=0;save();renderCoversSoon()}
      await new Promise(r=>setTimeout(r,Date.now()<googlePause?50:1100)); // ~55 libros por minuto, dentro del límite de Google
    }
  }finally{coversRunning=false;if(pending&&S===lib){save();renderCoversSoon()}
    const wait=googlePause-Date.now();if(skip.size&&wait>0&&wait<6e5)setTimeout(kickCovers,wait+1000)}
}

/* ---------- Cuentas y datos compartidos (Supabase) ---------- */
function authMessage(err){const m=(err.message||'').toLowerCase();
  if(m.includes('invalid login'))return 'Correo o contraseña incorrectos.';
  if(m.includes('already registered'))return 'Ya hay una cuenta con ese correo. Pulsa «Entrar».';
  if(m.includes('email not confirmed'))return 'Aún no has confirmado el correo. Busca el mensaje de confirmación en tu bandeja.';
  if(m.includes('signup')&&m.includes('disabled')||m.includes('signups not allowed'))return 'La beta está cerrada: ahora mismo no se admiten cuentas nuevas.';
  if(m.includes('email rate limit'))return 'Se han enviado demasiados correos en poco tiempo. Espera una hora y vuelve a pedir el enlace.';
  if(m.includes('rate limit')||m.includes('security purposes'))return 'Demasiados intentos seguidos. Espera un minuto y vuelve a probar.';
  if(m.includes('expired')||m.includes('invalid')&&m.includes('link'))return 'El enlace ha caducado o ya se usó. Pide uno nuevo.';
  if(m.includes('password'))return 'La contraseña no vale: usa al menos 6 caracteres.';
  return 'No se ha podido: '+err.message}
/* Pantalla de acceso: entrar, crear cuenta, pedir el enlace para cambiar la contraseña, o poner la nueva */
let recovering=false;
function setAuthMode(m){
  authMode=m;const login=m==='in'||m==='up';
  document.querySelectorAll('#auth-seg [data-authmode]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.authmode===m));
  $('#auth-seg').hidden=!login;$('#auth-title').hidden=login;
  $('#auth-h').textContent=m==='reset'?'¿Has olvidado tu contraseña?':'Pon tu contraseña nueva';
  $('#auth-sub').textContent=m==='reset'?'Escribe el correo con el que te registraste y te mandaremos un enlace para cambiarla.':'Al menos 6 caracteres. Después entrarás directamente.';
  $('#name-field').hidden=$('#nick-field').hidden=m!=='up';
  $('#email-field').hidden=m==='newpass';$('#pass-field').hidden=m==='reset';
  $('#a-pass-label').textContent=m==='newpass'?'Contraseña nueva':'Contraseña';
  $('#a-pass').autocomplete=m==='in'?'current-password':'new-password';
  $('#auth-submit').textContent={in:'Entrar',up:'Crear cuenta',reset:'Enviarme el enlace',newpass:'Guardar contraseña'}[m];
  $('#forgot-btn').hidden=m!=='in';$('#back-login').hidden=m!=='reset';
  $('#offline-btn').hidden=!sb||m==='newpass';
  $('#auth-err').hidden=$('#auth-ok').hidden=true;
}
async function doAuth(){
  const email=$('#a-email').value.trim(),pass=$('#a-pass').value,name=$('#a-name').value.trim(),nick=$('#a-nick').value.trim().replace(/^@/,'').toLowerCase();
  const err=$('#auth-err'),ok=$('#auth-ok'),btn=$('#auth-submit');err.hidden=ok.hidden=true;
  const fail=m=>{err.textContent=m;err.hidden=false};
  if(authMode==='newpass'){
    if(pass.length<6)return fail('La contraseña necesita al menos 6 caracteres.');
    btn.disabled=true;const {error}=await sb.auth.updateUser({password:pass});btn.disabled=false;
    if(error)return fail(/same|different/i.test(error.message)?'Esa es la contraseña que ya tenías. Elige otra.':authMessage(error));
    recovering=false;$('#a-pass').value='';setAuthMode('in');
    try{history.replaceState(null,'',location.pathname+'#leyendo')}catch(e){}
    renderAll();toast('Contraseña cambiada. ¡Ya estás dentro!');return}
  if(!/^\S+@\S+\.\S+$/.test(email))return fail('Escribe un correo válido.');
  if(authMode==='reset'){
    btn.disabled=true;const {error}=await sb.auth.resetPasswordForEmail(email,{redirectTo:location.origin+location.pathname});btn.disabled=false;
    if(error)return fail(authMessage(error));
    ok.textContent='Si hay una cuenta con ese correo, te acabamos de mandar un enlace. Ábrelo desde este mismo dispositivo para poner la contraseña nueva. Mira también en la carpeta de spam.';
    ok.hidden=false;return}
  if(!/^\S+@\S+\.\S+$/.test(email))return fail('Escribe un correo válido.');
  if(pass.length<6)return fail('La contraseña necesita al menos 6 caracteres.');
  if(authMode==='up'&&!name)return fail('Escribe tu nombre: es lo que verán tus amigos.');
  if(authMode==='up'&&!/^[a-z0-9._]{3,20}$/.test(nick))return fail('Elige un @usuario de 3 a 20 letras minúsculas, números, punto o guion bajo.');
  btn.disabled=true;
  if(authMode==='up'){const {data:taken}=await sb.rpc('nick_taken',{n:nick});if(taken){btn.disabled=false;return fail(`@${nick} ya está cogido, prueba con otro.`)}}
  const res=authMode==='up'?await sb.auth.signUp({email,password:pass,options:{data:{name,nick}}}):await sb.auth.signInWithPassword({email,password:pass});
  btn.disabled=false;
  if(res.error)return fail(authMessage(res.error));
  if(authMode==='up'&&!res.data.session){ok.textContent='Cuenta creada. Te hemos enviado un correo: ábrelo para confirmarla y luego entra aquí.';ok.hidden=false}
}
let reloadT,loadingAll=false,reloadAgain=false;
function scheduleReload(){clearTimeout(reloadT);reloadT=setTimeout(loadAll,400)}
async function loadAll(){
  if(mode!=='cloud')return;
  if(loadingAll){reloadAgain=true;return}loadingAll=true;
  const [p,l,f,fr,mineEv,msg,priv]=await Promise.all([
    sb.from('profiles').select('id,name,nick,avatar_url,notify_email'),
    sb.from('libraries').select('user_id,data'),
    sb.from('feed').select('*,likes(user_id),comments(user_id,text,created_at)').order('created_at',{ascending:false}).limit(60),
    sb.from('friendships').select('id,requester,addressee,status,created_at'),
    // Mi actividad con sus me gusta y comentarios, para los avisos
    sb.from('feed').select('id,type,title,likes(user_id,created_at),comments(user_id,text,created_at)').eq('user_id',me.id).order('created_at',{ascending:false}).limit(100),
    // Mis mensajes (enviados y recibidos); la base de datos no deja ver los de otros
    sb.from('messages').select('id,sender,recipient,text,created_at,read_at').order('created_at',{ascending:false}).limit(500),
    // Mis libros ocultos (solo yo puedo leerlos)
    sb.from('private_books').select('data').eq('user_id',me.id).maybeSingle()]);
  loadingAll=false;
  if(mode!=='cloud')return;
  if(!mineEv.error)myEvents=mineEv.data;
  if(!msg.error){const known=new Set(msgs.map(m=>m.id)),first=!msgsReady;
    msgs=msg.data.reverse();msgsReady=true;
    const fresh=first?[]:msgs.filter(m=>!known.has(m.id)&&m.recipient===me.id&&openId!=='c:'+m.sender);
    if(fresh.length)setTimeout(()=>toast(`💬 Mensaje nuevo de ${nameOf(fresh[fresh.length-1].sender)}`),0)}
  if(p.error||l.error||f.error||fr.error||priv.error){
    if(!libReady)$('#loading-msg').textContent='No consigo conectar con el servidor. Comprueba tu conexión y recarga la página.';
    else toast('No se ha podido actualizar. Revisa tu conexión.');
    return}
  names={};nicks={};avatars={};
  p.data.forEach(r=>{names[r.id]=r.name;if(r.id===me.id)mailOn=r.notify_email!==false;if(r.nick)nicks[r.id]=r.nick;if(r.avatar_url)avatars[r.id]=r.avatar_url});
  friendships=fr.data;
  libs={};l.data.forEach(r=>libs[r.user_id]=r.data);
  feed=f.data.map(r=>({...r,likes:(r.likes||[]).map(x=>x.user_id),comments:(r.comments||[]).slice().sort((a,b)=>a.created_at.localeCompare(b.created_at))}));
  const mine=joinParts(libs[me.id],priv.data&&priv.data.data);
  if(!libReady){S=mine?clone(mine):null;libReady=true}
  else if(mine&&S&&!saving&&libSig(mine)!==libSig(S)){
    mergeInto(S,clone(mine));
    if(libSig(S)!==libSig(mine))save(); // aquí había cambios que el servidor aún no tiene
  }
  renderAll();markChatRead();
  if(reloadAgain){reloadAgain=false;loadAll()}
}
async function startCloud(user){
  if(me&&me.id===user.id&&mode==='cloud')return;
  me={id:user.id,email:user.email};mode='cloud';libReady=false;S=null;renderAll();
  await loadAll();
  if(!names[me.id]){
    await sb.from('profiles').insert({id:me.id,name:(user.user_metadata?.name||user.email.split('@')[0]).slice(0,40)});
    scheduleReload();
  }
  autoPush();
  sb.from('admins').select('user_id').eq('user_id',me.id).maybeSingle().then(r=>{isAdmin=!!(r&&r.data);if(openId==='account')renderSheet()});
  if(!channel)channel=sb.channel('cambios').on('postgres_changes',{event:'*',schema:'public'},scheduleReload).subscribe();
}
function resetState(){
  if(channel){sb.removeChannel(channel);channel=null}
  me=null;S=null;libs={};names={};nicks={};avatars={};feed=[];friendships=[];myEvents=[];msgs=[];msgsReady=false;isAdmin=false;adminUsers=null;libReady=false;openId=null;dirty=false;clearTimeout(saveT);
}
// Desde la presentación, «Crear cuenta» llega con ?entrar=crear y abre directamente el formulario de alta
let wantSignup=new URLSearchParams(location.search).get('entrar')==='crear';
function showAuth(){mode='auth';if(wantSignup){wantSignup=false;setAuthMode('up')}renderAll()}
function startLocal(){
  if(mode==='cloud')return;
  mode='local';libReady=true;S=null;
  try{const x=JSON.parse(localStorage.getItem(STORE));if(x&&Array.isArray(x.books))S=x}catch(e){}
  renderAll();
}
async function boot(){
  if(!sb){$('#offline-btn').hidden=true;return startLocal()}
  sb.auth.onAuthStateChange((event,session)=>{
    // Supabase recomienda no esperar a otras llamadas dentro de este aviso
    // Llegó desde el enlace del correo: se pide la contraseña nueva antes de dejarle seguir
    if(event==='PASSWORD_RECOVERY'){recovering=true;setTimeout(()=>{setAuthMode('newpass');renderAll();$('#a-pass').focus()},0)}
    if(session&&(event==='SIGNED_IN'||event==='INITIAL_SESSION'))setTimeout(()=>startCloud(session.user),0);
    else if(event==='INITIAL_SESSION'&&!session)setTimeout(showAuth,0);
    else if(event==='SIGNED_OUT')setTimeout(()=>{resetState();showAuth()},0);
  });
}

document.querySelectorAll('.spines').forEach(el=>el.innerHTML=Array.from({length:16},(_,i)=>{const [bg]=COVERS[(i*7)%COVERS.length];
  return `<div class="${i===11?'lean':''}" style="background:${bg};height:${55+((i*37)%45)}%;flex-grow:${1+(i*3)%3};animation-delay:${i*30}ms"></div>`}).join(''));
applyTheme(getTheme());
go(location.hash.slice(1));
window.addEventListener('hashchange',()=>go(location.hash.slice(1)));
renderAll();
boot();
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').then(watchUpdates).catch(()=>{});

/* ---------- Actualizaciones ----------
   1. Web: cada cambio publicado llega solo; si la app estaba abierta, se avisa con «Hay una versión nueva · Actualizar».
   2. APK: si hay una APK más nueva (descargas/version.json) que la instalada, «Nueva versión de la app · Actualizar» la descarga
      y Android la instala encima, sin perder nada (misma firma). */
// (updWeb y updApk se declaran arriba, junto a APK_URL)
function watchUpdates(reg){
  let had=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!had){had=true;return}updWeb=true;renderUpdate()});
  const check=()=>{reg.update().catch(()=>{});checkApk()};
  setInterval(check,30*60e3);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)check()});
  checkApk();
}
async function checkApk(){
  if(!IS_TWA&&!NATIVE)return;
  try{const v=await fetch('descargas/version.json',{cache:'no-store'}).then(r=>r.json());
    updApk=+v.apk>APK_VER?v:null;renderUpdate()}catch(e){}
}
// En «Tu cuenta» (solo dentro de la app): qué versión hay instalada y un botón para buscar una nueva
function appVerHTML(){
  if(!IS_TWA&&!NATIVE)return '';
  const st=updApk?`<a class="btn wide" href="${apkUrl()}" download="Marcapaginapp.apk">📲 Instalar la versión ${+updApk.apk}</a>`
    :`<button class="btn ghost wide" data-apkcheck>🔄 Buscar actualizaciones</button>${apkChecked?'<p class="muted small">✓ Tienes la última versión.</p>':''}`;
  return `<div class="stack-8"><b>Versión de la app: ${APK_VER}</b>${st}</div>`;
}
function renderUpdate(){
  const box=$('#upd-banner');if(!box)return;
  if(updApk)box.innerHTML=`<a class="cta-main" href="${apkUrl()}" download="Marcapaginapp.apk"><span aria-hidden="true">📲</span><span><b>Nueva versión de la app · Actualizar</b>
    <small>${esc(updApk.notas||'Toca para descargarla. Al abrirla, Android la instala encima y no pierdes nada.')}</small></span></a>`;
  else if(updWeb)box.innerHTML=`<button class="cta-main" data-updreload><span aria-hidden="true">✨</span><span><b>Hay una versión nueva · Actualizar</b>
    <small>Toca para cargar las últimas novedades.</small></span></button>`;
  box.hidden=!(updApk||updWeb);
}
