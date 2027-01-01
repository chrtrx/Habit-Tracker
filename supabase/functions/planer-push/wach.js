// Morgens auf neue Werte achten: Ändern sich Schlaf, HRV, Ruhepuls oder Form spürbar, geht das Briefing nochmal raus.
// Den Text kennt der Server auch hier nicht, er schickt nur das vom Gerät verschlüsselte Briefing. Die Werte trägt das Gerät beim Eintreffen ein.
const utf = s => new TextEncoder().encode(s), b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))), un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const MAXIMAL = 3;
// Siegelschlüssel aus einem Geheimnis, das nur die Funktion kennt. Die Datenbank allein verrät nichts
const siegel = async g => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: utf('planer-push-wach') }, await crypto.subtle.importKey('raw', utf(g), 'HKDF', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
export async function zu(g, id, wert) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: utf(id) }, await siegel(g), utf(JSON.stringify(wert))));
  return b64(iv) + '.' + b64(c);
}
export async function auf(g, id, t) {
  try { const [iv, c] = t.split('.').map(un64); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: utf(id) }, await siegel(g), c))); } catch { return null; }
}

const TAG = 864e5;
export const gueltig = (w, now) => w && typeof w.key === 'string' && /^[\w-]{3,100}$/.test(w.key) && Array.isArray(w.tage) && w.tage.length > 0 && w.tage.length <= 11
  && w.tage.every(x => x && /^\d{4}-\d\d-\d\d$/.test(x.k) && Number.isSafeInteger(x.a) && Number.isSafeInteger(x.u) && x.a > now - TAG && x.a < now + 15 * TAG && x.u > now && x.u > x.a && x.u - x.a <= 7 * 36e5 && typeof x.b === 'string' && /^[\w-]{100,1600}$/.test(x.b));

// Was sich lohnt: etwas ist neu da oder weicht deutlich ab
export function spuerbar(alt, neu) {
  const weg = (f, n) => neu[f] != null && (alt[f] == null ? f !== 'f' : Math.abs(neu[f] - alt[f]) >= n);
  return weg('s', 600) || weg('h', 5) || weg('r', 3) || weg('f', 3);
}
async function werte(key, k, hole) {
  const r = await hole(`https://intervals.icu/api/v1/athlete/0/wellness?oldest=${k}&newest=${k}`, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key) }, redirect: 'manual', signal: AbortSignal.timeout(9000) });
  if (r.status === 401 || r.status === 403) return 'gesperrt';
  if (r.status !== 200) return null;
  const x = (await r.json()).find(x => x.id === k) || {}, z = v => v > 0 ? Math.round(v) : null;
  return { s: z(x.sleepSecs), h: z(x.hrv), r: z(x.restingHR), f: x.ctl != null && x.atl != null ? Math.round(x.ctl) - Math.round(x.atl) : null };
}
// zeile: eine fällige Zeile, stelle: schickt { a, u, b } an das Gerät
export async function schau(zeile, db, hole, stelle, now = Date.now()) {
  const heute = zeile.tage.find(x => x.a <= now && now < x.u), rest = zeile.tage.filter(x => x.u > now), naechster = rest.find(x => x.a > now);
  const ruhe = { stand: null, tag: null, n: 0, tage: rest, next_at: naechster ? new Date(naechster.a).toISOString() : null };
  if (!heute) return db.wachSetze(zeile.id, ruhe);
  let n = zeile.tag === heute.k ? zeile.n : 0;
  if (n >= MAXIMAL) return db.wachSetze(zeile.id, { ...ruhe, tag: heute.k, n });
  const key = await auf(db.geheim, zeile.id, zeile.geheim), neu = key && await werte(key, heute.k, hole);
  if (!key || neu === 'gesperrt') return db.wachWeg(zeile.id); // Schlüssel gilt nicht mehr
  if (!neu) return; // intervals.icu antwortet nicht, in 5 Minuten wieder
  const alt = zeile.tag === heute.k && zeile.stand && await auf(db.geheim, zeile.id, zeile.stand);
  let gemeldet = alt ? alt.g : neu; // der erste Blick kommt zusammen mit dem Briefing und meldet nichts
  // Erst melden, wenn die Werte zweimal gleich waren: Die Uhr überträgt oft in mehreren Schritten
  if (alt && spuerbar(alt.g, neu) && JSON.stringify(alt.v) === JSON.stringify(neu) && await stelle(heute)) { gemeldet = neu; n++; }
  await db.wachSetze(zeile.id, { tag: heute.k, n, stand: await zu(db.geheim, zeile.id, { g: gemeldet, v: neu }) });
}
