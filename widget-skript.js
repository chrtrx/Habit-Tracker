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
// oy: so viel Platz bleibt oben frei, dort steht die Zeile mit dem laufenden Timer
function brush(w, h, hell, oy = 0) {
  const g = new DrawContext(), ink = hell ? '#211a2b' : '#f6f3f9';
  g.size = new Size(w, h - oy); g.opaque = false; g.respectScreenScale = true;
  const col = (c, a) => new Color(c, a == null ? 1 : a);
  const box = (x, y, bw, bh, r, c, a) => { const p = new Path(); p.addRoundedRect(new Rect(x, y - oy, bw, bh), r, r); g.addPath(p); g.setFillColor(col(c, a)); g.fillPath(); };
  const text = (t, x, y, tw, size, o = {}) => {
    g.setFont(o.b ? Font.semiboldSystemFont(size) : Font.regularSystemFont(size));
    g.setTextColor(col(o.c || ink, o.a));
    o.right ? g.setTextAlignedRight() : g.setTextAlignedLeft();
    g.drawTextInRect(clip(t, size, tw), new Rect(x, y - oy, tw + 2, size * 1.35));
  };
  const line = (x1, y1, x2, y2, lw, c, a) => { const p = new Path(); p.move(new Point(x1, y1 - oy)); p.addLine(new Point(x2, y2 - oy)); g.addPath(p); g.setStrokeColor(col(c, a)); g.setLineWidth(lw); g.strokePath(); };
  const ring = (x, y, d, lw, c, a) => { g.setStrokeColor(col(c, a)); g.setLineWidth(lw); g.strokeEllipse(new Rect(x, y - oy, d, d)); };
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
  return { g, w, h, oy, ink, hell, box, text, line, ring, digits, tick };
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
  if (!z.oy) z.text(live ? 'Jetzt' : x ? (tomorrow ? 'Morgen' : 'Als Nächstes') : `${WD[today.date.getDay()]}, ${today.date.getDate()}.`, p, p - 2, w, 12, { b: true, a: .7 });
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
  const p = 15, top = z.oy ? z.oy + 4 : p, { live, soon, morrow } = next(days), tomorrow = !live && !soon.length && morrow.length, d = tomorrow ? days[1] : days[0], side = 92;
  z.text(tomorrow ? 'Morgen' : WD[d.date.getDay()], p, top - 2, side, 13, { b: true, c: z.hell ? '#a63a0c' : '#ff9a66' });
  z.digits(String(d.date.getDate()), p, top + 21, z.oy ? 32 : 38);
  z.text(MON[d.date.getMonth()], p, top + (z.oy ? 57 : 65), side, 13, { a: .7 });
  const foot = [d.allDay[0] && d.allDay[0].t, d.open.length ? (d.open.length === 1 ? '1 Aufgabe' : `${d.open.length} Aufgaben`) : '', d.hab.length ? `${d.hab.filter(x => x[1]).length}/${d.hab.length} erledigt` : ''].filter(Boolean);
  foot.slice(z.oy ? -1 : -2).forEach((t, i, l) => z.text(t, p, z.h - p - 15 - (l.length - 1 - i) * 17, side, 12, { a: .85 }));
  // Fünf Stunden: ab jetzt, oder ab dem nächsten Eintrag, wenn bis dahin nichts ist
  const first = live || soon[0], span = 300;
  let a = tomorrow ? morrow[0].s - 30 : first && first.s > nowM + span - 60 ? first.s - 30 : nowM - 45;
  a = Math.max(0, Math.min(1440 - span, a));
  const x = p + side + 12;
  strip(z, d.timed, x, top + 3, z.w - x - p, z.h - top - p - 6, a, a + span, tomorrow ? null : nowM);
}
function large(z, days, p0) {
  const p = 17, w = z.w - 2 * p, { live, soon, morrow } = next(days), today = days[0], tomorrow = !live && !soon.length && !today.open.length && morrow.length, d = tomorrow ? days[1] : today;
  if (!z.oy) z.text(titleOf(d), p, p - 3, w, 17, { b: true });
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

/* ---- Erinnerungen: für heute und morgen vorausgeplant, sie kommen auch ohne Netz ---- */
const uhr = d => two(d.getHours()) + ':' + two(d.getMinutes()), inMin = n => n <= 1 ? 'In 1 Minute' : `In ${n} Minuten`;
const startOf = (d, m) => new Date(d.date.getFullYear(), d.date.getMonth(), d.date.getDate(), 0, m);
const logbuch = files.joinPath(files.libraryDirectory(), 'planer-erinnert.txt');
const kenn = t => { let h = 5381; for (const c of t) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return h.toString(36); };
async function remind(plan, days) {
  if (!plan && files.fileExists(store)) return; // Auszug gerade nicht lesbar: Geplantes stehen lassen
  try {
    let done = {};
    try { done = JSON.parse(files.readString(logbuch)) || {}; } catch (e) { /* noch keins */ }
    const vor = plan ? plan.vor == null ? 10 : plan.vor : 0, want = {}, now = Date.now();
    if (vor) days.forEach(d => d.timed.forEach(x => {
      const at = startOf(d, x.s), left = at - now;
      // Um Mitternacht beginnt meist nur der Rest eines Termins vom Vortag
      if (x.f || !x.s || left < 6e4) return;
      want['planer-' + kOf(d.date) + '-' + x.s + '-' + kenn(x.t.trim())] = { t: x.t, at, when: +at - vor * 6e4, d: x.d };
    }));
    const old = (await Notification.allPending()).map(n => n.identifier).filter(i => String(i).startsWith('planer-') && !want[i]);
    if (old.length) await Notification.removePending(old);
    const book = {};
    for (const [id, x] of Object.entries(want).sort((a, b) => a[1].when - b[1].when).slice(0, 40)) {
      const late = x.when <= now + 3e3, n = new Notification();
      book[id] = 1;
      if (late && done[id]) continue; // schon gemeldet, auch wenn du sie weggewischt hast
      n.identifier = id; n.threadIdentifier = 'planer'; n.sound = 'default';
      n.title = x.t;
      n.body = `${inMin(late ? Math.max(1, Math.round((x.at - now) / 6e4)) : vor)}, um ${uhr(x.at)} Uhr`;
      n.userInfo = { t: x.t, at: +x.at };
      n.scriptName = Script.name(); // lange drücken zeigt den laufenden Timer
      n.preferredContentHeight = 190;
      n.openURL = 'calshow:' + Math.round((x.at - new Date(2001, 0, 1)) / 1000);
      n.setTriggerDate(new Date(late ? now + 3e3 : x.when));
      await n.schedule();
    }
    files.writeString(logbuch, JSON.stringify(book));
  } catch (e) { /* Mitteilungen nicht erlaubt */ }
}
// Läuft in der Mitteilung selbst, wenn man sie gedrückt hält
async function countdown({ t, at }) {
  const safe = String(t).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`), v = new WebView();
  await v.loadHTML(`<meta name="viewport" content="width=device-width,initial-scale=1"><style>:root{color-scheme:light dark}body{margin:0;height:190px;display:flex;flex-direction:column;justify-content:center;align-items:center;font:600 17px -apple-system,sans-serif;background:light-dark(#fff,#17151b);color:light-dark(#211a2b,#f6f3f9);text-align:center}p{margin:0 20px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:88%}b{font-size:58px;font-variant-numeric:tabular-nums;line-height:1.25}small{font-weight:400;opacity:.7;font-size:15px}</style><p>${safe}</p><b id="b"></b><small id="s"></small><script>const at=${+at};function f(){const r=Math.round((at-Date.now())/1000),n=Math.abs(r),h=Math.floor(n/3600),p=x=>String(x).padStart(2,'0');b.textContent=(h?h+':'+p(Math.floor(n/60)%60):Math.floor(n/60))+':'+p(n%60);s.textContent=r>=0?'bis zum Beginn um ${uhr(new Date(+at))} Uhr':'seit dem Beginn'}f();setInterval(f,250)</script>`);
  await v.present();
}

/* ---- Tagesbriefing ---- */
async function weather(ort) {
  if (!ort) return null;
  const path = files.joinPath(files.libraryDirectory(), 'planer-wetter.txt'), k = kOf(DAY) + ort.lat + ort.lon;
  let old = null;
  try { old = JSON.parse(files.readString(path)); } catch (e) { /* noch keins */ }
  if (old && old.k !== k) old = null;
  if (old && Date.now() - old.at < 40 * 6e4) return old.h;
  try {
    const r = new Request(`https://api.brightsky.dev/weather?lat=${ort.lat}&lon=${ort.lon}&date=${dayAt(0).toISOString()}&last_date=${dayAt(1).toISOString()}`);
    r.timeoutInterval = 8;
    const from = +dayAt(0), h = (await r.loadJSON()).weather.filter(x => x.temperature != null).map(x => [Math.round((new Date(x.timestamp) - from) / 36e5), x.temperature, x.precipitation || 0, x.precipitation_probability == null ? null : x.precipitation_probability, String(x.icon || '').replace(/-(day|night)$/, '')]);
    if (!h.length) throw new Error('leer');
    files.writeString(path, JSON.stringify({ k, at: Date.now(), h }));
    return h;
  } catch (e) { return old && old.h; }
}
function skyText(h) {
  const SKY = { clear: 'klar', 'partly-cloudy': 'leicht bewölkt', cloudy: 'bedeckt', wind: 'windig', fog: 'neblig', rain: 'regnerisch', sleet: 'nasskalt mit Schneeregen', snow: 'verschneit', hail: 'stürmisch mit Hagel', thunderstorm: 'gewittrig' };
  const hour = NOW.getHours(), day = h.filter(x => x[0] < 24), rest = day.filter(x => x[0] >= hour), core = rest.filter(x => x[0] >= 8 && x[0] <= 20), use = core.length ? core : rest, n = {};
  if (!use.length) return '';
  use.forEach(x => { n[x[4]] = (n[x[4]] || 0) + 1; });
  const top = Object.keys(n).sort((a, b) => n[b] - n[a])[0], deg = v => String(Math.round(v) || 0).replace('-', '−') + '°', lo = deg(Math.min(...day.map(x => x[1]))), hi = deg(Math.max(...day.map(x => x[1])));
  // Niederschlag steht am Ende der Stunde, in der er fällt
  const wet = h.filter(x => x[0] > hour && x[2] >= .1 && (x[3] == null || x[3] >= 50)).map(x => x[0] - 1);
  const word = ['rain', 'sleet', 'snow', 'hail', 'thunderstorm'].includes(top), snow = n.snow || n.sleet;
  const rain = word || !wet.length ? '' : wet[0] <= hour ? `, gerade ${snow ? 'mit Schnee' : 'nass'}` : `, ${snow ? 'Schnee' : 'Regen'} ab ${wet[0]} Uhr`;
  return `${hour < 17 ? 'Heute wird es' : 'Es bleibt'} ${SKY[top] || 'wechselhaft'} bei ${lo === hi ? hi : lo + ' bis ' + hi}${rain}.`;
}
// Sätze mit Rang: Bei wenig Platz fallen die mit dem höchsten Rang zuerst weg
function briefing(p, days, sky) {
  const list = [], add = (rank, t) => list.push([rank, t]), b = p.brief || {}, today = kOf(DAY), h = NOW.getHours(), join = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l[l.length - 1];
  if (sky) { const t = skyText(sky); if (t) add(2, t); }
  if (b.d === today && b.s && h < 18) {
    const m = Math.round(b.s / 60), diff = b.sm ? Math.round((b.s - b.sm) / 60) : 0;
    const more = Math.abs(diff) < 60 ? `${Math.abs(diff)} Minuten` : `${Math.floor(Math.abs(diff) / 60)}:${two(Math.abs(diff) % 60)} Stunden`;
    add(4, `Du hast ${Math.floor(m / 60)}:${two(m % 60)} Stunden geschlafen${Math.abs(diff) < 20 ? b.sm ? ', wie üblich' : '' : `, ${more} ${diff > 0 ? 'mehr' : 'weniger'} als sonst`}.`);
  }
  const t = days[0], left = t.timed.filter(x => !x.f && x.s + x.d > nowM), say = l => join([...l.slice(0, l.length > 3 ? 2 : 3).map(x => `${clip(x.t, 10, 170)} um ${hm(x.s)}`), ...(l.length > 3 ? [`${l.length - 2} weitere Einträge`] : [])]);
  const whole = t.allDay.map(x => x.t.trim()).slice(0, 2), open = t.open.filter(x => x.k !== 't');
  if (left.length) add(1, `${h < 12 ? 'Heute steht an' : 'Noch vor dir'}: ${say(left)}.`);
  else if (h < 12 && !open.length) add(1, 'Dein Kalender ist heute frei.');
  if (whole.length) add(6, `Ganztägig: ${join(whole)}.`);
  if (open.length) add(5, open.length === 1 ? `Offen ist noch: ${open[0].t.trim()}.` : `Dazu ${open.length} offene Aufgaben.`);
  // Bereitschaft: Form aus dem Training, HRV und Ruhepuls von heute gegen den eigenen Schnitt
  if (b.f != null && h < 20) {
    const train = t.open.concat(left).find(x => x.k === 't'), name = train ? `: ${train.t.trim()}` : '', tired = b.d === today && b.low;
    add(3, b.f < -30 ? 'Du bist stark belastet, gönn dir heute Ruhe.' : tired ? `Deine Erholung liegt unter deinem Schnitt, trainiere locker${name}.` : b.f < -10 ? `Du bist gut im Training und kannst weitermachen${name}.` : `Du bist erholt und bereit zu trainieren${name}.`);
  }
  if (h >= 18) { const n = days[1].timed.filter(x => !x.f); if (n.length) add(left.length ? 4 : 1, `Morgen: ${say(n)}.`); }
  return list.length ? list : [[1, 'Heute ist nichts geplant.']];
}

/* ---- Zusammenbauen ---- */
if (config.runsInNotification && args.notification && args.notification.userInfo && args.notification.userInfo.at) { await countdown(args.notification.userInfo); return; }
const plan = await fetchPlan(), ev = await liveEvents((plan && plan.live) || []);
const days = [dayPlan(plan, ev, 0), dayPlan(plan, ev, 1)];
await remind(plan, days);

// Neu zeichnen, sobald sich etwas ändert: Beginn, Ende oder kurz vorher. Wann genau, entscheidet das iPhone.
function refresh() {
  const vor = (plan && plan.vor) || 10, l = [Date.now() + 10 * 6e4];
  days[0].timed.forEach(x => [x.s - vor, x.s, x.s + x.d].forEach(m => l.push(+startOf(days[0], m))));
  return new Date(Math.min(...l.filter(v => v > Date.now() + 6e4)));
}
// Der nächste Eintrag der kommenden drei Stunden bekommt einen Timer, der von selbst weiterläuft
const soonest = days[0].timed.find(x => !x.f && x.s > nowM && x.s <= nowM + 180);
const hell = !!(plan && plan.hell), INK = new Color(hell ? '#211a2b' : '#f6f3f9'), WARM = new Color(hell ? '#a63a0c' : '#ff9a66');
function timer(box, x, size, width) {
  const s = box.addStack();
  s.size = new Size(width, Math.ceil(size * 1.4));
  const d = s.addDate(startOf(days[0], x.s));
  d.applyTimerStyle(); d.rightAlignText(); d.font = Font.semiboldSystemFont(size); d.textColor = WARM; d.lineLimit = 1; d.minimumScaleFactor = .7;
}
function label(box, t, size, bold, color) {
  const x = box.addText(t);
  x.font = bold ? Font.semiboldSystemFont(size) : Font.regularSystemFont(size);
  x.textColor = color || INK; x.lineLimit = 1; x.minimumScaleFactor = .8;
  return x;
}
async function build(family) {
  const w = new ListWidget(), [W, H] = sizeOf(family), x = plan && soonest, busy = days[0].timed.some(q => !q.f && q.s <= nowM && q.s + q.d > nowM);
  // Im kleinen Widget steht oben der laufende Eintrag, dann gehört der Timer nicht dorthin
  const oy = x && !(family === 'small' && busy) ? family === 'large' ? 40 : 32 : 0, z = brush(W, H, hell, oy);
  w.backgroundColor = new Color(hell ? '#ffffff' : '#17151b');
  if (!plan) {
    z.text('Planer', 15, 13, W - 30, 13, { b: true, a: .7 });
    wrap('Öffne den Planer einmal', 16, W - 30).forEach((t, i) => z.text(t, 15, 38 + i * 21, W - 30, 16, { b: true }));
  } else (family === 'small' ? small : family === 'medium' ? medium : large)(z, days, plan);
  w.setPadding(0, 0, 0, 0);
  if (oy) {
    const p = family === 'large' ? 17 : 15, size = family === 'large' ? 17 : family === 'medium' ? 14 : 12, s = w.addStack();
    s.size = new Size(W, oy); s.setPadding(p - 5, p, 0, p); s.centerAlignContent();
    label(s, family === 'large' ? clip(`${WD[days[0].date.getDay()].slice(0, 2)} ${days[0].date.getDate()}. ${MON[days[0].date.getMonth()]}`, size, W - 150) : family === 'medium' ? clip('Gleich: ' + x.t, size, W - 120) : 'Beginnt in', size, true, family === 'small' ? new Color(hell ? '#211a2b' : '#f6f3f9', .7) : INK);
    s.addSpacer();
    timer(s, x, size, family === 'large' ? 90 : family === 'medium' ? 74 : 54);
  }
  const img = w.addImage(z.g.getImage());
  img.centerAlignImage();
  return w;
}
async function brief(family) {
  const w = new ListWidget(), small = family === 'small', h = NOW.getHours();
  w.backgroundColor = new Color(hell ? '#ffffff' : '#17151b');
  w.setPadding(14, 16, 14, 16);
  const s = w.addStack();
  s.centerAlignContent();
  label(s, h < 11 ? 'Guten Morgen' : h < 18 ? 'Dein Tag' : 'Guten Abend', small ? 12 : 14, true, WARM);
  s.addSpacer();
  if (!small) label(s, `${WD[DAY.getDay()].slice(0, 2)} ${DAY.getDate()}. ${MON[DAY.getMonth()]}`, 13, false, new Color(hell ? '#211a2b' : '#f6f3f9', .7));
  w.addSpacer(small ? 6 : 8);
  let list = plan ? briefing(plan, days, await weather(plan.ort)) : [[1, 'Öffne den Planer einmal.']];
  const [W, H] = sizeOf(family), room = H - 28 - (small ? 25 : 28), sizes = small ? [15, 14, 13, 12] : family === 'medium' ? [18, 17, 16, 15, 14, 13] : [21, 20, 19, 18, 17, 16, 15];
  const say = () => list.map(x => x[1]).join(' ');
  const high = size => { let n = 1, x = 0; for (const word of say().split(' ')) { const l = widthOf(word + ' ', size); if (x && x + l > W - 32) { n++; x = 0; } x += l; } return n * size * 1.24; };
  let size = sizes.find(v => high(v) <= room);
  while (!size && list.length > 1) { const worst = Math.max(...list.map(x => x[0])); list = list.filter(x => x[0] !== worst); size = sizes.find(v => high(v) <= room); }
  const t = w.addText(say());
  t.font = Font.regularSystemFont(size || sizes[sizes.length - 1]); t.textColor = INK; t.minimumScaleFactor = .7;
  w.addSpacer();
  return w;
}
// Sperrbildschirm: nächster Eintrag mit Timer
function lockscreen(family) {
  const w = new ListWidget(), x = days[0].timed.find(q => !q.f && q.s > nowM), T = x && x.s <= nowM + 180;
  const dark = new Color('#ffffff');
  if (family === 'accessoryInline') label(w, x ? `${hm(x.s)} ${x.t}` : 'Nichts mehr geplant', 14, false, dark);
  else if (family === 'accessoryCircular') {
    w.addAccessoryWidgetBackground = true;
    if (T) { const d = w.addDate(startOf(days[0], x.s)); d.applyTimerStyle(); d.centerAlignText(); d.font = Font.semiboldSystemFont(14); d.textColor = dark; d.lineLimit = 1; d.minimumScaleFactor = .5; } else label(w, x ? hm(x.s) : '–', 14, true, dark).centerAlignText();
  } else {
    label(w, x ? x.t : 'Nichts mehr geplant', 15, true, dark);
    if (x) label(w, `${hm(x.s)} bis ${hm(x.s + x.d)}`, 13, false, dark);
    if (T) { const d = w.addDate(startOf(days[0], x.s)); d.applyTimerStyle(); d.font = Font.semiboldSystemFont(15); d.textColor = dark; d.lineLimit = 1; }
  }
  return w;
}
const fam = String(config.widgetFamily || ''), wantBrief = /brief/i.test(String(args.widgetParameter || ''));
const family = ['small', 'medium'].includes(fam) ? fam : 'large';
const widget = fam.startsWith('accessory') ? lockscreen(fam) : wantBrief ? await brief(family) : await build(family);
widget.url = 'calshow:' + Math.round((NOW - new Date(2001, 0, 1)) / 1000);
widget.refreshAfterDate = refresh();
Script.setWidget(widget);
if (!config.runsInWidget && !config.runsInAccessoryWidget) await widget.presentLarge();
// PLANER-WIDGET-ENDE
