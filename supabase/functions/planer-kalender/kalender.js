import ICAL from 'npm:ical.js@2.2.1';
import { XMLParser } from 'npm:fast-xml-parser@5.12.1';

const MAX = 15e6;
// Einträge des Planers tragen diese Kennung. Alles andere ändert nur aendern(), einzeln und mit Gegenprobe
const OWN = /^planer-[a-z0-9]{4,40}$/;
const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false });
const list = x => x == null ? [] : Array.isArray(x) ? x : [x];
const fail = code => Object.assign(new Error(code), { code });

// Apple-Zugangsdaten gehen ausschließlich an Apple
export function appleUrl(u, base) {
  let url;
  try { url = new URL(String(u).trim().replace(/^webcal:/i, 'https:'), base); } catch { throw fail('link'); }
  if (url.protocol !== 'https:' || url.port || url.username || !/(^|\.)icloud\.com$/.test(url.hostname)) throw fail('link');
  return url;
}

// Freigabe-Links dürfen von jedem Anbieter kommen, aber nur von öffentlichen Adressen.
// Zurück geht immer nur, was sich als Kalender lesen lässt, nie der Rohinhalt.
export function linkUrl(u, base) {
  let url;
  try { url = new URL(String(u).trim().replace(/^(webcals?|http):/i, 'https:'), base); } catch { throw fail('link'); }
  const h = url.hostname;
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !/^[a-z0-9.-]+\.[a-z][a-z0-9-]+$/.test(h) || /\.(local|localhost|internal|intranet|lan|home|corp|arpa)$|(^|\.)supabase\.(co|com|in|red)$/.test(h)) throw fail('link');
  return url;
}

async function call(url, init = {}, check = appleUrl, hops = 0) {
  const r = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location') && hops < 3) {
    await r.body?.cancel();
    return call(check(r.headers.get('location'), url), init, check, hops + 1);
  }
  if (r.status === 401 || r.status === 403) throw fail('login');
  if (!r.ok) throw fail(r.status === 404 ? 'link' : 'apple');
  if (+(r.headers.get('content-length') || 0) > MAX) throw fail('size');
  const text = await r.text();
  if (text.length > MAX) throw fail('size');
  return { text, url };
}

const stamp = t => t.isDate ? t.toString() : t.toUnixTime() * 1000;

// Unlesbare Termine aussortieren, falls der Kalender als Ganzes nicht lesbar ist
function read(ics) {
  try { return ICAL.parse(ics); } catch {
    return ICAL.parse(ics.replace(/^BEGIN:VEVENT\r?\n[\s\S]*?^END:VEVENT\r?\n?/gm, b => { try { ICAL.parse(b); return b; } catch { return ''; } }));
  }
}

// Notiz, Link, Erinnerung und ob der Termin zu einer Serie gehört oder Gäste hat
function mehr(c, h, rid) {
  const voll = String(c.getFirstPropertyValue('description') || ''), n = voll.slice(0, 4000), url = String(c.getFirstPropertyValue('url') || '').slice(0, 500), al = vorher(c);
  return { h, ...(rid != null ? { rid } : {}), ...(n ? { n } : {}), ...(voll.length > 4000 ? { nl: 1 } : {}), ...(url ? { url } : {}), ...(al != null ? { al } : {}), ...(c.hasProperty('attendee') ? { g: 1 } : {}) };
}
// Erste Erinnerung in Minuten vor Beginn
function vorher(c) {
  for (const a of c.getAllSubcomponents('valarm')) {
    const t = a.getFirstProperty('trigger'), v = t?.getFirstValue();
    if (v?.icaltype === 'duration' && t.getParameter('related') !== 'END' && v.toSeconds() <= 0) return Math.round(-v.toSeconds() / 60);
  }
  return null;
}

