const CACHE = 'planer-v31';
const FONTS = 'planer-fonts-v1';
const ASSETS = ['./', './index.html', './app.css', './dunkel.css', './modus.js', './wetter.js', './doto.woff2', './fitness.js', './app.js', './intervals.js', './kalender.js', './koerper.js', './eintragen.js', './zeitstrahl.js', './heute.js', './mindmap.js', './geheim.js', './eingabe.js', './widget.js', './erinnern.js', './claude.js', './abgleich.js', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== FONTS).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const { origin, hostname } = new URL(e.request.url);

  if (hostname === 'fonts.googleapis.com' || hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(e.request);
      if (hit) return hit;
      const resp = await fetch(e.request);
      if (resp.ok || resp.type === 'opaque') c.put(e.request, resp.clone());
      return resp;
    }));
    return;
  }
  if (origin !== self.location.origin) return;

  // Erst Netz, dann Cache: Updates sind sofort da, offline läuft die letzte Version.
  // Bei schlechtem Empfang springt nach 3 s der Cache ein.
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    net.catch(() => {});
    const cached = await cache.match(e.request, { ignoreSearch: true });
    if (!cached) return net;
    const slow = new Promise(r => setTimeout(() => r(cached), 3000));
    return Promise.race([net.then(r => r.ok ? r : cached, () => cached), slow]);
  })());
});

// Erinnerungen. Neuere iPhones zeigen sie selbst an, dieser Weg gilt für alle anderen.
self.addEventListener('push', e => {
  let n = {};
  try { n = e.data.json().notification || {}; } catch { /* unlesbar, trotzdem etwas zeigen, sonst sperrt iOS die Mitteilungen */ }
  e.waitUntil(self.registration.showNotification(n.title || 'Planer', { body: n.body || 'Gleich steht etwas an', tag: n.tag, lang: 'de', icon: './icon-192.png', data: { url: n.navigate || './index.html' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './index.html', self.registration.scope).href;
  e.waitUntil((async () => {
    const [w] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (!w) return self.clients.openWindow(url);
    await w.focus().catch(() => {});
    w.postMessage({ timer: url });
  })());
});
