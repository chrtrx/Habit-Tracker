// Eine Aufgabenliste, die das iPhone als CalDAV-Account einbindet und die der Planer über JSON abgleicht.
// Der Zugang ist ein langes Zufallspasswort, der Server kennt davon nur den SHA-256.
import ICAL from 'npm:ical.js@2.2.1';

const PASS = /^[a-z2-9]{24}$/, NAME = /^[\w.@%+~=-]{1,180}$/, MAXICS = 1e5, MAXROWS = 2000, MAXKONTEN = 200;
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
// Bindestriche und Leerzeichen aus dem Abtippen stören nicht
export const konto = async p => { const t = String(p ?? '').toLowerCase().replace(/[\s-]/g, ''); return PASS.test(t) ? sha(t) : ''; };
const p2 = n => String(n).padStart(2, '0');

/* ---- Aufgabe lesen und schreiben. Was Apple sonst noch hineinlegt, bleibt unangetastet ---- */
function auf(ics) {
  const c = new ICAL.Component(ICAL.parse(ics));
  if (c.name !== 'vcalendar') throw new Error('kein Kalender');
  const l = c.getAllSubcomponents('vtodo'), v = l.find(x => !x.hasProperty('recurrence-id')) || l[0];
  if (!v) throw new Error('keine Aufgabe');
  return { c, v };
}
const wann = v => v.getFirstPropertyValue('due') || v.getFirstPropertyValue('dtstart');
export function lies(ics) {
  const { v } = auf(ics), txt = (n, m) => String(v.getFirstPropertyValue(n) ?? '').slice(0, m), d = wann(v), url = txt('url', 500);
  const o = { t: txt('summary', 200).trim(), n: txt('description', 4000).trim(), url: /^https?:\/\//i.test(url) ? url : '', f: v.getFirstPropertyValue('status') === 'COMPLETED' || v.hasProperty('completed') };
  if (d) {
    const fest = !d.isDate && d.zone && d.zone !== ICAL.Timezone.localTimezone;
    if (fest) o.s = +d.toJSDate();
    else { o.d = `${d.year}-${p2(d.month)}-${p2(d.day)}`; if (!d.isDate) o.z = `${p2(d.hour)}:${p2(d.minute)}`; }
  }
  if (v.hasProperty('rrule')) o.rr = 1;
  if (v.getFirstSubcomponent('valarm')) o.w = 1;
  return o;
}
const utc = ms => ICAL.Time.fromJSDate(new Date(ms), true);
function setzeZeit(v, neu) {
  const alt = wann(v), wieder = v.hasProperty('rrule');
  v.removeAllProperties('due'); v.removeAllProperties('duration');
  const start = v.hasProperty('dtstart');
  v.removeAllProperties('dtstart');
  if (!neu) { v.removeAllProperties('rrule'); v.removeAllSubcomponents('valarm'); return; }
  v.addPropertyWithValue('due', neu);
  if (start || wieder) v.addPropertyWithValue('dtstart', neu.clone());
  if (neu.zone?.tzid && !['UTC', 'floating', 'Z'].includes(neu.zone.tzid)) for (const n of ['due', 'dtstart']) v.getFirstProperty(n)?.setParameter('tzid', neu.zone.tzid);
  // Apples Hinweis zu einer festen Uhrzeit wandert mit
  const weit = alt && !alt.isDate && !neu.isDate ? neu.toJSDate() - alt.toJSDate() : 0;
  if (weit) for (const a of v.getAllSubcomponents('valarm')) { const t = a.getFirstPropertyValue('trigger'); if (t instanceof ICAL.Time) a.updatePropertyWithValue('trigger', utc(+t.toJSDate() + weit)); }
}
export function schreib(ics, uid, f) {
  let c, v;
  if (ics) ({ c, v } = auf(ics));
  else {
    c = new ICAL.Component('vcalendar'); v = new ICAL.Component('vtodo');
    c.addPropertyWithValue('version', '2.0'); c.addPropertyWithValue('prodid', '-//Planer//Erinnerungen//DE');
    c.addSubcomponent(v);
    v.addPropertyWithValue('uid', uid); v.addPropertyWithValue('created', utc(Date.now())); v.addPropertyWithValue('status', 'NEEDS-ACTION');
  }
  const text = (n, w, m) => { if (w) v.updatePropertyWithValue(n, String(w).slice(0, m)); else v.removeAllProperties(n); };
  if ('t' in f) text('summary', f.t || 'Erinnerung', 200);
  if ('n' in f) text('description', f.n, 4000);
  if ('url' in f) { v.removeAllProperties('url'); if (/^https?:\/\//i.test(f.url || '')) v.addPropertyWithValue('url', String(f.url).slice(0, 500)); }
  if ('d' in f) setzeZeit(v, Number.isFinite(f.s) ? utc(f.s) : f.d ? ICAL.Time.fromDateString(f.d) : null);
  if ('al' in f) {
    v.removeAllSubcomponents('valarm');
    const d = wann(v);
    if (Number.isInteger(f.al) && d && !d.isDate) {
      const a = new ICAL.Component('valarm');
      a.addPropertyWithValue('action', 'DISPLAY'); a.addPropertyWithValue('description', 'Erinnerung'); a.addPropertyWithValue('trigger', utc(+d.toJSDate() - f.al * 6e4));
      v.addSubcomponent(a);
    }
  }
  if ('f' in f) {
    const r = f.f && v.getFirstPropertyValue('rrule'), d = wann(v);
    let next = null;
    if (r && d) { const it = r.iterator(d.clone()); for (let i = 0, n; i < 3 && (n = it.next()); i++) if (n.compare(d) > 0) { next = n; break; } }
    if (next) setzeZeit(v, next); // wiederkehrend: abhaken heißt, der nächste Termin ist dran
    else {
      v.removeAllProperties('completed'); v.removeAllProperties('percent-complete');
      v.updatePropertyWithValue('status', f.f ? 'COMPLETED' : 'NEEDS-ACTION');
      if (f.f) { v.addPropertyWithValue('completed', utc(Date.now())); v.addPropertyWithValue('percent-complete', 100); }
    }
  }
  v.updatePropertyWithValue('dtstamp', utc(Date.now())); v.updatePropertyWithValue('last-modified', utc(Date.now()));
  return c.toString() + '\r\n';
}

/* ---- Der Planer: anlegen, abgleichen, löschen ---- */
const feld = f => f && typeof f === 'object' && !Array.isArray(f) && (f.d == null || f.d === '' || /^\d{4}-\d\d-\d\d$/.test(f.d));
async function stand(db, id, k, ok) {
  const items = (await db.rows(id)).map(z => { if (z.gone) return { u: z.name, r: z.rev, x: 1 }; try { return { u: z.name, r: z.rev, ...lies(z.ics) }; } catch { return null; } }).filter(Boolean);
  return { status: 200, body: { items, ok, iphone: k.dav_at || null, haken: !!k.haken } };
}
export async function planer(q, db) {
  const bad = { status: 400, body: { error: 'input' } };
  const id = q && typeof q === 'object' ? await konto(q.token) : '';
  if (!id) return bad;
  let k = await db.konto(id);
  if (q.op === 'an') {
    if (!k) {
      await db.tidy();
      if (await db.zahl() >= MAXKONTEN) return { status: 507, body: { error: 'full' } };
      await db.neu(id); k = {};
    }
    return stand(db, id, k, []);
  }
  if (q.op === 'aus') { if (k) await db.weg(id); return { status: 200, body: { ok: true } }; }
  if (q.op !== 'stand' || q.ops != null && (!Array.isArray(q.ops) || q.ops.length > 100)) return bad;
  if (!k) return { status: 404, body: { error: 'none' } };
  await db.da(id, 'planer_at', k.planer_at);
  const ok = [], ops = q.ops || [];
  if (ops.length) {
    const da = new Map((await db.rows(id)).map(z => [z.name, z]));
    let platz = MAXROWS - [...da.values()].filter(z => !z.gone).length;
    for (const o of ops) {
      if (!o || typeof o.u !== 'string' || !NAME.test(o.u) || !o.del && !feld(o.f)) return bad;
      const z = da.get(o.u);
      if (o.del) { if (!z || z.gone || z.rev === o.r && await db.put(id, o.u, '', true, z.rev)) ok.push(o.u); continue; }
      if (z && !z.gone ? z.rev !== o.r : o.r || platz <= 0) continue; // inzwischen anders: der Planer schaut neu
      let ics; try { ics = schreib(z?.gone ? '' : z?.ics, o.u, o.f); } catch { continue; }
      if (await db.put(id, o.u, ics, false, z?.rev ?? null)) { ok.push(o.u); if (!z || z.gone) platz--; }
    }
  }
  return stand(db, id, k, ok);
}

/* ---- Das iPhone: CalDAV ---- */
const DAV = 'DAV:', CAL = 'urn:ietf:params:xml:ns:caldav', CS = 'http://calendarserver.org/ns/', AP = 'http://apple.com/ns/ical/';
const esc = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
const unesc = s => s.replace(/&(?:#(\d{1,6})|#x([\da-f]{1,6})|(amp|lt|gt|quot|apos));/gi, (_, d, h, n) => n ? { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[n.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, d ? +d : parseInt(h, 16))));
const HEAD = { DAV: '1, 3, calendar-access', 'Cache-Control': 'no-store' };
const text = (status, body = '', h = {}) => ({ status, body, headers: { ...HEAD, ...h } });
const KEIN = text(401, '', { 'WWW-Authenticate': 'Basic realm="Planer Erinnerungen", charset="UTF-8"' });

// Welche Eigenschaften werden verlangt? Liefert [Namensraum, Name]
function wunsch(xml) {
  const ns = {}; for (const m of xml.matchAll(/xmlns(?::([\w.-]+))?\s*=\s*["']([^"']*)["']/g)) ns[m[1] || ''] = unesc(m[2]);
  const b = [...xml.matchAll(/<(?:[\w.-]+:)?prop(?:\s[^>]*)?>([\s\S]*?)<\/(?:[\w.-]+:)?prop\s*>/g)].map(m => m[1]).join('');
  const out = []; let tief = 0;
  for (const m of b.matchAll(/<(\/?)(?:([\w.-]+):)?([\w.-]+)([^>]*?)(\/?)>/g)) {
    if (m[1]) { tief--; continue; }
    if (tief === 0 && out.length < 80) { const lokal = /xmlns\s*=\s*["']([^"']*)["']/.exec(m[4]); out.push([!m[2] && lokal ? unesc(lokal[1]) : ns[m[2] || ''] ?? '', m[3]]); }
    if (!m[5]) tief++;
  }
  return out;
}
const antwort = (href, liste, werte) => {
  const da = [], fehlt = [];
  for (const [n, l] of liste) { const w = werte[n + l]; (w == null ? fehlt : da).push(`<x:${l} xmlns:x="${esc(n)}">${w ?? ''}</x:${l}>`); }
  const stat = (l, s) => l.length ? `<d:propstat><d:prop>${l.join('')}</d:prop><d:status>HTTP/1.1 ${s}</d:status></d:propstat>` : '';
  return `<d:response><d:href>${esc(href)}</d:href>${stat(da, '200 OK')}${stat(fehlt, '404 Not Found')}${da.length || fehlt.length ? '' : '<d:propstat><d:prop/><d:status>HTTP/1.1 200 OK</d:status></d:propstat>'}</d:response>`;
};
const multi = l => text(207, `<?xml version="1.0" encoding="utf-8"?>\n<d:multistatus xmlns:d="DAV:" xmlns:c="${CAL}">${l.join('')}</d:multistatus>`, { 'Content-Type': 'application/xml; charset=utf-8' });
const tag = r => `"${r}"`, etag = s => String(s || '').replace(/^\s*W\//, '').replace(/(-gzip|-br)?"\s*$/, '"').trim();

// base: Pfad der Funktion von außen, pfad: Rest dahinter
export async function dav({ method, base, pfad, auth, depth, ifMatch, ifNone, body }, db) {
  let pw = ''; try { pw = atob(/^Basic\s+(\S+)$/i.exec(auth || '')[1]).split(':').slice(1).join(':'); } catch { return KEIN; }
  const id = await konto(pw), k = id && await db.konto(id);
  if (!k) return KEIN;
  await db.da(id, 'dav_at', k.dav_at);
  const ICH = base + '/nutzer/', HEIM = base + '/listen/', LISTE = base + '/listen/aufgaben/', p = pfad.replace(/\/*$/, '/');
  const m = /^\/listen\/aufgaben\/([^/]+)\.ics$/.exec(pfad);
  let name = ''; if (m) { try { name = decodeURIComponent(m[1]); } catch { return text(400); } if (!NAME.test(name)) return text(403); }
  if (method === 'OPTIONS') return text(200, '', { Allow: 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT' });

  const h = x => `<d:href xmlns:d="DAV:">${esc(x)}</d:href>`;
  const recht = ['read', 'write', 'write-properties', 'write-content', 'bind', 'unbind', 'read-current-user-privilege-set'].map(r => `<d:privilege xmlns:d="DAV:"><d:${r}/></d:privilege>`).join('');
  const alle = { [DAV + 'current-user-principal']: h(ICH), [DAV + 'principal-URL']: h(ICH), [DAV + 'owner']: h(ICH), [DAV + 'principal-collection-set']: h(ICH), [CAL + 'calendar-home-set']: h(HEIM), [CAL + 'calendar-user-address-set']: h(ICH), [DAV + 'current-user-privilege-set']: recht };
  const ordner = (typ = '') => `<d:collection xmlns:d="DAV:"/>${typ}`;
  const satz = (z, mit) => ({ [DAV + 'getetag']: esc(tag(z.rev)), [DAV + 'getcontenttype']: 'text/calendar; charset=utf-8; component=VTODO', [DAV + 'resourcetype']: '', [DAV + 'getcontentlength']: String(new TextEncoder().encode(z.ics).length), [DAV + 'current-user-privilege-set']: recht, [DAV + 'owner']: h(ICH), ...(mit ? { [CAL + 'calendar-data']: esc(z.ics) } : {}) });
  const ort = z => LISTE + encodeURIComponent(z.name) + '.ics';
  const listenWerte = zeilen => ({ ...alle, [DAV + 'resourcetype']: ordner(`<c:calendar xmlns:c="${CAL}"/>`), [DAV + 'displayname']: 'Planer', [CS + 'getctag']: esc(tag(Math.max(0, ...zeilen.map(z => z.rev)))),
    [AP + 'calendar-color']: '#FF6A2BFF', [AP + 'calendar-order']: '1', [CAL + 'supported-calendar-component-set']: `<c:comp xmlns:c="${CAL}" name="VTODO"/>`, [CAL + 'max-resource-size']: String(MAXICS),
    [DAV + 'supported-report-set']: ['calendar-multiget', 'calendar-query'].map(r => `<d:supported-report xmlns:d="DAV:"><d:report><c:${r} xmlns:c="${CAL}"/></d:report></d:supported-report>`).join('') });

  if (method === 'PROPFIND') {
    const w = wunsch(body), tief = depth !== '0';
    const l = w.length ? w : [[DAV, 'resourcetype'], [DAV, 'displayname'], [DAV, 'getetag'], [DAV, 'getcontenttype'], [DAV, 'current-user-principal']];
    if (p === '/') return multi([antwort(base + '/', l, { ...alle, [DAV + 'resourcetype']: ordner(), [DAV + 'displayname']: 'Planer' })]);
    if (p === '/nutzer/') return multi([antwort(ICH, l, { ...alle, [DAV + 'resourcetype']: ordner('<d:principal xmlns:d="DAV:"/>'), [DAV + 'displayname']: 'Planer' })]);
    if (p === '/listen/') return multi([antwort(HEIM, l, { ...alle, [DAV + 'resourcetype']: ordner(), [DAV + 'displayname']: 'Planer' }), ...(tief ? [antwort(LISTE, l, listenWerte(await db.rows(id)))] : [])]);
    if (p === '/listen/aufgaben/') { const z = await db.rows(id); return multi([antwort(LISTE, l, listenWerte(z)), ...(tief ? z.filter(x => !x.gone).map(x => antwort(ort(x), l, satz(x))) : [])]); }
    if (m) { const z = await db.row(id, name); return z && !z.gone ? multi([antwort(ort(z), l, satz(z))]) : text(404); }
    return text(404);
  }
  if (method === 'REPORT' && p === '/listen/aufgaben/') {
    const w = wunsch(body), z = (await db.rows(id)).filter(x => !x.gone);
    if (/<(?:[\w.-]+:)?calendar-multiget[\s>]/.test(body)) {
      const da = new Map(z.map(x => [x.name, x]));
      return multi([...body.matchAll(/<(?:[\w.-]+:)?href[^>]*>([^<]*)</g)].slice(0, MAXROWS).map(x => {
        const r = unesc(x[1]).trim(); let n = ''; try { n = decodeURIComponent(/([^/]+)\.ics$/.exec(r)[1]); } catch { /* fremder Pfad */ }
        const y = da.get(n);
        return y ? antwort(ort(y), w, satz(y, true)) : `<d:response><d:href>${esc(r)}</d:href><d:status>HTTP/1.1 404 Not Found</d:status></d:response>`;
      }));
    }
    if (/<(?:[\w.-]+:)?calendar-query[\s>]/.test(body)) return multi(/name\s*=\s*["']VEVENT["']/.test(body) ? [] : z.map(x => antwort(ort(x), w, satz(x, true))));
    return text(403, `<?xml version="1.0"?><d:error xmlns:d="DAV:"><d:supported-report/></d:error>`, { 'Content-Type': 'application/xml; charset=utf-8' });
  }
  // Farbe und Reihenfolge der Liste merkt sich das iPhone selbst
  if (method === 'PROPPATCH') { const w = wunsch(body); return multi([antwort(base + pfad, w, Object.fromEntries(w.map(([n, l]) => [n + l, ''])))]); }
  if (!m) return text(['GET', 'HEAD', 'PUT', 'DELETE'].includes(method) ? 403 : 405);

  const z = await db.row(id, name), da = z && !z.gone;
  if (method === 'GET' || method === 'HEAD') return da ? text(200, method === 'GET' ? z.ics : '', { ETag: tag(z.rev), 'Content-Type': 'text/calendar; charset=utf-8' }) : text(404);
  if (method !== 'PUT' && method !== 'DELETE') return text(405);
  if (ifNone && da || ifMatch && (!da || etag(ifMatch) !== '*' && etag(ifMatch) !== tag(z.rev))) return text(412);
  if (method === 'DELETE') { if (!da) return text(404); return text(await db.put(id, name, '', true, z.rev) ? 204 : 412); }
  if (body.length > MAXICS) return text(413);
  let neu; try { neu = lies(body); } catch { return text(403, `<?xml version="1.0"?><d:error xmlns:d="DAV:"><c:supported-calendar-component xmlns:c="${CAL}"/></d:error>`, { 'Content-Type': 'application/xml; charset=utf-8' }); }
  if (!da && (await db.rows(id)).filter(x => !x.gone).length >= MAXROWS) return text(507);
  const rev = await db.put(id, name, body, false, z?.rev ?? null);
  if (!rev) return text(412);
  if (neu.f && da && !lies(z.ics).f && !k.haken) await db.haken(id); // Abhaken auf dem iPhone kam zum ersten Mal an
  return text(da ? 204 : 201, '', { ETag: tag(rev) });
}
