const CACHE = 'planer-v73';
const FONTS = 'planer-fonts-v1';
const ASSETS = ['./', './index.html', './app.css', './dunkel.css', './modus.js', './wetter.js', './doto.woff2', './fitness.js', './app.js', './intervals.js', './kalender.js', './koerper.js', './bereit.js', './eintragen.js', './eintrag.js', './termin.js', './zeitstrahl.js', './neu.js', './heute.js', './woche.js', './ansichten.js', './einheit.js', './brett.js', './mindmap.js', './karte.js', './geheim.js', './eingabe.js', './widget.js', './erinnern.js', './briefing.js', './claude.js', './abgleich.js', './aufgaben.js', './geraete.js', './manifest.json', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];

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

  // Erst Cache, damit die App ohne Warten startet. Eine neue Version bringt ein neuer CACHE-Name:
  // Der Browser sieht bei jedem Öffnen nach sw.js, und app.js lädt dann einmal neu.
  const netz = async () => { const r = await fetch(e.request, { cache: 'no-cache' }); if (r.ok) await (await caches.open(CACHE)).put(e.request, r.clone()); return r; };
  const da = caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true }));
  e.respondWith(da.then(hit => hit || netz()));
  // Nach dem Start in Ruhe abgleichen, falls beim Einrichten eine veraltete Datei dabei war
  e.waitUntil(da.then(hit => hit && new Promise(r => setTimeout(r, 4000)).then(netz)).catch(() => {}));
});

// Erinnerungen. Neuere iPhones zeigen sie selbst an, dieser Weg gilt für alle anderen.
self.addEventListener('push', e => {
  let n = {}, b = null;
  try { const j = e.data.json(); n = j.notification || {}; b = j.brief; } catch { /* unlesbar, trotzdem etwas zeigen, sonst sperrt iOS die Mitteilungen */ }
  const show = body => self.registration.showNotification(n.title || 'Planer', { body: body || 'Gleich steht etwas an', tag: n.tag, ...(n.renotify && n.tag ? { renotify: true } : {}), lang: 'de', icon: './icon-192.png', data: { url: n.navigate || './index.html' } });
  e.waitUntil(!b ? show(n.body) : koerper(b.k).catch(() => []).then(l => { const t = String(n.body || '').split('\n'); t.splice(b.n, 0, ...l); return show(t.join('\n')); }));
});

// Fürs Briefing: Schlaf, Ruhepuls und Form frisch von intervals.icu, verglichen mit den letzten 30 Tagen
const schluessel = () => new Promise((ok, no) => {
  const r = indexedDB.open('planer-sw', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onerror = () => no(r.error);
  r.onsuccess = () => { const q = r.result.transaction('kv').objectStore('kv').get('intervals'); q.onsuccess = () => { r.result.close(); ok(q.result); }; q.onerror = () => no(q.error); };
});
async function koerper(k) {
  const key = await schluessel();
  if (!key) return [];
  const [y, m, d] = k.split('-').map(Number), from = new Date(Date.UTC(y, m - 1, d - 30)).toISOString().slice(0, 10);
  const r = await fetch(`https://intervals.icu/api/v1/athlete/0/wellness?oldest=${from}&newest=${k}`, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key) }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) return [];
  const rows = (await r.json()).filter(x => x.id <= k).sort((a, b) => a.id.localeCompare(b.id)), now = rows.find(x => x.id === k) || {}, old = rows.filter(x => x.id < k), out = [];
  const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
  // 1 höher, -1 niedriger als sonst, 0 im üblichen Bereich, null ohne genug Werte
  const off = f => { const l = old.map(x => x[f]).filter(v => v > 0); if (l.length < 7) return null; const a = mean(l), s = Math.sqrt(mean(l.map(v => (v - a) ** 2))); return now[f] > a + s ? 1 : now[f] < a - s ? -1 : 0; };
  const wort = o => o == null ? '' : ', ' + (o > 0 ? 'höher als sonst' : o < 0 ? 'niedriger als sonst' : 'normal');
  if (now.sleepSecs > 0) { const t = Math.round(now.sleepSecs / 60); out.push(`Schlaf: ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')} h, ${t >= 420 ? 'gut' : t >= 360 ? 'okay' : 'kurz'}`); }
  else if (old.slice(-7).some(x => x.sleepSecs > 0)) out.push('Schlaf: noch nicht von der Uhr übertragen');
  if (now.restingHR > 0) out.push(`Ruhepuls: ${Math.round(now.restingHR)}${wort(off('restingHR'))}`);
  if (now.hrv > 0 && off('hrv')) out.push(`HRV: ${Math.round(now.hrv)}${wort(off('hrv'))}`);
  const f = rows.findLast(x => x.ctl != null && x.atl != null);
  // Grenzen wie in fitness.js
  if (f) { const v = Math.round(f.ctl) - Math.round(f.atl); out.push(`Form: ${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}, ${v < -30 ? 'gönn dir Ruhe' : v < -10 ? 'du trainierst wirksam' : v < 5 ? 'ausgeglichen' : v < 20 ? 'deine Beine sind frisch' : 'sehr ausgeruht'}`); }
  return out;
}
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