// Alle Termine im Zeitraum, Serien werden ausgerollt
// file: Dateiname bei Apple. Nur damit gibt es die Angaben, die zum Ändern nötig sind
export function expand(ics, range, calId, file) {
  const root = new ICAL.Component(read(ics)), out = [];
  const groups = new Map();
  for (const c of root.getAllSubcomponents('vevent')) {
    const uid = c.getFirstPropertyValue('uid');
    const g = groups.get(uid) || groups.set(uid, { masters: [], changed: [] }).get(uid);
    (c.hasProperty('recurrence-id') ? g.changed : g.masters).push(c);
  }
  const add = (c, start, end, rid) => {
    const uid = String(c.getFirstPropertyValue('uid') || '');
    if (String(c.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return;
    const day = start.isDate, floating = !day && start.zone === ICAL.Timezone.localTimezone;
    // Ganztägig und ohne Zeitzone: Ortszeit als Text. Sonst: exakter Zeitpunkt.
    const s = day || floating ? start.toString() : stamp(start), e = day || floating ? end.toString() : stamp(end);
    const from = day || floating ? range.from : range.start, to = day || floating ? range.to : range.end;
    if (!(s < to && (e > from || (s === e && s >= from)))) return;
    out.push({ c: calId, t: String(c.getFirstPropertyValue('summary') || 'Termin').slice(0, 200), l: String(c.getFirstPropertyValue('location') || '').slice(0, 200), a: day, s, e, ...(OWN.test(uid) ? { u: uid } : {}), ...(file ? mehr(c, file, rid) : {}) });
  };
  for (const { masters, changed } of groups.values()) {
    try { // ein kaputter Termin soll nicht den ganzen Kalender verhindern
      const moved = new Set(changed.map(c => stamp(c.getFirstPropertyValue('recurrence-id'))));
      for (const c of masters) {
        const ev = new ICAL.Event(c, { exceptions: [] });
        if (!ev.startDate) continue;
        if (!ev.isRecurring()) { add(c, ev.startDate, ev.endDate); continue; }
        const it = ev.iterator();
        for (let i = 0, n; i < 20000 && (n = it.next()); i++) {
          if ((n.isDate ? n.toString() : n.toUnixTime() * 1000 - 864e5) >= (n.isDate ? range.to : range.end)) break;
          if (moved.has(stamp(n))) continue;
          const o = ev.getOccurrenceDetails(n);
          add(c, o.startDate, o.endDate, stamp(n));
        }
      }
      for (const c of changed) {
        const ev = new ICAL.Event(c, { exceptions: [] });
        if (ev.startDate) add(c, ev.startDate, ev.endDate, stamp(c.getFirstPropertyValue('recurrence-id')));
      }
    } catch { continue; }
  }
  return out;
}

const hash = s => { let h = 5381; for (const c of String(s)) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };

async function feed(link) {
  let text;
  try {
    ({ text } = await call(linkUrl(link), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Planer-Kalender/1.0)', Accept: 'text/calendar, */*;q=0.5' } }, linkUrl));
  } catch (e) { throw e.code === 'login' ? fail('link') : e; }
  if (!/^\uFEFF?\s*BEGIN:VCALENDAR/i.test(text)) throw fail('link');
  return text;
}

async function fromLink(link, range, i) {
  const text = await feed(link);
  const id = 'l' + hash(link), name = text.match(/^X-WR-CALNAME[^:]*:(.*)$/mi)?.[1].trim() || 'Kalender';
  const color = text.match(/^X-APPLE-CALENDAR-COLOR[^:]*:(.*)$/mi)?.[1].trim() || '';
  return { calendars: [{ id, name, color, link: i, host: linkUrl(link).hostname }], events: expand(text, range, id) };
}

async function discover({ user, pass }) {
  const bytes = new TextEncoder().encode(user + ':' + pass);
  const auth = 'Basic ' + btoa(String.fromCharCode(...bytes));
  const dav = (method, url, depth, body) => call(url, { method, body: '<?xml version="1.0" encoding="utf-8"?>' + body, headers: { Authorization: auth, Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' } });
  const parse = t => list(xml.parse(t).multistatus?.response).map(r => ({ href: r.href, prop: Object.assign({}, ...list(r.propstat).filter(p => /\b200\b/.test(p.status)).map(p => p.prop)) }));
  const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/" xmlns:s="http://calendarserver.org/ns/"';
  const find = async (url, ask, get) => {
    const r = await dav('PROPFIND', url, '0', `<d:propfind ${NS}><d:prop>${ask}</d:prop></d:propfind>`);
    const href = parse(r.text).map(x => get(x.prop)).find(Boolean);
    if (!href) throw fail('apple');
    return appleUrl(href, r.url);
  };
  const me = await find(appleUrl('https://caldav.icloud.com/'), '<d:current-user-principal/>', p => p['current-user-principal']?.href);
  const home = await find(me, '<c:calendar-home-set/>', p => p['calendar-home-set']?.href);
  const all = await dav('PROPFIND', home, '1', `<d:propfind ${NS}><d:prop><d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/><s:source/></d:prop></d:propfind>`);
  // Erinnerungslisten sind ebenfalls „Kalender“, enthalten aber keine Termine
  const comps = [...all.text.matchAll(/<(?:\w+:)?response\b[\s\S]*?<\/(?:\w+:)?response>/g)].map(m => !/<(?:\w+:)?comp\b/.test(m[0]) || /name=['"]VEVENT['"]/.test(m[0]));
  const found = parse(all.text), type = (r, t) => t in Object(r.prop.resourcetype || {});
  const cals = found.filter((r, i) => type(r, 'calendar') && !type(r, 'subscribed') && comps[i] !== false);
  // Abonnierte Kalender liegen nicht bei Apple, dort steht nur Name, Farbe und Adresse
  const subs = found.filter(r => type(r, 'subscribed') && /^(webcals?|https?):/i.test(r.prop.source?.href || '')).slice(0, 15);
  const canWrite = r => { const p = r.prop['current-user-privilege-set']; return !p || list(p.privilege).some(x => ['all', 'write', 'write-content', 'bind'].some(k => k in Object(x))); };
  const info = r => ({ id: r.href.split('/').filter(Boolean).pop(), name: String(r.prop.displayname || 'Kalender'), color: String(r.prop['calendar-color'] || ''), ...(type(r, 'subscribed') || canWrite(r) ? {} : { ro: true }) });
  return { auth, dav, parse, NS, home, base: all.url, cals, subs, info };
}

// Schreibt oder löscht ausschließlich eigene Blöcke, jeder liegt unter <Kennung>.ics
async function write(account, { calendar, ops }) {
  const { auth, home, base, cals, info } = await discover(account);
  const send = async (method, url, type, body, extra) => {
    const r = await fetch(url, { method, body, redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { Authorization: auth, ...(type ? { 'Content-Type': type + '; charset=utf-8' } : {}), ...extra } });
    await r.body?.cancel();
    return r.status;
  };
  let target = cals.find(r => info(r).id === calendar), dir;
  if (target) {
    if (info(target).ro) throw fail('readonly');
    dir = appleUrl(target.href.replace(/\/?$/, '/'), base);
  } else if (calendar === 'planer') {
    dir = appleUrl('planer/', home.href.replace(/\/?$/, '/'));
    if (ops.some(o => !o.del)) {
      const st = await send('MKCALENDAR', dir, 'application/xml', '<?xml version="1.0" encoding="utf-8"?><c:mkcalendar xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"><d:set><d:prop><d:displayname>Planer</d:displayname><a:calendar-color>#8E6CC9FF</a:calendar-color><c:supported-calendar-component-set><c:comp name="VEVENT"/></c:supported-calendar-component-set></d:prop></d:set></c:mkcalendar>');
      if (st !== 201 && st !== 405) throw fail('create');
    }
  } else if (ops.every(o => o.del)) return { done: ops.map(o => o.uid), failed: [] }; // Kalender gibt es nicht mehr
  else throw fail('gone');
  const stampNow = ICAL.Time.fromJSDate(new Date(), true);
  const one = async o => {
    const url = appleUrl(o.uid + '.ics', dir);
    if (o.del) { const st = await send('DELETE', url); return st < 300 || st === 404 || st === 410; }
    const cal = new ICAL.Component('vcalendar'), ev = new ICAL.Component('vevent');
    cal.addPropertyWithValue('version', '2.0');
    cal.addPropertyWithValue('prodid', '-//Planer//DE');
    ev.addPropertyWithValue('uid', o.uid);
    ev.addPropertyWithValue('dtstamp', stampNow);
    if (o.a) { // ganztägig: reines Datum, Ende ist der Folgetag, belegt keine Zeit
      const from = ICAL.Time.fromDateString(o.a), to = from.clone();
      if (o.b) to.fromData(ICAL.Time.fromDateString(o.b)); // letzter Tag
      to.adjust(1, 0, 0, 0);
      ev.addPropertyWithValue('dtstart', from);
      ev.addPropertyWithValue('dtend', to);
      ev.addPropertyWithValue('transp', 'TRANSPARENT');
    } else {
      ev.addPropertyWithValue('dtstart', ICAL.Time.fromJSDate(new Date(o.s), true));
      ev.addPropertyWithValue('dtend', ICAL.Time.fromJSDate(new Date(o.e), true));
    }
    ev.addPropertyWithValue('summary', o.t);
    if (o.n) ev.addPropertyWithValue('description', o.n);
    if (o.l) ev.addPropertyWithValue('location', o.l);
    if (o.url) ev.addPropertyWithValue('url', o.url);
    if (o.al != null) wecker(ev, o.al, o.t);
    cal.addSubcomponent(ev);
    return await send('PUT', url, 'text/calendar', cal.toString() + '\r\n') < 300;
  };
  const done = [], failed = [];
  for (let i = 0; i < ops.length; i += 5) {
    await Promise.all(ops.slice(i, i + 5).map(async o => { (await one(o).catch(() => false) ? done : failed).push(o.uid); }));
  }
  return { done, failed };
}

function wecker(ev, min, titel) {
  const a = new ICAL.Component('valarm');
  a.addPropertyWithValue('action', 'DISPLAY');
  a.addPropertyWithValue('description', titel || 'Termin');
  a.addPropertyWithValue('trigger', ICAL.Duration.fromSeconds(-min * 60));
  ev.addSubcomponent(a);
}
const datei = (href, base) => appleUrl(href, base).pathname.split('/').pop();
const DATEI = /^(?!\.)[\w.~%@+=!$&'(),:;-]{1,300}$/;

// Zugriff auf eine einzelne Termindatei in einem Kalender, der dem Konto gehört oder für es freigegeben ist
async function akte(account, calendar) {
  const { auth, base, cals, info } = await discover(account);
  const ordner = (id, schreiben) => {
    const r = cals.find(r => info(r).id === id);
    if (!r) throw fail('gone');
    if (schreiben && info(r).ro) throw fail('readonly');
    return appleUrl(r.href.replace(/\/?$/, '/'), base);
  };
  const http = async (method, url, { body, ...extra } = {}) => {
    const r = await fetch(url, { method, body, redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { Authorization: auth, ...(body ? { 'Content-Type': 'text/calendar; charset=utf-8' } : {}), ...extra } });
    if (r.status === 401) throw fail('login');
    const text = method === 'GET' && r.ok ? await r.text() : (await r.body?.cancel(), '');
    return { status: r.status, text, tag: r.headers.get('etag') || '' };
  };
  return { dir: ordner(calendar), ordner, http };
}
const weit = { from: '1900-01-01', to: '2200-01-01', start: -2.2e12, end: 7.2e12 };

// Was ist aus diesen eigenen Einträgen geworden? Gelöscht, verschoben oder nur gerade nicht im Fenster
async function nachsehen(account, { calendar, uids }) {
  const { dir, http } = await akte(account, calendar), fehlt = [], events = [];
  await Promise.all(uids.map(async uid => {
    const r = await http('GET', appleUrl(uid + '.ics', dir));
    if (r.status === 404 || r.status === 410) fehlt.push(uid);
    else if (r.status < 300 && !/^RRULE/m.test(r.text.replace(/^BEGIN:VTIMEZONE[\s\S]*?^END:VTIMEZONE/gm, ''))) try { events.push(...expand(r.text, weit, calendar, uid + '.ics')); } catch { /* unlesbar: nichts ändern */ }
  }));
  return { fehlt, events };
}

