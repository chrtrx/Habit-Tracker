// Läuft in Scriptable auf dem iPhone, nicht im Planer. Bekommt ID und KEY vom eingefügten Skript,
// geheim.js steht davor. Zeichnet alles auf ein Bild, damit es überall gleich aussieht.
const API = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-widget';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnd3FldnVhZXl2eWFnaWRqaGx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2ODYzMDgsImV4cCI6MjA5NzI2MjMwOH0.LOaB-AB1qo4snEDr22VVEfdcg4XnPuESD9oY8QcQL70';
const files = FileManager.local(), store = files.joinPath(files.libraryDirectory(), 'planer-widget-daten.txt');
const two = n => String(n).padStart(2, '0');
const kOf = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const hm = m => two(Math.floor(m / 60) % 24) + ':' + two(m % 60);
const NOW = new Date(), DAY = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate()), nowM = NOW.getHours() * 60 + NOW.getMinutes();
const dayAt = n => new Date(DAY.getFullYear(), DAY.getMonth(), DAY.getDate() + n);

/* ---- Daten ---- */
async function fetchPlan() {
  let hex = '', gone = false;
  try {
    const r = new Request(API);
    r.method = 'POST'; r.timeoutInterval = 10;
    r.headers = { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON };
    r.body = JSON.stringify({ op: 'get', id: ID });
    const j = await r.loadJSON();
    if (j && j.data) { hex = j.data; files.writeString(store, hex); }
    else if (j && j.error === 'none') { gone = true; if (files.fileExists(store)) files.remove(store); }
  } catch (e) { /* offline: letzter Stand */ }
  if (!hex && !gone && files.fileExists(store)) hex = files.readString(store);
  try { return hex ? JSON.parse(geheim.open(KEY, hex)) : null; } catch (e) { return null; }
}
// Termine frisch aus dem iPhone-Kalender, aber nur aus Kalendern, die der Planer auch zeigt
async function liveEvents(live) {
  try {
    const color = {};
    live.forEach(([n, c]) => { color[n] = c; });
    const cals = (await Calendar.forEvents()).filter(c => c.title in color);
    if (!cals.length) return null;
    const list = await CalendarEvent.between(dayAt(0), dayAt(2), cals);
    return { names: cals.map(c => c.title), list: list.map(e => ({ t: e.title || '', s: e.startDate, e: e.endDate, a: e.isAllDay, n: e.calendar.title, c: color[e.calendar.title] || '#' + e.calendar.color.hex.replace('#', '') })) };
  } catch (e) { return null; }
}
function dayPlan(p, ev, n) {
  const from = dayAt(n), to = dayAt(n + 1), d = (p && p.days.find(x => x.k === kOf(from))) || { list: [], hab: [] };
  const own = d.list.filter(x => x.k !== 'c').map(x => ({ ...x, c: x.k === 't' ? p.train : '#a98be8' }));
  let cal = d.list.filter(x => x.k === 'c');
  if (ev) {
    const seen = {};
    // Übertragene eigene Einträge stehen auch bei Apple, einmal genügt
    own.forEach(x => { seen[x.t + '|' + (x.s == null ? '' : x.s)] = 1; });
    const fresh = ev.list.filter(e => e.s < to && (e.e > from || e.s >= from)).map(e => {
      if (e.a) return { t: e.t, k: 'c', c: e.c };
      // Nach der Wanduhr, am Tag der Zeitumstellung stimmt der Abstand zu Mitternacht nicht
      const at = v => { const x = new Date(v); return v <= from ? 0 : v >= to ? 1440 : x.getHours() * 60 + x.getMinutes(); }, s = at(e.s);
      return { t: e.t, k: 'c', c: e.c, s, d: Math.max(5, at(e.e) - s) };
    });
    cal = cal.filter(x => !ev.names.includes(x.n)).concat(fresh).filter(x => { const id = x.t.trim() + '|' + (x.s == null ? '' : x.s); return !seen[id] && (seen[id] = 1); });
  }
  const all = own.concat(cal);
  return { date: from, known: !!(p && p.days.some(x => x.k === kOf(from))), timed: all.filter(x => x.s != null).sort((a, b) => a.s - b.s || b.d - a.d), open: own.filter(x => x.s == null && !x.f), allDay: cal.filter(x => x.s == null), hab: d.hab };
}

