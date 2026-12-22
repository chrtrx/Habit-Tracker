import ICAL from 'npm:ical.js@2.2.1';
import { XMLParser } from 'npm:fast-xml-parser@5.12.1';

const MAX = 15e6;
const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false });
const list = x => x == null ? [] : Array.isArray(x) ? x : [x];
const fail = code => Object.assign(new Error(code), { code });

// Nur Apple-Adressen, damit niemand die Funktion als offenen Proxy nutzen kann
export function appleUrl(u, base) {
  let url;
  try { url = new URL(String(u).trim().replace(/^webcal:/i, 'https:'), base); } catch { throw fail('link'); }
  if (url.protocol !== 'https:' || url.port || url.username || !/(^|\.)icloud\.com$/.test(url.hostname)) throw fail('link');
  return url;
}

async function call(url, init = {}, hops = 0) {
  const r = await fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(20000) });
  if (r.status >= 300 && r.status < 400 && r.headers.get('location') && hops < 3) {
    await r.body?.cancel();
    return call(appleUrl(r.headers.get('location'), url), init, hops + 1);
  }
  if (r.status === 401 || r.status === 403) throw fail('login');
  if (!r.ok) throw fail(r.status === 404 ? 'link' : 'apple');
  if (+(r.headers.get('content-length') || 0) > MAX) throw fail('size');
  const text = await r.text();
  if (text.length > MAX) throw fail('size');
  return { text, url };
}

const stamp = t => t.isDate ? t.toString() : t.toUnixTime() * 1000;

// Alle Termine im Zeitraum, Serien werden ausgerollt
export function expand(ics, range, calId) {
  const root = new ICAL.Component(ICAL.parse(ics)), out = [];
  const groups = new Map();
  for (const c of root.getAllSubcomponents('vevent')) {
    const uid = c.getFirstPropertyValue('uid');
    const g = groups.get(uid) || groups.set(uid, { masters: [], changed: [] }).get(uid);
    (c.hasProperty('recurrence-id') ? g.changed : g.masters).push(c);
  }
  const add = (c, start, end) => {
    if (String(c.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED') return;
    const day = start.isDate, floating = !day && start.zone === ICAL.Timezone.localTimezone;
    // Ganztägig und ohne Zeitzone: Ortszeit als Text. Sonst: exakter Zeitpunkt.
    const s = day || floating ? start.toString() : stamp(start), e = day || floating ? end.toString() : stamp(end);
    const from = day || floating ? range.from : range.start, to = day || floating ? range.to : range.end;
    if (!(s < to && (e > from || (s === e && s >= from)))) return;
    out.push({ c: calId, t: String(c.getFirstPropertyValue('summary') || 'Termin').slice(0, 200), l: String(c.getFirstPropertyValue('location') || '').slice(0, 200), a: day, s, e });
  };
  for (const { masters, changed } of groups.values()) {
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
        add(c, o.startDate, o.endDate);
      }
    }
    for (const c of changed) {
      const ev = new ICAL.Event(c, { exceptions: [] });
      if (ev.startDate) add(c, ev.startDate, ev.endDate);
    }
  }
  return out;
}

async function fromLink(link, range, i) {
  const { text } = await call(appleUrl(link));
  if (!/^\s*BEGIN:VCALENDAR/i.test(text)) throw fail('link');
  const id = 'link' + i, name = text.match(/^X-WR-CALNAME[^:]*:(.*)$/mi)?.[1].trim() || 'Kalender';
  const color = text.match(/^X-APPLE-CALENDAR-COLOR[^:]*:(.*)$/mi)?.[1].trim() || '';
  return { calendars: [{ id, name, color }], events: expand(text, range, id) };
}

async function fromAccount({ user, pass }, range) {
  const bytes = new TextEncoder().encode(user + ':' + pass);
  const auth = 'Basic ' + btoa(String.fromCharCode(...bytes));
  const dav = (method, url, depth, body) => call(url, { method, body: '<?xml version="1.0" encoding="utf-8"?>' + body, headers: { Authorization: auth, Depth: depth, 'Content-Type': 'application/xml; charset=utf-8' } });
  const parse = t => list(xml.parse(t).multistatus?.response).map(r => ({ href: r.href, prop: Object.assign({}, ...list(r.propstat).filter(p => /\b200\b/.test(p.status)).map(p => p.prop)) }));
  const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/"';
  const find = async (url, ask, get) => {
    const r = await dav('PROPFIND', url, '0', `<d:propfind ${NS}><d:prop>${ask}</d:prop></d:propfind>`);
    const href = parse(r.text).map(x => get(x.prop)).find(Boolean);
    if (!href) throw fail('apple');
    return appleUrl(href, r.url);
  };
  const me = await find(appleUrl('https://caldav.icloud.com/'), '<d:current-user-principal/>', p => p['current-user-principal']?.href);
  const home = await find(me, '<c:calendar-home-set/>', p => p['calendar-home-set']?.href);
  const all = await dav('PROPFIND', home, '1', `<d:propfind ${NS}><d:prop><d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/></d:prop></d:propfind>`);
  // Erinnerungslisten sind ebenfalls „Kalender“, enthalten aber keine Termine
  const comps = [...all.text.matchAll(/<(?:\w+:)?response\b[\s\S]*?<\/(?:\w+:)?response>/g)].map(m => !/<(?:\w+:)?comp\b/.test(m[0]) || /name=['"]VEVENT['"]/.test(m[0]));
  const cals = parse(all.text).filter((r, i) => r.prop.resourcetype && 'calendar' in Object(r.prop.resourcetype) && comps[i] !== false);
  const utc = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
  const parts = await Promise.all(cals.map(async r => {
    const url = appleUrl(r.href, all.url), id = url.pathname.split('/').filter(Boolean).pop();
    const res = await dav('REPORT', url, '1', `<c:calendar-query ${NS}><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${utc(range.start - 864e5)}" end="${utc(range.end + 864e5)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
    const events = parse(res.text).flatMap(x => { try { return x.prop['calendar-data'] ? expand(String(x.prop['calendar-data']), range, id) : []; } catch { return []; } });
    return { calendars: [{ id, name: String(r.prop.displayname || 'Kalender'), color: String(r.prop['calendar-color'] || '') }], events };
  }));
  return merge(parts);
}
const merge = parts => ({ calendars: parts.flatMap(p => p.calendars), events: parts.flatMap(p => p.events) });

export async function handle(q) {
  const day = /^\d{4}-\d\d-\d\d$/;
  const links = list(q?.links), account = q?.user && q?.pass ? { user: String(q.user), pass: String(q.pass) } : null;
  if (!q || !day.test(q.from) || !day.test(q.to) || !(q.end > q.start) || q.end - q.start > 40 * 864e5 || links.length > 10 || (!links.length && !account)) return { status: 400, body: { error: 'input' } };
  try {
    const jobs = links.map((l, i) => fromLink(l, q, i));
    if (account) jobs.push(fromAccount(account, q));
    return { status: 200, body: merge(await Promise.all(jobs)) };
  } catch (e) {
    return { status: e.code === 'login' ? 401 : e.code === 'link' ? 422 : 502, body: { error: e.code || 'apple' } };
  }
}