// In einen anderen Kalender: erst dort hinlegen, dann hier löschen. Nimmt Apple denselben Termin nicht doppelt an,
// geht es andersherum. Klappt etwas nicht, liegt am Ende das Original wieder am alten Platz
async function umzug(http, von, dort, body, original, tag) {
  const weg = async () => { const d = await http('DELETE', von, tag ? { 'If-Match': tag } : {}); if (d.status >= 300) throw fail(d.status === 412 ? 'changed' : 'apple'); };
  const hin = () => http('PUT', dort, { body, 'If-None-Match': '*' });
  let p = await hin();
  if (p.status < 300) {
    try { await weg(); } catch (e) { await http('DELETE', dort).catch(() => {}); throw e; }
    return;
  }
  if (![403, 409, 412].includes(p.status)) throw fail('apple');
  await weg();
  p = await hin().catch(() => ({ status: 599 }));
  if (p.status < 300) return;
  for (let i = 0; i < 3; i++) if ((await http('PUT', von, { body: original }).catch(() => ({ status: 599 }))).status < 300) break;
  throw fail(p.status === 403 ? 'readonly' : 'apple');
}

// Ändert oder löscht einen vorhandenen Termin. Alles, was nicht genannt ist, bleibt im Original erhalten.
// war: so hat ihn der Planer zuletzt gesehen. Sieht er inzwischen anders aus, passiert nichts
async function aendern(account, { calendar, file, art, rid, war, neu, nach, ics }) {
  const { dir, ordner, http } = await akte(account, calendar), url = appleUrl(file, dir);
  ordner(calendar, true);
  if (art === 'zurueck') { // frühere Fassung wieder hinlegen
    const jetzt = await http('GET', url), da = jetzt.status < 300;
    if (nach) {
      const dort = appleUrl(file, ordner(nach, true)), a = await http('GET', dort);
      if (a.status >= 300 || da) throw fail('changed');
      await umzug(http, dort, url, ics, a.text, a.tag);
      return { ok: true };
    }
    const p = await http('PUT', url, { body: ics, ...(da ? { 'If-Match': jetzt.tag } : { 'If-None-Match': '*' }) });
    if (p.status >= 300) throw fail(p.status === 412 ? 'changed' : 'apple');
    return { ok: true };
  }
  const alt = await http('GET', url);
  if (alt.status === 404 || alt.status === 410) throw fail('changed');
  if (alt.status >= 300 || alt.text.length > 5e5) throw fail('apple');
  const w0 = typeof war.s === 'string' ? Date.parse(war.s.slice(0, 10)) : war.s, w1 = typeof war.e === 'string' ? Date.parse(war.e.slice(0, 10)) : war.e, tag = ms => new Date(ms).toISOString().slice(0, 10);
  const nah = { start: w0 - 2 * 864e5, end: w1 + 2 * 864e5, from: tag(w0 - 2 * 864e5), to: tag(w1 + 2 * 864e5) };
  const jetzt = expand(alt.text, nah, calendar, file).find(e => (e.rid ?? null) === (rid ?? null) && e.t === war.t && e.s === war.s && e.e === war.e);
  if (!jetzt) throw fail('changed');
  const root = new ICAL.Component(ICAL.parse(alt.text)), alle = root.getAllSubcomponents('vevent');
  if (alle.some(c => c.hasProperty('attendee'))) throw fail('guests');
  const match = alt.tag ? { 'If-Match': alt.tag } : {}, weg = async () => {
    const d = await http('DELETE', url, match);
    if (d.status >= 300) throw fail(d.status === 412 ? 'changed' : d.status === 403 ? 'readonly' : 'apple');
  };
  const haupt = alle.find(c => !c.hasProperty('recurrence-id')), serie = rid != null;
  if (!serie && alle.length !== 1) throw fail('apple');
  if (art === 'weg' && !serie) { await weg(); return { ok: true, alt: alt.text }; }
  let ev = alle[0];
  if (serie) {
    ev = alle.find(c => c.hasProperty('recurrence-id') && stamp(c.getFirstPropertyValue('recurrence-id')) === rid);
    let n = null;
    if (haupt) { const it = new ICAL.Event(haupt, { exceptions: [] }).iterator(); for (let i = 0; i < 20000 && (n = it.next()); i++) if (stamp(n) === rid) break; }
    const zeit = (name, t) => { const p = new ICAL.Property(name), z = haupt.getFirstProperty('dtstart').getParameter('tzid'); if (z && !t.isDate) p.setParameter('tzid', z); p.setValue(t); return p; };
    if (art === 'weg') {
      if (ev) root.removeSubcomponent(ev);
      if (haupt && n) haupt.addProperty(zeit('exdate', n));
      else if (!ev) throw fail('apple');
      ev = haupt;
      if (!ev) { if (alle.length > 1) ev = root.getFirstSubcomponent('vevent'); else { await weg(); return { ok: true, alt: alt.text }; } }
    } else if (!ev) {
      if (!haupt || !n) throw fail('apple');
      const dauer = new ICAL.Event(haupt, { exceptions: [] }).duration, ende = n.clone();
      ev = new ICAL.Component(JSON.parse(JSON.stringify(haupt.toJSON())));
      for (const p of ['rrule', 'rdate', 'exdate', 'exrule', 'duration', 'dtend']) ev.removeAllProperties(p);
      root.addSubcomponent(ev);
      ende.addDuration(dauer);
      ev.removeAllProperties('dtstart');
      ev.addProperty(zeit('recurrence-id', n)); ev.addProperty(zeit('dtstart', n)); ev.addProperty(zeit('dtend', ende));
    }
  }
  if (art === 'setze') {
    const text = (name, v) => { if (v) ev.updatePropertyWithValue(name, v); else ev.removeAllProperties(name); };
    if (neu.t != null) text('summary', neu.t);
    if (neu.n != null) { text('description', neu.n); ev.removeAllProperties('x-alt-desc'); }
    if (neu.url != null) text('url', neu.url);
    if (neu.l != null) { text('location', neu.l); ev.removeAllProperties('x-apple-structured-location'); }
    if ('al' in neu) { ev.removeAllSubcomponents('valarm'); if (neu.al != null) wecker(ev, neu.al, neu.t || war.t); }
    if (neu.a || neu.s != null) {
      const zone = ev.getFirstPropertyValue('dtstart')?.zone, e = new ICAL.Event(ev, { exceptions: [] });
      const ort = ms => { const t = ICAL.Time.fromJSDate(new Date(ms), true); return zone && zone !== ICAL.Timezone.localTimezone && zone !== ICAL.Timezone.utcTimezone ? t.convertToZone(zone) : t; };
      const von = neu.a ? ICAL.Time.fromDateString(neu.a) : ort(neu.s), bis = neu.a ? ICAL.Time.fromDateString(neu.b) : ort(neu.e);
      if (neu.a) bis.adjust(1, 0, 0, 0);
      ev.removeAllProperties('duration');
      e.startDate = von; e.endDate = bis;
      if (neu.a) for (const p of ['x-apple-travel-duration', 'x-apple-travel-start']) ev.removeAllProperties(p);
    }
  }
  const nun = ICAL.Time.fromJSDate(new Date(), true);
  for (const p of ['dtstamp', 'last-modified']) ev.updatePropertyWithValue(p, nun);
  ev.updatePropertyWithValue('sequence', (+ev.getFirstPropertyValue('sequence') || 0) + 1);
  const body = root.toString() + '\r\n';
  if (nach && nach !== calendar && !serie) {
    await umzug(http, url, appleUrl(file, ordner(nach, true)), body, alt.text, alt.tag);
    return { ok: true, alt: alt.text };
  }
  const p = await http('PUT', url, { body, ...match });
  if (p.status >= 300) throw fail(p.status === 412 ? 'changed' : p.status === 403 ? 'readonly' : 'apple');
  return { ok: true, alt: alt.text };
}