/* ---- Zeichnen ---- */
function sizeOf(family) {
  const s = Device.screenSize(), w = Math.min(s.width, s.height), h = Math.max(s.width, s.height);
  const [a, b, c] = Device.isPad() ? [155, 342, 342] : w >= 414 ? [170, 364, 382] : w >= 390 ? [158, 338, 354] : h < 700 ? [148, 321, 324] : [155, 329, 345];
  return family === 'small' ? [a, a] : family === 'medium' ? [b, a] : [b, c];
}
const GLYPH = { 0: 'ehhhhhe', 1: '4c4444e', 2: 'eh1248v', 3: 'eh161he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124488', 8: 'ehhehhe', 9: 'ehhf12c' };
// Grobe Zeichenbreiten der Systemschrift, Scriptable kann Text nicht messen
const wide = c => 'iljtfrI.,:;!|\' '.includes(c) ? .31 : 'mwMW'.includes(c) ? .88 : /[A-ZÄÖÜ]/.test(c) ? .69 : /\d/.test(c) ? .63 : /[a-zäöüß]/.test(c) ? .56 : .75;
const widthOf = (t, size) => { let n = 0; for (const c of t) n += wide(c) * size; return n; };
function clip(t, size, w) {
  t = String(t).replace(/\s+/g, ' ').trim();
  if (widthOf(t, size) <= w) return t;
  const l = Array.from(t);
  while (l.length && widthOf(l.join('') + '…', size) > w) l.pop();
  return l.length ? l.join('').trim() + '…' : '';
}
function wrap(t, size, w) {
  const words = String(t).replace(/\s+/g, ' ').trim().split(' ');
  let a = '';
  while (words.length && widthOf((a + ' ' + words[0]).trim(), size) <= w) a = (a + ' ' + words.shift()).trim();
  if (!a) return [clip(t, size, w)];
  return words.length ? [a, clip(words.join(' '), size, w)] : [a];
}
function brush(w, h, hell) {
  const g = new DrawContext(), ink = hell ? '#211a2b' : '#f6f3f9';
  g.size = new Size(w, h); g.opaque = false; g.respectScreenScale = true;
  const col = (c, a) => new Color(c, a == null ? 1 : a);
  const box = (x, y, bw, bh, r, c, a) => { const p = new Path(); p.addRoundedRect(new Rect(x, y, bw, bh), r, r); g.addPath(p); g.setFillColor(col(c, a)); g.fillPath(); };
  const text = (t, x, y, tw, size, o = {}) => {
    g.setFont(o.b ? Font.semiboldSystemFont(size) : Font.regularSystemFont(size));
    g.setTextColor(col(o.c || ink, o.a));
    o.right ? g.setTextAlignedRight() : g.setTextAlignedLeft();
    g.drawTextInRect(clip(t, size, tw), new Rect(x, y, tw + 2, size * 1.35));
  };
  const line = (x1, y1, x2, y2, lw, c, a) => { const p = new Path(); p.move(new Point(x1, y1)); p.addLine(new Point(x2, y2)); g.addPath(p); g.setStrokeColor(col(c, a)); g.setLineWidth(lw); g.strokePath(); };
  const ring = (x, y, d, lw, c, a) => { g.setStrokeColor(col(c, a)); g.setLineWidth(lw); g.strokeEllipse(new Rect(x, y, d, d)); };
  // Die Ziffern aus kleinen Kreisen wie im Planer
  const digits = (t, x, y, high) => {
    const u = high / 7;
    for (const c of t) {
      const dot = (cx, cy) => ring(x + cx * u + u * .17, y + cy * u + u * .17, u * .66, Math.max(1, u * .2), ink);
      if (c === ':') { dot(0, 2); dot(0, 4); x += 2 * u; continue; }
      Array.from(GLYPH[c]).forEach((v, r) => { const bits = parseInt(v, 32); for (let b = 0; b < 5; b++) if (bits >> (4 - b) & 1) dot(b, r); });
      x += 6 * u;
    }
  };
  const tick = (x, y, d, on) => {
    if (!on) return ring(x + .75, y + .75, d - 1.5, 1.5, ink, .45);
    box(x, y, d, d, d / 2, '#a98be8', 1);
    line(x + d * .28, y + d * .52, x + d * .44, y + d * .68, d * .11, '#17131c'); line(x + d * .44, y + d * .68, x + d * .74, y + d * .34, d * .11, '#17131c');
  };
  return { g, w, h, ink, hell, box, text, line, ring, digits, tick };
}
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'], MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

