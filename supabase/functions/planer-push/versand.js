// Erinnerungen zustellen. Der Server kennt nur Zeitpunkt, Zustelladresse und verschlüsselten Text.
import { schau, gueltig, zu } from './wach.js';

const HEX64 = /^[0-9a-f]{64}$/, B64 = /^[\w-]{100,1600}$/, MAX = 300, TAG = 864e5;
const HOSTS = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.notify\.windows\.com)$/;
const bad = { status: 400, body: { error: 'input' } }, ok = { status: 200, body: { ok: true } };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const utf = s => new TextEncoder().encode(s), ES = { name: 'ECDSA', namedCurve: 'P-256' };
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', utf(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Nur echte Push-Dienste, sonst ließe sich der Server auf fremde Adressen ansetzen
const service = e => { try { const u = new URL(e); return typeof e === 'string' && e.length < 1000 && u.protocol === 'https:' && !u.port && !u.username && HOSTS.test(u.hostname); } catch { return false; } };
const entry = (x, now) => x && Number.isSafeInteger(x.a) && Number.isSafeInteger(x.u) && x.a > now - 12e4 && x.a < now + 15 * TAG && x.u >= x.a && x.u < x.a + 6 * 36e5 && typeof x.b === 'string' && B64.test(x.b);

async function keys(db) {
  const have = await db.key();
  if (have) return have;
  const pair = await crypto.subtle.generateKey(ES, true, ['sign', 'verify']);
  await db.setKey({ jwk: await crypto.subtle.exportKey('jwk', pair.privateKey), pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) });
  return db.key(); // bei gleichzeitigem Start gilt der zuerst gespeicherte
}
export async function pass(origin, { jwk, pub }, sub, now = Date.now()) {
  const part = o => b64(utf(JSON.stringify(o))), head = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: origin, exp: Math.floor(now / 1000) + 12 * 3600, sub });
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('jwk', jwk, ES, false, ['sign']), utf(head));
  return `vapid t=${head}.${b64(sig)}, k=${pub}`;
}
// Eine Mitteilung zustellen. true: angekommen, null: Gerät hat sich abgemeldet
async function stelle(row, x, auth, db, send) {
  const now = Date.now();
  const go = () => send(row.endpoint, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { Authorization: auth, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: String(Math.ceil((x.u - now) / 1000)), Urgency: 'high' }, body: Uint8Array.from(atob(x.b.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)) }).then(r => r.status, () => 0);
  let s = await go();
  if (!s || s >= 500 || s === 429) { await new Promise(r => setTimeout(r, 1500)); s = await go(); }
  if (s === 404 || s === 410) { console.log('Zustellung', s); await db.del(row.id, row.endpoint); return null; }
  if (s >= 200 && s < 300) return true;
  console.log('Zustellung', s);
  return false;
}
async function tick(db, sub, send) {
  const rows = await db.claim(), wach = await db.wachHolen().catch(() => []); // die Erinnerungen gehen vor
  if (!rows.length && !wach.length) return ok;
  const key = await keys(db);
  let sent = 0, failed = 0;
  const schicke = async (row, x, auth) => { const r = await stelle(row, x, auth, db, send); if (r) sent++; else failed++; return r; };
  await Promise.all(rows.map(async row => {
    const auth = await pass(new URL(row.endpoint).origin, key, sub);
    for (const x of row.due) if (x.u > Date.now() && await schicke(row, x, auth) === null) return; // zu spät ist nichts mehr wert
  }));
  // Ein Fehler bei einem Gerät hält die anderen nicht auf
  await Promise.allSettled(wach.map(async row => schau(row, db, send, async x => schicke(row, x, await pass(new URL(row.endpoint).origin, key, sub)))));
  return { status: 200, body: { ok: true, sent, failed } };
}
export async function handle(q, db, sub, send = fetch) {
  if (!q || typeof q !== 'object') return bad;
  if (q.op === 'key') return { status: 200, body: { key: (await keys(db)).pub } };
  if (q.op === 'tick') return tick(db, sub, send);
  if (typeof q.token !== 'string' || !HEX64.test(q.token)) return bad;
  const id = await sha(q.token), now = Date.now();
  if (q.op === 'del') { await db.del(id); return ok; }
  if (q.op !== 'put' || !service(q.endpoint) || !Array.isArray(q.queue) || q.queue.length > 81 || !q.queue.every(x => entry(x, now)) || q.wach && !gueltig(q.wach, now)) return bad;
  if (!await db.has(id)) {
    await db.tidy(); // seit 30 Tagen nicht mehr benutzt
    if (await db.count() >= MAX) return { status: 507, body: { error: 'full' } };
  }
  await db.put(id, q.endpoint, q.queue.map(({ a, u, b }) => ({ a, u, b })));
  // Ohne „wach“ verschwindet der Schlüssel wieder vom Server
  if (!q.wach) await db.wachWeg(id);
  else await db.wachPut(id, { geheim: await zu(db.geheim, id, q.wach.key), tage: q.wach.tage.map(({ k, a, u, b }) => ({ k, a, u, b })), next_at: new Date(Math.max(now, Math.min(...q.wach.tage.map(x => x.a)))).toISOString() });
  return ok;
}