async function fromAccount(account, range) {
  const { dav, parse, NS, base, cals, subs, info } = await discover(account);
  const utc = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const parts = await Promise.all(cals.map(async r => {
    const url = appleUrl(r.href, base), { id } = info(r);
    const res = await dav('REPORT', url, '1', `<c:calendar-query ${NS}><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(range.start - 864e5)}" end="${utc(range.end + 864e5)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
    const events = parse(res.text).flatMap(x => { try { return x.prop['calendar-data'] ? expand(String(x.prop['calendar-data']), range, id, datei(x.href, url)) : []; } catch { return []; } });
    return { calendars: [info(r)], events };
  }));
  const extra = await Promise.all(subs.map(async r => {
    const c = info(r);
    try {
      c.host = linkUrl(r.prop.source.href).hostname;
      return { calendars: [c], events: expand(await feed(r.prop.source.href), range, c.id) };
    } catch { return { calendars: [{ ...c, failed: true }], events: [] }; }
  }));
  return merge([...parts, ...extra]);
}
const merge = parts => ({ calendars: parts.flatMap(p => p.calendars), events: parts.flatMap(p => p.events) });

export async function handle(q) {
  const day = /^\d{4}-\d\d-\d\d$/;
  const realDay = d => typeof d === 'string' && day.test(d) && new Date(d + 'T00:00Z').toJSON()?.slice(0, 10) === d;
  const kurz = (v, n) => v == null || (typeof v === 'string' && v.length <= n);
  const zeitraum = o => Number.isFinite(o.s) && Number.isFinite(o.e) && o.e > o.s && o.e - o.s <= 31 * 864e5;
  const zusatz = o => kurz(o.l, 500) && kurz(o.url, 1000) && (!o.url || /^https?:\/\/\S+$/i.test(o.url)) && (o.al == null || (Number.isInteger(o.al) && o.al >= 0 && o.al <= 40320));
  const konto = q?.user && q?.pass ? { user: String(q.user), pass: String(q.pass) } : null;
  const lauf = async f => { try { return { status: 200, body: await f() }; } catch (e) { return { status: e.code === 'login' ? 401 : e.code === 'changed' ? 409 : 502, body: { error: e.code || 'apple' } }; } };
  if (q?.schau) {
    const { calendar, uids } = q.schau;
    if (!konto || typeof calendar !== 'string' || !Array.isArray(uids) || !uids.length || uids.length > 20 || !uids.every(u => OWN.test(u))) return { status: 400, body: { error: 'input' } };
    return lauf(() => nachsehen(konto, { calendar, uids }));
  }
  if (q?.termin) {
    const t = q.termin, n = t.neu, punkt = v => Number.isFinite(v) || (typeof v === 'string' && day.test(v.slice(0, 10)) && v.length < 30);
    const gut = konto && typeof t.calendar === 'string' && DATEI.test(t.file) && !/%2f|%5c|\.\./i.test(t.file) && kurz(t.nach, 200)
      && (t.art === 'zurueck' ? typeof t.ics === 'string' && t.ics.length <= 5e5 && /^\s*BEGIN:VCALENDAR/.test(t.ics)
        : ['setze', 'weg'].includes(t.art) && t.war && typeof t.war.t === 'string' && punkt(t.war.s) && punkt(t.war.e) && (t.rid == null || punkt(t.rid))
          && (t.art === 'weg' || (n && typeof n === 'object' && (n.t == null || (kurz(n.t, 300) && n.t.trim())) && kurz(n.n, 4000) && zusatz(n) && (n.a != null ? realDay(n.a) && realDay(n.b) && n.b >= n.a : n.s == null && n.e == null || zeitraum(n)))));
    if (!gut) return { status: 400, body: { error: 'input' } };
    return lauf(() => aendern(konto, t));
  }
  if (q?.write) {
    const { calendar, ops } = q.write, ok = o => o && OWN.test(o.uid) && (o.del || (typeof o.t === 'string' && o.t.trim() && o.t.length <= 300 && (o.n == null || (typeof o.n === 'string' && o.n.length <= 4000)) && (o.a != null ? realDay(o.a) && (o.b == null || (realDay(o.b) && o.b >= o.a)) : zeitraum(o)) && zusatz(o)));
    if (!q.user || !q.pass || typeof calendar !== 'string' || !Array.isArray(ops) || !ops.length || ops.length > 50 || !ops.every(ok)) return { status: 400, body: { error: 'input' } };
    try { return { status: 200, body: await write({ user: String(q.user), pass: String(q.pass) }, { calendar, ops }) }; } catch (e) { return { status: e.code === 'login' ? 401 : 502, body: { error: e.code || 'apple' } }; }
  }
  const links = list(q?.links), account = q?.user && q?.pass ? { user: String(q.user), pass: String(q.pass) } : null;
  if (!q || !day.test(q.from) || !day.test(q.to) || !(q.end > q.start) || q.end - q.start > 45 * 864e5 || links.length > 10 || (!links.length && !account)) return { status: 400, body: { error: 'input' } };
  const jobs = links.map((l, i) => fromLink(l, q, i));
  if (account) jobs.push(fromAccount(account, q));
  // Eine gestörte Quelle darf die anderen nicht mitreißen
  const done = await Promise.allSettled(jobs), ok = done.filter(d => d.status === 'fulfilled').map(d => d.value);
  const errors = done.flatMap((d, i) => d.status === 'rejected' ? [{ source: i < links.length ? i : 'apple', code: d.reason?.code || 'apple' }] : []);
  if (!ok.length) {
    const code = errors[0].code;
    return { status: code === 'login' ? 401 : code === 'link' ? 422 : 502, body: { error: code } };
  }
  return { status: 200, body: { ...merge(ok), errors } };
}