function lanes(list) {
  const min = 30; // kürzere Blöcke werden höher gezeichnet
  let group = [], end = -1;
  const close = () => { const n = Math.max(0, ...group.map(x => x.lane)) + 1; group.forEach(x => { x.of = n; }); group = []; };
  const l = list.map(x => ({ ...x }));
  for (const x of l) {
    if (x.s >= end) { close(); end = -1; }
    const used = group.filter(q => q.s + Math.max(min, q.d) > x.s).map(q => q.lane);
    x.lane = 0;
    while (used.includes(x.lane)) x.lane++;
    group.push(x);
    end = Math.max(end, x.s + Math.max(min, x.d));
  }
  close();
  return l;
}
// Zeitstrahl von Minute a bis b in das Feld x,y,w,h
function strip(z, list, x, y, w, h, a, b, now) {
  const u = h / (b - a), at = m => y + (m - a) * u, L = x + 38, W = w - 38;
  const step = 60 * u >= 17 ? 60 : 120;
  const shown = lanes(list.filter(q => q.s < b && q.s + q.d > a));
  for (let m = Math.ceil(a / step) * step; m <= b; m += step) {
    // Hinter einem Block keine Stundenlinie, sie liefe durch den Titel
    if (!shown.some(e => at(m) > at(Math.max(a, e.s)) + 1 && at(m) < Math.max(at(e.s) + 15, at(e.s + e.d)) - 2)) z.line(L, at(m), x + w, at(m), .7, z.ink, .16);
    if (at(m) - 7 >= y - 7 && at(m) + 7 <= y + h + 7 && !(now != null && Math.abs(at(m) - at(now)) < 14)) z.text(hm(m), x, at(m) - 7, 36, 11, { a: .62 });
  }
  const says = [];
  let stop = x + w;
  for (const e of shown) {
    const top = at(Math.max(a, e.s)), bot = Math.min(y + h, Math.max(top + 15, at(Math.min(b, e.s + e.d)) - 1)), bw = W / e.of, ex = L + e.lane * bw, eh = bot - top;
    if (eh < 6) continue;
    const old = e.f || (now != null && e.s + e.d <= now), size = eh >= 17 ? 12 : 11;
    z.box(ex, top, bw - 2, eh, 4, e.c, old ? .14 : z.hell ? .24 : .32);
    z.box(ex, top, 3, eh, 1.5, e.c, old ? .5 : 1);
    if (eh < 13) continue;
    let ty = top + (eh < 30 ? (eh - size * 1.22) / 2 : 3), gone = false;
    // Die Uhrzeit-Linie soll den Titel nicht durchstreichen: darunter, darüber, sonst endet sie vor dem Block
    if (now != null && at(now) > ty - 1 && at(now) < ty + size * 1.22 + 1) {
      if (at(now) + 2 + size * 1.22 <= bot) ty = at(now) + 2;
      else if (at(now) - 1 - size * 1.22 >= top) ty = at(now) - 1 - size * 1.22;
      else gone = true;
    }
    if (gone) stop = Math.min(stop, ex - 2);
    says.push(() => { z.text(e.t, ex + 8, ty, bw - 14, size, { b: !old, a: old ? .6 : 1 }); if (ty + 31 <= bot + 1 && eh >= 33) z.text(`${hm(e.s)}–${hm(e.s + e.d)}`, ex + 8, ty + 15, bw - 14, 11, { a: .7 }); });
  }
  if (now != null && now >= a && now <= b) { if (stop > L) z.line(L - 2, at(now), stop, at(now), 1.5, '#ff6a2b'); z.box(L - 5, at(now) - 3, 6, 6, 3, '#ff6a2b'); z.text(hm(now), x, at(now) - 7, 36, 11, { b: true, c: z.hell ? '#a63a0c' : '#ff9a66' }); }
  says.forEach(f => f());
}
// Was läuft, was kommt
function next(days) {
  const t = days[0], open = t.timed.filter(x => !x.f), live = open.filter(x => x.s <= nowM && x.s + x.d > nowM).pop(), soon = open.filter(x => x.s > nowM);
  const morrow = days[1].timed.filter(x => !x.f);
  return { live, soon, morrow };
}
const titleOf = d => `${WD[d.date.getDay()]}, ${d.date.getDate()}. ${MON[d.date.getMonth()]}`;
const habText = d => d.hab.length ? `${d.hab.filter(x => x[1]).length} von ${d.hab.length} Gewohnheiten` : '';

