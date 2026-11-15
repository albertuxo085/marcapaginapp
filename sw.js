// Permite instalar la app y abrirla sin conexión. Siempre intenta la red primero
// para que cada publicación nueva llegue al momento; la caché solo sirve de respaldo.
const CACHE = 'marcapaginas-v24';
const SHELL = ['./', 'index.html', 'styles.css', 'app.js', 'config.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/descargas/')) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});

// Aviso de mensaje nuevo (lo manda la función «notify» de Supabase, cifrado).
// Trae quién escribe y el principio del mensaje; si llega vacío, se muestra un aviso genérico.
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (err) { p = {}; }
  e.waitUntil(self.registration.showNotification(p.title || 'Marcapaginapp', {
    body: p.body || '💬 Tienes mensajes nuevos de tus amigos',
    icon: 'icons/icon-192.png',
    badge: 'icons/badge.png',
    tag: p.tag || 'mensajes',
    renotify: true,
    timestamp: p.at ? Date.parse(p.at) : Date.now(),
    data: { url: p.url || './#mensajes' },
  }));
});
// Al tocar el aviso se abre la app en «Mensajes» (o se trae al frente si ya estaba abierta)
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const win = list.find(c => c.url.startsWith(self.registration.scope));
    if (win) { win.navigate(url).catch(() => {}); return win.focus(); }
    return self.clients.openWindow(url);
  }));
});