function small(z, days) {
  const p = 15, w = z.w - 2 * p, { live, soon, morrow } = next(days), today = days[0], tomorrow = !live && !soon.length && !today.open.length && morrow.length;
  const x = live || soon[0] || (tomorrow ? morrow[0] : null), after = live ? soon[0] : tomorrow ? morrow[1] : soon[1];
  z.text(live ? 'Jetzt' : x ? (tomorrow ? 'Morgen' : 'Als Nächstes') : `${WD[today.date.getDay()]}, ${today.date.getDate()}.`, p, p - 2, w, 12, { b: true, a: .7 });
  if (!x) {
    const o = today.open;
    z.text(o.length ? (o.length === 1 ? '1 Aufgabe offen' : `${o.length} Aufgaben offen`) : 'Nichts mehr geplant', p, p + 22, w, 15, { b: true });
    o.slice(0, 3).forEach((q, i) => { z.tick(p, p + 47 + i * 21, 13, false); z.text(q.t, p + 19, p + 45 + i * 21, w - 19, 13); });
  } else {
    z.digits(hm(x.s), p, p + 21, 28);
    z.box(p, p + 59, 3.5, 35, 1.7, x.c);
    const l = wrap(x.t, 15, w - 11);
    l.forEach((q, i) => z.text(q, p + 11, p + 57 + i * 19, w - 11, 15, { b: true }));
    if (l.length < 2) z.text('bis ' + hm(x.s + x.d), p + 11, p + 77, w - 11, 12, { a: .7 });
  }
  const foot = after ? `${hm(after.s)} ${after.t}` : x && today.open.length && !tomorrow ? (today.open.length === 1 ? '1 Aufgabe offen' : `${today.open.length} Aufgaben offen`) : habText(today);
  if (foot) z.text(foot, p, z.h - p - 14, w, 12, { a: .75 });
}
function medium(z, days) {
  const p = 15, { live, soon, morrow } = next(days), tomorrow = !live && !soon.length && morrow.length, d = tomorrow ? days[1] : days[0], side = 92;
  z.text(tomorrow ? 'Morgen' : WD[d.date.getDay()], p, p - 2, side, 13, { b: true, c: z.hell ? '#a63a0c' : '#ff9a66' });
  z.digits(String(d.date.getDate()), p, p + 21, 38);
  z.text(MON[d.date.getMonth()], p, p + 65, side, 13, { a: .7 });
  const foot = [d.allDay[0] && d.allDay[0].t, d.open.length ? (d.open.length === 1 ? '1 Aufgabe' : `${d.open.length} Aufgaben`) : '', d.hab.length ? `${d.hab.filter(x => x[1]).length}/${d.hab.length} erledigt` : ''].filter(Boolean);
  foot.slice(-2).forEach((t, i, l) => z.text(t, p, z.h - p - 15 - (l.length - 1 - i) * 17, side, 12, { a: .85 }));
  // Fünf Stunden: ab jetzt, oder ab dem nächsten Eintrag, wenn bis dahin nichts ist
  const first = live || soon[0], span = 300;
  let a = tomorrow ? morrow[0].s - 30 : first && first.s > nowM + span - 60 ? first.s - 30 : nowM - 45;
  a = Math.max(0, Math.min(1440 - span, a));
  const x = p + side + 12;
  strip(z, d.timed, x, p + 3, z.w - x - p, z.h - 2 * p - 6, a, a + span, tomorrow ? null : nowM);
}
function large(z, days, p0) {
  const p = 17, w = z.w - 2 * p, { live, soon, morrow } = next(days), today = days[0], tomorrow = !live && !soon.length && !today.open.length && morrow.length, d = tomorrow ? days[1] : today;
  z.text(titleOf(d), p, p - 3, w, 17, { b: true });
  let y = p + 24, bottom = z.h - p;
  const chips = d.allDay.map(x => [x.t, x.c]).concat(d.open.map(x => [x.t, x.c]));
  if (chips.length) {
    let x = p;
    chips.some(([t, c], i) => {
      const left = p + w - x, rest = chips.length - i, tw = Math.min(150, widthOf(clip(t, 12, 132), 12) + 18), more = rest > 1 ? 34 : 0;
      if (tw + more > left) { z.text('+' + rest, x + 2, y + 4, 32, 12, { a: .7 }); return true; }
      z.box(x, y, tw, 22, 7, c, z.hell ? .22 : .3); z.text(t, x + 9, y + 3.5, tw - 16, 12);
      x += tw + 6;
      return false;
    });
    y += 32;
  } else y += 6;
  const goals = p0.goals.slice(0, 2);
  if (goals.length) {
    const cw = w / goals.length;
    bottom -= 21;
    goals.forEach(([t, n], i) => { const gx = p + i * cw, u = z.h - p - 17, tw = Math.min(cw - 62, widthOf(clip(t, 13, cw - 62), 13)); z.text(t, gx, u, tw + 1, 13, { a: .75 }); z.text(n + ' %', gx + tw + 7, u, 40, 13, { b: true, c: z.hell ? '#6b47b8' : '#c3a9f5' }); });
  }
  if (d.hab.length) {
    const cols = 2, rows = Math.min(2, Math.ceil(d.hab.length / cols)), room = rows * cols, cw = w / cols;
    bottom -= rows * 21;
    // Offene zuerst, damit nichts Wichtiges herausfällt
    d.hab.slice().sort((a, b) => a[1] - b[1]).slice(0, room).forEach(([t, on], i) => {
      const hx = p + (i % cols) * cw, hy = bottom + 4 + Math.floor(i / cols) * 21, over = d.hab.length - room;
      if (over > 0 && i === room - 1) return z.text(`und ${over + 1} weitere`, hx, hy, cw - 8, 13, { a: .7 });
      z.tick(hx, hy + 1, 15, on); z.text(t, hx + 21, hy, cw - 29, 13, { a: on ? .6 : 1 });
    });
  }
  if (d.hab.length || goals.length) bottom -= 10;
  const ends = d.timed.map(x => x.s + x.d), firstS = d.timed.length ? d.timed[0].s : 480;
  let a = tomorrow ? firstS - 30 : Math.min(nowM - 60, Math.max(firstS - 30, nowM - 180)), b = Math.max(a + 480, Math.min(a + 780, Math.max(0, ...ends) + 30));
  if (b > 1440) { a -= b - 1440; b = 1440; }
  a = Math.max(0, a);
  strip(z, d.timed, p, y + 6, w, bottom - y - 8, a, b, tomorrow ? null : nowM);
}

const plan = await fetchPlan(), ev = await liveEvents((plan && plan.live) || []);
const days = [dayPlan(plan, ev, 0), dayPlan(plan, ev, 1)];
async function build(family) {
  const w = new ListWidget(), hell = !!(plan && plan.hell), [W, H] = sizeOf(family), z = brush(W, H, hell);
  w.backgroundColor = new Color(hell ? '#ffffff' : '#17151b');
  if (!plan) {
    z.text('Planer', 15, 13, W - 30, 13, { b: true, a: .7 });
    wrap('Öffne den Planer einmal', 16, W - 30).forEach((t, i) => z.text(t, 15, 38 + i * 21, W - 30, 16, { b: true }));
  } else (family === 'small' ? small : family === 'medium' ? medium : large)(z, days, plan);
  w.setPadding(0, 0, 0, 0);
  const img = w.addImage(z.g.getImage());
  img.centerAlignImage();
  w.url = 'calshow:' + Math.round((NOW - new Date(2001, 0, 1)) / 1000);
  w.refreshAfterDate = new Date(Date.now() + 10 * 6e4);
  return w;
}
const family = ['small', 'medium'].includes(config.widgetFamily) ? config.widgetFamily : 'large';
const widget = await build(family);
if (config.runsInWidget) Script.setWidget(widget);
else await widget.presentLarge();
// PLANER-WIDGET-ENDE
