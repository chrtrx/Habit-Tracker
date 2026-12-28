// Gedankenraum: Übersicht als Karte im Tab „Ziele“, dazu ein großes Schmierblatt: runde Blasen, die ineinanderfließen, Punkte an feinen Linien, freie Blasen und Stift.
// Baum: { t Text, c Unterpunkte, d erledigt }. Fürs Blatt: x y Platz, k Farbe, f Schriftgröße freier Blasen, s Striche, i feste Kennung für den Abgleich. An der Wurzel: z freie Blasen, b Zettel, Formen, Pfeile und Fotos (brett.js).
// Inhalte liegen auf dem Gerät und, wenn eingeschaltet, verschlüsselt im Abgleich (abgleich.js). Das Repo ist öffentlich, hier gehören keine privaten Punkte hinein.
(() => {
  const KEY = 'np:mindmap'; // „np:“, damit die Karte mit ins Backup kommt
  const MAX = 800, LEN = 200;
  const { S, saveItem, delItem: del, render, toast } = window.planer;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const tag = () => [...crypto.getRandomValues(new Uint8Array(8))].map(b => (b & 31).toString(32)).join('');
  const node = t => ({ i: tag(), t: String(t).trim().slice(0, LEN), c: [] });
  const num = (o, k) => { if (k in o && !Number.isFinite(o[k])) delete o[k]; };
  // Prüft den Baum und wirft kaputte Angaben fürs Blatt weg, statt die Karte zu verlieren
  const valid = n => {
    if (!n || typeof n.t !== 'string' || !Array.isArray(n.c) || !n.c.every(valid)) return false;
    for (const k of ['x', 'y', 'k', 'f']) num(n, k);
    if ('s' in n) { n.s = Array.isArray(n.s) ? n.s.filter(s => s && s.w > 0 && Array.isArray(s.p) && s.p.length > 1 && s.p.every(Number.isFinite)) : []; if (!n.s.length) delete n.s; }
    if ('b' in n) n.b = Array.isArray(n.b) ? n.b.filter(b => brett.gut(b)) : [];
    if ('z' in n) n.z = Array.isArray(n.z) ? n.z.filter(z => valid(z) && Number.isFinite(z.x) && Number.isFinite(z.y) && z.f > 0) : [];
    return true;
  };
  // Zettel, Formen, Pfeile und Fotos. Bekommt alles Gemeinsame von hier, die Pfeilfunktionen lesen immer den aktuellen Stand
  const area = Object.assign(document.createElement('div'), { className: 'mf', innerHTML: '<div class="mz"><button data-a="undo" aria-label="Zurück"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/></svg></button><button data-a="redo" aria-label="Wiederherstellen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3"/></svg></button></div><canvas aria-label="Blatt mit deinen Themen. Als Liste bekommst du sie über „Als Text kopieren“."></canvas>' }), cv = area.lastChild, zv = area.firstChild, g = cv.getContext('2d');
  const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const brett = window.brett({
    g, area, toast, tag, I, root: () => root, cam: () => cam, size: () => [W, H], sheet: () => sheet, where: () => where, offen: () => !all.hidden, tw: t => tw(t), wrap: (t, m) => wrap(t, m), words: (...a) => words(...a), circ: o => circ(o), box: o => box(o), klar: o => cam.k * o.card.cd.s > .7, zurBlase: (b, t) => zurBlase(b, t), hin: b => fly(keep(() => frame([b], 30, brett.box))),
    redraw: () => redraw(), note: f => note(f), snap: () => snap(), done: () => done(), bars: () => bars(), build: () => build(), hit: p => hit(p), world: p => world(p), local: e => local(e), listOf: n => listOf(n), ohne: () => { sel = null; pal = false; }, schreib: (b, frisch) => schreib(b, frisch),
  });
  let root = (() => { try { const r = JSON.parse(localStorage.getItem(KEY)); return valid(r) ? r : null; } catch { return null; } })();
  let paste = false;
  // Jeder Punkt braucht eine eigene Kennung, sonst lassen sich zwei Geräte nicht zusammenführen
  function ids(r) { const seen = new Set(); (function f(n) { for (const x of [...n.c, ...(n.z || [])]) { if (typeof x.i !== 'string' || !/^\w{1,16}$/.test(x.i) || seen.has(x.i)) x.i = tag(); seen.add(x.i); f(x); } })(r); return r; }
  if (root) ids(root);

  const save = () => { try { root ? localStorage.setItem(KEY, JSON.stringify(root)) : localStorage.removeItem(KEY); } catch { alert('Der Speicher ist voll, die Änderung wurde nicht gesichert.'); } dispatchEvent(new Event('mindmap')); };
  const count = n => [...n.c, ...(n.z || [])].reduce((s, x) => s + 1 + count(x), 0);

  // Fortschritt zählt nur Punkte ohne Unterpunkte
  const leaves = n => n.c.length ? n.c.flatMap(leaves) : [n];
  const progress = n => { const l = n.c.length ? leaves(n) : []; return [l.filter(x => x.d).length, l.length]; };
  // Jeder Bereich behält seine Farbe bis in die Stichpunkte
  const COLORS = ['#b79df0', '#ff9270', '#f07ab8', '#59b2ea', '#7ed492', '#f2c14e', '#4fd0c2', '#d3a98a'];
  const color = i => COLORS[i % COLORS.length];
  // Dieselben Farben kräftig, für das leuchtende Blatt
  const VIV = { '#b79df0': '#8a55f7', '#ff9270': '#ff5426', '#f07ab8': '#f0389c', '#59b2ea': '#1261bd', '#7ed492': '#12855a', '#f2c14e': '#f7b21a', '#4fd0c2': '#0f8a86', '#d3a98a': '#d0803c', '#8d3190': '#b0359a' };

  /* ---- Text rein, Text raus: Einrückung bestimmt die Ebene ---- */
  function parse(text) {
    const lines = text.replace(/\t/g, '  ').split(/\r?\n/).filter(l => l.trim() && !/^\s*```/.test(l)).slice(0, MAX);
    const top = { t: 'Meine Themen', c: [] }, stack = [{ ind: -1, n: top }];
    for (const l of lines) {
      const ind = l.search(/\S/), n = node(l.replace(/^\s*(?:[-*•]\s+)?(\[[ xX]\]\s*)?/, ''));
      if (/^\s*(?:[-*•]\s+)?\[[xX]\]/.test(l)) n.d = 1;
      if (!n.t) continue;
      while (stack.at(-1).ind >= ind) stack.pop();
      stack.at(-1).n.c.push(n);
      stack.push({ ind, n });
    }
    return top.c.length === 1 && top.c[0].c.length ? top.c[0] : top.c.length ? top : null;
  }
  const print = (n, d = 0) => '  '.repeat(d) + (d > 2 ? '- ' : '') + (n.d ? '[x] ' : '') + n.t + '\n' + n.c.map(x => print(x, d + 1)).join('') + (n.z?.length ? print({ t: 'Freie Blasen', c: n.z }, d + 1) : '') + (n.b?.some(b => b.t) ? print({ t: 'Zettel', c: n.b.filter(b => b.t).map(b => ({ t: b.t.replace(/\s+/g, ' '), c: [] })) }, d + 1) : '');

  /* ---- Anzeige ---- */
  const el = document.createElement('section');
  el.className = 'card';
  el.id = 'cMind';
  document.querySelector('main').append(el);
  // Führendes Emoji wird zum Symbol, sonst der erste Buchstabe
  const split = t => { const m = t.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.+)$/u); return m ? [m[1], m[2]] : ['', t]; };
  const bare = t => split(t)[1]; // Emojis bleiben im Text gespeichert, das Blatt zeigt sie nicht
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const state = n => { const [d, all] = progress(n); return !all ? 'leer' : d === all ? 'fertig' : d ? `${d} von ${all}` : plural(all, 'Punkt', 'Punkte'); };

  // Übersicht: Mitte und Bereiche, ein Tipp öffnet die große Fläche an dieser Stelle
  function map() {
    const n = root.c.length, X = 180, Y = 214, rx = n > 2 ? 126 : 0, ry = 160, pc = (v, of) => (v / of * 100).toFixed(2) + '%';
    const pos = root.c.map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [X + rx * Math.cos(a), Y + ry * Math.sin(a), a]; });
    const tone = i => VIV[COLORS[root.c[i].k ?? -1] || color(i)], nr = n > 6 ? 38 : 47, tube = [[1, 1], [.55, .62], [.22, .3]];
    return `<div class="mm${n > 6 ? ' eng' : ''}"><svg viewBox="0 0 360 430" aria-hidden="true"><defs>${tube.map(([, a], j) => pos.map(([x, y], i) => `<linearGradient id="mz${j}${i}" gradientUnits="userSpaceOnUse" x1="${X}" y1="${Y}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"><stop offset=".35" stop-color="${mix(VIV['#8d3190'], '#0a080c', a)}"/><stop offset=".7" stop-color="${mix(tone(i), '#0a080c', a)}"/></linearGradient>`).join('')).join('')}</defs>${tube.map(([m], j) => pos.map(([x, y], i) => `<path fill="url(#mz${j}${i})" d="${neck(X, Y, 54 * (.9 + m * .1), x, y, nr * (.86 + m * .1), nr * .2 * m)}"/>`).join('')).join('')}</svg>
      <button class="mid" data-do="open"><span>${esc(split(root.t)[1])}</span><small>${state(root)}</small></button>
      ${root.c.map((c, i) => `<button class="nd" data-go="${i}" style="--c:${tone(i)};left:${pc(pos[i][0], 360)};top:${pc(pos[i][1], 430)}"><span>${esc(bare(c.t))}</span><small>${state(c)}</small></button>`).join('')}</div>`;
  }
  const areas = () => `<ul>${root.c.map((c, i) => `<li><button class="tx" data-go="${i}">${esc(c.t)}<small>${state(c)}</small></button></li>`).join('')}</ul>`;

  function draw() { show(); dispatchEvent(new Event('mindmap-karte')); }
  function show() {
    const top = `<div class="hd"><h2>Gedankenraum</h2>${root ? `<small>${plural(count(root), 'Eintrag', 'Einträge')}</small>` : ''}</div>`;
    if (paste || !root) {
      el.innerHTML = top + `<p class="mute">${root ? 'Der eingefügte Text ersetzt deine jetzige Karte.' : 'Sammle hier, was dich beschäftigt: Bereiche, Themen und Stichpunkte.'}</p>
        ${root ? '' : '<button class="los clip" data-do="neu">Neue Mindmap beginnen</button>'}<button class="los clip" data-do="clip">Aus Zwischenablage übernehmen</button><p class="mute" id="mmHint" role="status"></p>
        <form data-f="paste"><textarea rows="7" aria-label="Themen als Text" placeholder="Ich&#10;  Sport&#10;    Training&#10;      - Plan für Januar"></textarea><p class="mute">Eine Zeile pro Punkt. Einrücken mit zwei Leerzeichen macht daraus einen Unterpunkt.</p>
        <div class="acts"><button class="add">Übernehmen</button>${root ? '<button type="button" class="pill" data-do="cancel">Abbrechen</button>' : ''}</div></form>`;
      return;
    }
    el.innerHTML = top + (root.c.length > 8 ? areas() : map()) + `<button class="los clip" data-do="open">Schmierblatt öffnen</button>
      <div class="acts"><button class="pill" data-do="copy">Als Text kopieren</button><button class="pill" data-do="paste">Text einfügen</button></div>`;
  }

  /* ---- Große Fläche. Je näher man herangeht, desto mehr steht da ---- */
  const ACT = {
    neu: ['Blase', '<circle cx="12" cy="12" r="8.500"/><path d="M12 8.500v7M8.500 12h7"/>'], ding: ['Einfügen', '<path d="M12 5v14M5 12h14"/>'], wahl: ['Auswahl', '<path stroke-dasharray="3 3.500" d="M12 4c5 0 8 2.500 8 6s-3 6-8 6-8-2.500-8-6 3-6 8-6z"/><path d="M8 16c-1 2 0 4 2 4"/>'], pfeil: ['Pfeil', '<path d="M5 19 19 5M10 5h9v9"/>'], pen: ['Zeichnen', '<path d="M4 20c4 0 3-4 6-4s2 3 5 3 5-2 5-2M8 12l8-8 3 3-8 8-4 1z"/>'], tidy: ['Ordnen', '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>'],
    kid: ['Darunter', '<path d="M5 4v7a3 3 0 0 0 3 3h4M17 10v8M13 14h8"/>'], tick: ['Erledigt', '<path d="m5 12.5 4.5 4.5L19 7.5"/>'], ren: ['Name', '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>'],
    col: ['Farbe', '<path d="M12 4s6 6.500 6 10.500a6 6 0 0 1-12 0C6 10.500 12 4 12 4z"/>'], todo: ['Heute', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'], del: ['Löschen', '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'],
  };
  const all = document.createElement('div');
  all.id = 'mmAll';
  all.hidden = true;
  all.setAttribute('role', 'dialog');
  all.setAttribute('aria-modal', 'true');
  all.setAttribute('aria-label', 'Gedankenraum');
  all.innerHTML = `<div class="mb"><button data-a="zu">Fertig</button><input type="search" autocomplete="off" enterkeyhint="search" placeholder="Suchen" aria-label="Im Gedankenraum suchen"><button data-a="fit" aria-label="Alles zeigen">${I('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>')}</button><button data-a="bild" aria-label="Als Bild teilen">${I('<path d="M12 15V4M8 7.500 12 4l4 3.500M6 11H5v9h14v-9h-1"/>')}</button></div>
    <form class="mb me" hidden><input maxlength="${LEN}" autocomplete="off" enterkeyhint="done"><textarea hidden rows="3" maxlength="1000" aria-label="Text"></textarea><button type="submit" class="add">OK</button><button type="button" data-a="ende">Fertig</button></form>
    <div class="mh" hidden></div><div class="mt" role="toolbar" aria-label="Aktionen"></div>`;
  document.body.append(all);
  all.querySelector('.mh').before(area);
  const [bar, form, found, tools, block] = ['.mb', '.me', '.mh', '.mt', 'textarea'].map(q => all.querySelector(q)), seek = bar.querySelector('input'), field = form.querySelector('input');
  const calm = matchMedia('(prefers-reduced-motion:reduce)'), FONT = '"Instrument Sans",system-ui,sans-serif';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), KMIN = .04, KMAX = 40;
  const INK = ['', '#ff6a2b', '#2c8fe0', '#d8449a', '#2f9d5c']; // leer: Weiß
  const INAME = ['Weiß', 'Orange', 'Blau', 'Pink', 'Grün'];
  let sel = null, edit = null, cam = { x: 0, y: 0, k: 1 }, run = 0, W = 1, H = 1, pend = 0, pen = false, pc = 0, rub = false, line = null, past = [], vor = [], drag = null, pal = false, dick = 0, still = false;

  /* ---- Maße: Mitte, Bereiche und Themen sind Kreise. Die Punkte eines Themas fächern sich auf seiner Außenseite auf ---- */
  const RM = 64, RA = 46, RT = 30, TF = 8.2, RF = [5.2, 4.5, 4, 3.6], LW = 104;
  let wide = new Map(), cards = new WeakMap();
  const tw = t => { let w = wide.get(t); if (w == null) { g.font = `600 100px ${FONT}`; w = g.measureText(t).width / 100; wide.set(t, w); } return w; };
  function wrap(t, max) {
    const out = [], sp = tw(' '); let l = '', lw = 0;
    for (let w of t.split(/\s+/)) {
      while (tw(w) > max && w.length > 1) { let i = Math.max(1, Math.floor(w.length * max / tw(w))); while (i > 1 && tw(w.slice(0, i)) > max) i--; if (l) { out.push(l); l = ''; lw = 0; } out.push(w.slice(0, i)); w = w.slice(i); }
      if (l && lw + sp + tw(w) > max) { out.push(l); l = w; lw = tw(w); } else { lw += (l ? sp : 0) + tw(w); l = l ? l + ' ' + w : w; }
    }
    if (l || !out.length) out.push(l);
    return out;
  }
  // Text in einen Kreis setzen: so groß wie möglich, sehr lange Texte machen den Kreis größer. Emojis bleiben weg
  const discs = new Map();
  function disc(t, R, max, min) {
    const key = R + '|' + max + '|' + t, old = discs.get(key);
    if (old) return old;
    const name = bare(t), long = Math.min(11, Math.max(...name.split(/\s+/).map(tw)) + .01); let best = null; // Wörter nur trennen, wenn sie sehr lang sind
    for (const m of [4, 5.5, 7, 9, 12, 16, 22]) {
      const ls = wrap(name, Math.max(m, long)), q = Math.max(...ls.map((l, i) => Math.hypot(tw(l) / 2, Math.abs(i - (ls.length - 1) / 2) * 1.12 + .42)));
      if (!best || q < best.q - .01) best = { q, ls };
    }
    const f = clamp(R * .76 / best.q, min, max), d = { f, ls: best.ls, R: Math.max(R, best.q * f / .76) };
    if (discs.size > 3000) discs.clear();
    discs.set(key, d);
    return d;
  }
  // Ein Thema mit seinen Punkten. Alles gemessen von der Mitte des Kreises, side: 1 rechts, -1 links
  function cardOf(n, s, side = 1) {
    const old = cards.get(n);
    if (old && old.s === s && old.side === side) return old;
    const d = disc(n.t, RT, TF, 4.4), R = d.R * s, rows = [];
    let y = 0;
    (function flow(l, dep, from) {
      for (const c of l) {
        const f = RF[Math.min(dep, 3)] * s, ls = wrap(bare(c.t), LW * s / f), h = ls.length * f * 1.2 + f * .95, r = { n: c, d: dep, y, h, f, ls, from, end: 0 };
        rows.push(r); y += h; flow(c.c, dep + 1, r); r.end = y;
      }
    })(n.c, 0, null);
    for (const r of rows) {
      r.y -= y / 2; r.end -= y / 2; r.my = r.y + r.f * 1.08;
      const arc = Math.max(R * .62, Math.sqrt(Math.max(0, (R + 13 * s) ** 2 - r.my ** 2)));
      r.x = Math.max(arc, r.from ? Math.abs(r.from.x) + 9 * s : 0) * side; r.w = r.f * 1.7 + Math.max(...r.ls.map(tw)) * r.f;
    }
    const out = Math.max(R, ...rows.map(r => Math.abs(r.x) + r.w)), t = Math.max(R, y / 2);
    const cd = { s, side, R, f: d.f * s, ls: d.ls, rows, l: side > 0 ? -R : -out, t: -t, w: R + out, h: 2 * t };
    cards.set(n, cd);
    return cd;
  }

  /* ---- Blatt: jedes Thema hat einen freien Platz, gemessen vom Thema darüber ---- */
  let sheet = [], where = new Map();
  const free = () => root.z ||= [];
  const tint = (n, i) => COLORS[n.k ?? -1] || (i < 0 ? '#f2c14e' : color(i));
  const sideOf = (n, a) => Math.sign(Math.abs(n.x) > 2 ? n.x : a.x) || 1; // die Punkte zeigen vom Bereich weg
  function build() {
    sheet = []; where = new Map();
    const put = o => { sheet.push(o); where.set(o.n, o); o.cd?.rows.forEach(r => where.set(r.n, { kind: 'row', n: r.n, card: o, r })); return o; };
    const mid = put({ kind: 'mid', n: root, x: root.x || 0, y: root.y || 0, c: '#8d3190', d: disc(root.t, RM, 17, 7) });
    root.c.forEach((a, i) => { const c = tint(a, i), o = put({ kind: 'area', n: a, x: mid.x + a.x, y: mid.y + a.y, c, d: disc(a.t, RA, 14, 6) }); a.c.forEach(n => put({ kind: 'card', n, up: a, x: o.x + n.x, y: o.y + n.y, c: COLORS[n.k ?? -1] || c, cd: cardOf(n, 1, sideOf(n, a)) })); });
    for (const n of root.z || []) put({ kind: 'free', n, x: n.x, y: n.y, c: tint(n, -1), cd: cardOf(n, n.f / TF) });
  }
  // Von Weitem werden die Kreise größer, damit der Überblick lesbar bleibt. Dann sind die Punkte ausgeblendet
  const swell = o => o.kind === 'free' ? 1 : 1 + ({ mid: .5, area: .68, card: .5 })[o.kind] * clamp((.92 - cam.k) / .5, 0, 1);
  function circ(o) { const d = o.cd || o.d, m = swell(o); return { x: o.x, y: o.y, R: d.R * m, f: d.f * m, ls: d.ls }; }
  const round_ = o => { const c = circ(o); return { l: c.x - c.R, t: c.y - c.R, w: 2 * c.R, h: 2 * c.R }; };
  function box(o) {
    if (o.kind === 'row') { const r = o.r, x = o.card.x + r.x, m = r.f * .7; return { l: r.x > 0 ? x - m : x + m - r.w, t: o.card.y + r.y, w: r.w, h: r.h }; }
    if (!o.cd) return round_(o);
    return { l: o.x + o.cd.l, t: o.y + o.cd.t, w: o.cd.w, h: o.cd.h };
  }
  const fontOf = o => o.kind === 'row' ? o.r.f : circ(o).f;

  // Platzbedarf rund um die Mitte, mit Luft für größere Kreise im Überblick
  const room = (n, side) => { const c = cardOf(n, 1, side), m = c.R * 1.5, l = Math.min(c.l, -m), t = Math.min(c.t, -m); return { l, t, r: Math.max(c.l + c.w, m), b: Math.max(c.t + c.h, m) }; };
  const ball = R => ({ l: -R, t: -R, r: R, b: R });
  const lapX = (a, b, m) => Math.min(a.x + a.e.r - b.x - b.e.l, b.x + b.e.r - a.x - a.e.l) + m, lapY = (a, b, m) => Math.min(a.y + a.e.b - b.y - b.e.t, b.y + b.e.b - a.y - a.e.t) + m;
  // Alles neu ordnen: Bereiche rund um die Mitte, Themen nach außen aufgefächert, dann auseinanderschieben, bis nichts mehr überlappt
  function ringed() {
    const N = root.c.length, busy = Math.max(0, N - 5) * 38 + Math.max(0, root.c.reduce((q, a) => q + a.c.length, 0) / (N || 1) - 3) * 16, items = [{ x: 0, y: 0, e: ball(RM * 1.4), fix: 1 }];
    root.c.forEach((a, i) => {
      const w = -Math.PI / 2 + (N === 2 ? .5 : 0) + i * 2 * Math.PI / N, A = { n: a, x: Math.cos(w) * (175 + busy), y: Math.sin(w) * (205 + busy), e: ball(disc(a.t, RA, 14, 6).R * 1.5), far: 172 + busy }, m = a.c.length;
      items.push(A);
      a.c.forEach((n, j) => {
        const v = w + (m > 1 ? (j / (m - 1) - .5) * Math.min(N > 5 ? 3 : 3.8, 1.15 * (m - 1)) : 0), side = Math.sign(+Math.cos(v).toFixed(3)) || (j % 2 ? -1 : 1), d = 112 + Math.floor(j / 8) * 60;
        items.push({ n, up: A, side, x: A.x + Math.cos(v) * d, y: A.y + Math.sin(v) * d, e: room(n, side), far: 104 });
      });
    });
    for (let t = 0; t < 420; t++) {
      const pull = t < 330 ? .07 : 0;
      for (const o of items) if (!o.fix && pull) { const u = o.up || items[0], dx = o.x - u.x, dy = o.y - u.y, d = Math.hypot(dx, dy) || 1, m = (d - o.far) / d * pull; o.x -= dx * m; o.y -= dy * m; }
      for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], px = lapX(a, b, 9); if (px <= 0) continue; const py = lapY(a, b, 9); if (py <= 0) continue;
        const wa = a.fix ? 0 : b.fix ? 1 : .5, k = px < py ? 'x' : 'y', v = Math.min(px, py) * (Math.sign(b[k] - a[k]) || 1);
        a[k] -= v * wa; b[k] += v * (1 - wa);
      }
      for (const o of items) if (o.up && (o.x - o.up.x) * o.side < 5) o.x = o.up.x + 5 * o.side;
    }
    // Wer dabei zu weit weggeschoben wurde, sucht sich näher am Bereich einen freien Platz
    for (const o of items) if (o.up && (Math.hypot(o.x - o.up.x, o.y - o.up.y) > 165 || items.some(q => q !== o && lapX(q, o, 0) > 1 && lapY(q, o, 0) > 1))) {
      const n = {}; seekSpot(n, o.up.x, o.up.y, Math.atan2(o.y - o.up.y, o.x - o.up.x), 96, x => room(o.n, Math.sign(Math.abs(x) > 2 ? x : o.up.x) || 1), items.filter(q => q !== o));
      if (Math.hypot(n.x, n.y) < Math.hypot(o.x - o.up.x, o.y - o.up.y) || items.some(q => q !== o && lapX(q, o, 0) > 1 && lapY(q, o, 0) > 1)) { o.x = o.up.x + n.x; o.y = o.up.y + n.y; const v = Math.abs(n.x) > 2 ? n.x : o.up.x; o.e = room(o.n, Math.sign(v) || 1); }
    }
    // Freie Blasen bleiben, wo sie sind, außer sie lägen jetzt auf etwas anderem
    for (const n of root.z || []) {
      const c = cardOf(n, n.f / TF), e = { l: c.l, t: c.t, r: c.l + c.w, b: c.t + c.h }, me = { x: n.x, y: n.y, e };
      if (!items.some(t => lapX(t, me, 5) > 0 && lapY(t, me, 5) > 0)) { items.push(me); continue; }
      const q = {}, o = seekSpot(q, n.x, n.y, Math.atan2(n.y, n.x), 13, () => e, items); n.x = o.x; n.y = o.y; items.push(o);
    }
    // Zettel, Text und Fotos rücken aus dem Weg, Gesperrtes bleibt liegen
    for (const b of brett.list()) if ('ztp'.includes(b.a) && !b.l) {
      const e = { l: -b.w / 2, t: -b.h / 2, r: b.w / 2, b: b.h / 2 }, me = { x: b.x, y: b.y, e };
      if (items.some(t => lapX(t, me, 5) > 0 && lapY(t, me, 5) > 0)) { const o = seekSpot({}, b.x, b.y, Math.atan2(b.y, b.x), 13, () => e, items); b.x = me.x = o.x; b.y = me.y = o.y; }
      items.push(me);
    }
    for (const o of items) if (o.n) { o.n.x = +(o.x - (o.up?.x || 0)).toFixed(1); o.n.y = +(o.y - (o.up?.y || 0)).toFixed(1); }
  }
  // Nächster freier Platz um einen Punkt, zuerst in Richtung dir
  function seekSpot(n, cx, cy, dir, from, size, taken) {
    for (let d = from; d < from + 900; d += 13) for (let i = 0; i < 36; i++) {
      const w = dir + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 18, x = Math.cos(w) * d, y = Math.sin(w) * d, o = { x: cx + x, y: cy + y, e: size(x) };
      if (taken.some(t => lapX(t, o, 5) > 0 && lapY(t, o, 5) > 0)) continue;
      n.x = +x.toFixed(1); n.y = +y.toFixed(1); return o;
    }
    n.x = Math.cos(dir) * from; n.y = Math.sin(dir) * from;
    return { x: cx + n.x, y: cy + n.y, e: size(n.x) };
  }
  // Themen ohne Platz bekommen einen freien in der Nähe. anew: alles neu ordnen
  function place(anew) {
    const fine = n => Number.isFinite(n.x) && Number.isFinite(n.y);
    if (!(root.v >= 3)) { root.v = 3; anew = true; } // Kreise brauchen andere Plätze als früher
    if (anew || !root.c.some(fine)) ringed();
    else {
      const taken = [{ x: 0, y: 0, e: ball(RM * 1.4) }], add = (x, y, e) => taken.push({ x, y, e });
      for (const a of root.c) if (fine(a)) { add(a.x, a.y, ball(RA * 1.5)); for (const n of a.c) if (fine(n)) add(a.x + n.x, a.y + n.y, room(n, sideOf(n, a))); }
      const find = (n, cx, cy, dir, from, size) => taken.push(seekSpot(n, cx, cy, dir, from, size, taken));
      root.c.forEach((a, i) => { if (!fine(a)) find(a, 0, 0, -Math.PI / 2 + i * 2.4, 172, () => ball(RA * 1.5)); });
      for (const a of root.c) for (const n of a.c) if (!fine(n)) find(n, a.x, a.y, Math.atan2(a.y, a.x), 104, x => room(n, sideOf({ x }, a)));
    }
    build();
  }
  // Braucht ein Thema mehr Platz, rücken die Nachbarn nach, die es sonst überdecken würde
  const spanOf = n => { const o = where.get(n); return o?.kind === 'card' ? { x: o.x, y: o.y, e: room(n, o.cd.side) } : null; };
  function grow(n, was, depth = 0) {
    build();
    const now = spanOf(n);
    if (!was || !now || depth > 5) return;
    const hits = (a, b) => lapX(a, b, 0) > 0 && lapY(a, b, 0) > 0;
    for (const o of sheet.filter(o => o.kind === 'card' && o.n !== n)) {
      const b = spanOf(o.n);
      if (hits(was, b) || !hits(now, b)) continue;
      o.n.y += lapY(now, b, 6) * (b.y >= now.y ? 1 : -1);
      grow(o.n, b, depth + 1);
    }
  }

  // Weiche Verbindung zwischen zwei Kreisen, wie ineinanderlaufende Tropfen
  function neck(ax, ay, ar, bx, by, br, half = Math.min(ar, br) * .2) {
    const d = Math.hypot(bx - ax, by - ay), gap = d - ar - br;
    if (gap < 1) return '';
    const ux = (bx - ax) / d, uy = (by - ay) / d, F = v => v.toFixed(2), P = (l, q) => F(ax + ux * l - uy * q) + ' ' + F(ay + uy * l + ux * q), W = .82;
    const end = (r, g) => { const h = (r * Math.sin(W) - half) / Math.cos(W) * .72; return { l: r * Math.cos(W), q: r * Math.sin(W), cl: r * Math.cos(W) + h * Math.sin(W), cq: r * Math.sin(W) - h * Math.cos(W), m: r + g }; };
    const a = end(ar, Math.min(ar * .85, gap * .5)), b = end(br, Math.min(br * .85, gap * .5)), side = (s, back) => {
      const p = [[a.l, a.q], [a.cl, a.cq], [a.m - (a.m - a.l) * .45, half], [a.m, half], [d - b.m, half], [d - b.m + (b.m - b.l) * .45, half], [d - b.cl, b.cq], [d - b.l, b.q]].map(([l, q]) => P(l, q * s));
      if (back) p.reverse();
      return `${back ? 'L' : 'M'}${p[0]}C${p[1]} ${p[2]} ${p[3]}L${p[4]}C${p[5]} ${p[6]} ${p[7]}`;
    };
    return side(1) + side(-1, true) + 'Z';
  }

  /* ---- Zeichnen ---- */
  const mixed = new Map();
  const mix = (a, b, p) => { const k = a + b + p; if (!mixed.has(k)) { const v = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = v(a), y = v(b); mixed.set(k, '#' + x.map((q, i) => Math.round(q * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join('')); } return mixed.get(k); };
  const seen = f => clamp((f * cam.k - 5) / 3, 0, 1); // wie gut diese Schrift gerade lesbar ist
  const round = (l, t, w, h, r) => { g.beginPath(); g.roundRect(l, t, w, h, r); };
  const words = (ls, x, y, f, c, align, b = 600, lh = 1.2) => { g.fillStyle = c; g.font = `${b} ${f}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; ls.forEach((s, i) => g.fillText(s, x, y + i * f * lh)); };
  function trace(s) { const p = s.p; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2); g.lineTo(p.at(-2) + .001, p.at(-1)); g.strokeStyle = INK[s.c] || '#f6f3f9'; g.lineWidth = s.w; if (s.m) g.globalAlpha = .38; g.stroke(); g.globalAlpha = 1; }
  function hook(x, y, f) { g.strokeStyle = '#7ed492'; g.lineWidth = f * .17; g.beginPath(); g.moveTo(x - f * .38, y); g.lineTo(x - f * .08, y + f * .3); g.lineTo(x + f * .5, y - f * .38); g.stroke(); }

  /* ---- Leuchtende Blasen: heller Rand, dunkler Kern, dazwischen körnige Farbwolken ---- */
  const DEEP = '#0c090e', viv = o => VIV[o.c] || o.c;
  const shade = (v, t) => { // t: 0 Rand bis 1 Mitte
    const st = [[0, mix(v, '#fff3e6', .45)], [.05, mix(v, '#ffffff', .84)], [.2, mix(v, DEEP, .8)], [.42, mix(v, DEEP, .36)], [.7, mix(v, DEEP, .12)], [1, DEEP]];
    for (let i = 1; i < st.length; i++) if (t <= st[i][0]) return mix(st[i][1], st[i - 1][1], +((t - st[i - 1][0]) / (st[i][0] - st[i - 1][0])).toFixed(2));
    return DEEP;
  };
  const sheetOf = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let sand = null;
  function grain() {
    if (sand) return sand;
    sand = sheetOf(256, 256); const x = sand.getContext('2d'), d = x.createImageData(256, 256);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random(); d.data[i] = d.data[i + 1] = d.data[i + 2] = v > .5 ? 255 : 0; d.data[i + 3] = Math.abs(v - .5) * 280; }
    x.putImageData(d, 0, 0);
    return sand;
  }
  // Farbwolken einer Blase: hängen von ihrer Kennung ab, bleiben also immer gleich
  const clouds = new Map();
  function cloud(o) {
    let h = 7; for (const c of o.n.i || o.n.t) h = (h * 31 + c.charCodeAt(0)) % 9973;
    const v = viv(o), key = v + h; let c = clouds.get(key);
    if (c) return c;
    // Flüssige Schlieren: ein verzogenes Wellenfeld, von Schwarz über die Farbe zu einer hellen Kante und einem warmen Kern
    const S = 96, M = S / 2, x = (c = sheetOf(S, S)).getContext('2d'), d = x.createImageData(S, S), w = h % 628 / 100, cw = Math.cos(w), sw = Math.sin(w);
    const rgb = q => [1, 3, 5].map(i => parseInt(q.slice(i, i + 2), 16)), warm = /^#(ff5426|f0389c|d0803c|f7b21a)$/.test(v) ? '#2f5fc0' : '#e0405a';
    const st = [[0, '#07060b'], [.36, mix(v, '#07060b', .3)], [.58, v], [.72, mix(v, '#9fd8dc', .55)], [.84, mix(v, warm, .3)], [1, warm]].map(([t, q]) => [t, rgb(q)]);
    for (let py = 0, o4 = 0; py < S; py++) for (let px = 0; px < S; px++, o4 += 4) {
      const X = (px - M) / M, Y = (py - M) / M, u = X * cw - Y * sw, z = X * sw + Y * cw;
      const a = u + .42 * Math.sin(2.1 * z + w * 3) + .16 * Math.sin(4.3 * u + w), b = z + .38 * Math.sin(1.9 * u + w * 2);
      // In der Mitte dunkler, dort steht der Name
      const t = clamp((.5 + .5 * Math.sin(2.5 * a + 1.1 * Math.sin(2.2 * b + w))) * (.34 + .72 * Math.min(1, (Math.hypot(X * .72, Y * 1.5) / .66) ** 1.6)), 0, 1);
      let n = 1; while (t > st[n][0]) n++;
      const f = (t - st[n - 1][0]) / (st[n][0] - st[n - 1][0]);
      for (let e = 0; e < 3; e++) d.data[o4 + e] = st[n - 1][1][e] + (st[n][1][e] - st[n - 1][1][e]) * f;
      d.data[o4 + 3] = 235;
    }
    x.putImageData(d, 0, 0);
    // Zum Rand hin ausblenden, damit das Leuchten ungestört in die Verbindungen läuft
    x.globalAlpha = 1; x.globalCompositeOperation = 'destination-in'; const m = x.createRadialGradient(M, M, 0, M, M, M); m.addColorStop(0, '#000'); m.addColorStop(.62, '#000'); m.addColorStop(.93, '#0000'); x.fillStyle = m; x.fillRect(0, 0, S, S);
    if (clouds.size > 400) clouds.clear();
    clouds.set(key, c);
    return c;
  }
  function glow(x, view, steps) {
    const all_ = sheet.map(o => [o, circ(o), viv(o)]), at = new Map(all_.map(e => [e[0].n, e])), off = (a, b) => Math.max(a.x + a.R, b.x + b.R) < view.l || Math.min(a.x - a.R, b.x - b.R) > view.r || Math.max(a.y + a.R, b.y + b.R) < view.t || Math.min(a.y - a.R, b.y - b.R) > view.b;
    const discs = all_.filter(e => !off(e[1], e[1])), links = all_.filter(([o]) => o.kind === 'area' || o.kind === 'card').map(e => [at.get(e[0].kind === 'area' ? root : e[0].up), e]).filter(([a, b]) => !off(a[1], b[1]));
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) ** 1.25 * .8;
      for (const [[, a, va], [, b, vb]] of links) {
        const m = Math.min(a.R, b.R), w = m * (.2 - t * .55), d = w > 0 && neck(a.x, a.y, a.R * (1 - t * .8), b.x, b.y, b.R * (1 - t * .8), w);
        if (!d) continue;
        const n = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / n, uy = (b.y - a.y) / n, l = x.createLinearGradient(a.x + ux * a.R * .8, a.y + uy * a.R * .8, b.x - ux * b.R * .8, b.y - uy * b.R * .8);
        l.addColorStop(0, shade(va, t)); l.addColorStop(1, shade(vb, t)); x.fillStyle = l; x.fill(new Path2D(d));
      }
      for (const [, c, v] of discs) { x.fillStyle = shade(v, t); x.beginPath(); x.arc(c.x, c.y, c.R * (1 - t), 0, 7); x.fill(); }
    }
    for (const [o, c] of discs) x.drawImage(cloud(o), c.x - c.R, c.y - c.R, 2 * c.R, 2 * c.R);
  }
  // Das Leuchten ist teuer. Wie bei Landkarten: scharf gemalt wird der Ausschnitt mit Rand, wenn das Blatt ruht. Unterwegs
  // liegt eine einmal gemalte grobe Gesamtansicht darunter. Geräte, die schnell genug sind, malen auch unterwegs scharf.
  let pre = null, far = null, rest = 0, halt = false, cost = 0, tick = 0, pace = 16; // pace: Abstand der Bilder, auf langsamen Geräten gilt das Blatt erst später als ruhig
  function dots(x, ox, oy, w, h, k) {
    let s = 24 * k; while (s < 18) s *= 4; while (s > 72) s /= 4;
    x.fillStyle = '#ffffff17'; x.beginPath();
    for (let a = ((ox % s) + s) % s; a < w; a += s) for (let b = ((oy % s) + s) % s; b < h; b += s) x.rect(a - .8, b - .8, 1.6, 1.6);
    x.fill();
  }
  function whole() {
    if (far?.sheet === sheet) return far;
    const v = { l: Infinity, t: Infinity, r: -Infinity, b: -Infinity };
    for (const o of sheet) { const c = circ(o); v.l = Math.min(v.l, c.x - c.R - 2); v.t = Math.min(v.t, c.y - c.R - 2); v.r = Math.max(v.r, c.x + c.R + 2); v.b = Math.max(v.b, c.y + c.R + 2); }
    const z = Math.min(2, 1000 / Math.max(v.r - v.l, v.b - v.t)), c = sheetOf(Math.ceil((v.r - v.l) * z), Math.ceil((v.b - v.t) * z)), x = c.getContext('2d');
    x.setTransform(z, 0, 0, z, -v.l * z, -v.t * z); glow(x, v, 10);
    return far = { c, sheet, ...v };
  }
  function sharpen(q, bg) {
    const a = performance.now(), lo = !!drag, k = cam.k, mx = lo ? 0 : Math.min(160, W * .25), my = lo ? 0 : Math.min(160, H * .25), z = lo && cost > 9 ? 1 : Math.min(q, 2), cw = Math.round((W + 2 * mx) * z), ch = Math.round((H + 2 * my) * z), c = pre?.c || sheetOf(cw, ch), x = c.getContext('2d');
    if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
    pre = { c, lo, sheet, w: W, h: H, k, l: (-cam.x - mx) / k, t: (-cam.y - my) / k, r: (W - cam.x + mx) / k, b: (H - cam.y + my) / k };
    const ox = cam.x + mx, oy = cam.y + my;
    x.setTransform(z, 0, 0, z, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.fillStyle = bg; x.fillRect(0, 0, cw, ch);
    dots(x, ox, oy, W + 2 * mx, H + 2 * my, k);
    x.setTransform(z * k, 0, 0, z * k, z * ox, z * oy);
    glow(x, pre, lo ? 9 : 18);
    const f = x.createPattern(grain(), 'repeat'); f.setTransform?.(new DOMMatrix().translate(z * ox, z * oy)); x.setTransform(1, 0, 0, 1, 0, 0); x.globalCompositeOperation = 'overlay'; x.globalAlpha = .55; x.fillStyle = f; x.fillRect(0, 0, cw, ch);
    return a;
  }
  function backdrop(q, bg) {
    const k = cam.k, now = pre && pre.sheet === sheet && pre.lo === !!drag && pre.w === W && pre.h === H, fits = now && pre.k === k && -cam.x / k >= pre.l - .5 && -cam.y / k >= pre.t - .5 && (W - cam.x) / k <= pre.r + .5 && (H - cam.y) / k <= pre.b + .5, big = sheet.length > 60;
    const t = performance.now(); if (!halt && t - tick < 900) pace = pace * .6 + (t - tick) * .4; tick = t;
    clearTimeout(rest); let ok = fits;
    if (!now || (halt && !fits) || (!fits && pre.k === k && cost < 5 && lag < 20)) { const a = sharpen(q, bg); g.drawImage(pre.c, pre.l, pre.t, pre.r - pre.l, pre.b - pre.t); cost = performance.now() - a; ok = true; }
    else if (fits) g.drawImage(pre.c, pre.l, pre.t, pre.r - pre.l, pre.b - pre.t);
    else {
      // Beim Zoomen ändern die Blasen ihre Größe, deshalb direkt malen. Nur riesige Blätter nehmen die Gesamtansicht
      g.save(); g.setTransform(q, 0, 0, q, 0, 0); g.fillStyle = bg; g.fillRect(0, 0, W, H); dots(g, cam.x, cam.y, W, H, k); g.restore();
      if (big) { const f = whole(); g.drawImage(f.c, f.l, f.t, f.r - f.l, f.b - f.t); }
      else {
        glow(g, { l: -cam.x / k, t: -cam.y / k, r: (W - cam.x) / k, b: (H - cam.y) / k }, 9);
        if (lag < 30) { const f = g.createPattern(grain(), 'repeat'); f.setTransform?.(new DOMMatrix().translate(q * cam.x, q * cam.y)); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'overlay'; g.globalAlpha = .55; g.fillStyle = f; g.fillRect(0, 0, W * q, H * q); g.restore(); }
      }
    }
    halt = false;
    if (!ok) rest = setTimeout(() => { halt = true; redraw(); }, clamp(pace * 4, 120, 900));
    else if (big && far?.sheet !== sheet && !drag) rest = setTimeout(whole, 250); // in Ruhe vorbereiten
  }

  // Kommt das Gerät beim Bewegen nicht nach, wird kurz gröber gezeichnet und im Stillstand wieder scharf
  let was = 0, lag = 16, sharp = 0;
  function paint(now) {
    pend = 0;
    if (all.hidden || !root) return;
    if (now - was < 200) lag = lag * .85 + (now - was) * .15;
    was = now || was;
    const rough = lag > 24 && now;
    clearTimeout(sharp);
    if (rough) sharp = setTimeout(() => { was = 0; paint(0); }, 160); else if (!now) lag = 23;
    const q = Math.min(devicePixelRatio || 1, rough ? 1.5 : 3), ink = '#f6f3f9', mute = '#b9b2c2', bg = '#0e0c11', k = cam.k;
    if (cv.width !== Math.round(W * q) || cv.height !== Math.round(H * q)) { cv.width = Math.round(W * q); cv.height = Math.round(H * q); }
    g.setTransform(q, 0, 0, q, 0, 0); g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round';
    g.translate(cam.x, cam.y); g.scale(k, k);
    backdrop(q, bg);
    const X0 = -cam.x / k, Y0 = -cam.y / k, X1 = X0 + W / k, Y1 = Y0 + H / k;
    const out = (l, t, r, b) => l > X1 || r < X0 || t > Y1 || b < Y0, dot = (x, y, r, c) => { g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = c; g.fill(); };
    const view = { l: X0, t: Y0, r: X1, b: Y1 };
    brett.male('unten', view);
    // Punkte: feine Linien, kleine Kugeln, daneben der Text. Sie erscheinen erst beim Hineinzoomen
    for (const o of sheet) if (o.cd?.rows.length) {
      const cd = o.cd, near = clamp((k * cd.s - .58) / .28, 0, 1), b = box(o), c = mix(viv(o), '#ffffff', .86);
      if (!near || out(b.l, b.t, b.l + b.w, b.t + b.h)) continue;
      g.globalAlpha = near * .6; g.strokeStyle = c; g.lineWidth = .55 * cd.s; g.beginPath();
      for (const r of cd.rows) { const p = r.from, m = cd.R / Math.hypot(r.x, r.my); g.moveTo(o.x + (p ? p.x : r.x * m), o.y + (p ? p.my : r.my * m)); g.lineTo(o.x + r.x, o.y + r.my); }
      g.stroke();
      g.globalAlpha = near; g.fillStyle = c; g.beginPath();
      for (const r of cd.rows) if (!r.n.d) { const q = r.f * (r.d ? .26 : .34); g.moveTo(o.x + r.x + q, o.y + r.my); g.arc(o.x + r.x, o.y + r.my, q, 0, 7); }
      g.fill();
      for (const r of cd.rows) {
        const x = o.x + r.x, y = o.y + r.my, a = clamp((seen(r.f) - .2) / .8, 0, 1);
        if (o.y + r.y > Y1) break; if (o.y + r.y + r.h < Y0) continue;
        if (r.n.d && !a) { g.globalAlpha = near; dot(x, y, r.f * .3, mute); }
        if (!a) continue;
        g.globalAlpha = a;
        if (r.n.d) { dot(x, y, r.f * .5, bg); hook(x, y, r.f * .8); }
        words(r.ls, x + r.f * .8 * cd.side, y, r.f, r.n.d ? mute : ink, cd.side > 0 ? 'left' : 'right', r.d ? 500 : 600);
      }
      g.globalAlpha = 1;
    }
    for (const o of sheet) {
      const c = circ(o);
      if (out(c.x - c.R, c.y - c.R, c.x + c.R, c.y + c.R)) continue;
      const a = clamp((c.f * k - 3) / 2.5, 0, 1);
      if (a) { g.globalAlpha = a; words(c.ls, c.x, c.y - (c.ls.length - 1) * c.f * .56, c.f, '#fff', 'center', 600, 1.12); g.globalAlpha = 1; }
      if (o.n.d) { dot(c.x + c.R * .7, c.y - c.R * .7, c.R * .24, bg); hook(c.x + c.R * .7, c.y - c.R * .7, c.R * .3); }
    }
    brett.male('oben', view);
    for (const o of sheet) if (o.n.s) { if (o.kind !== 'mid') g.translate(o.x, o.y); o.n.s.forEach(trace); if (o.kind !== 'mid') g.translate(-o.x, -o.y); }
    if (line) trace(line);
    if (still) return;
    brett.marken();
    const ring = (o, c) => { const m = 3.5 / k; if (o.kind !== 'row') { const q = circ(o); g.beginPath(); g.arc(q.x, q.y, q.R + m, 0, 7); g.strokeStyle = c; g.lineWidth = 2.5 / k; return g.stroke(); } const b = box(o); round(b.l - m, b.t - m, b.w + 2 * m, b.h + 2 * m, Math.min(b.h / 2 + m, 12 / k)); g.strokeStyle = c; g.lineWidth = 2.5 / k; g.stroke(); };
    const so = sel && where.get(sel);
    if (so) ring(so, ink);
    if (edit?.at) { const f = edit.at.f; g.beginPath(); g.arc(edit.at.x, edit.at.y, f * RT / TF, 0, 7); g.setLineDash([f * .4, f * .4]); g.strokeStyle = mute; g.lineWidth = f * .1; g.stroke(); g.setLineDash([]); }
    if (drag?.to && !drag.to.same) {
      const { o, y } = drag.to;
      ring(o, '#ff6a2b');
      if (y != null) { const b = box(o), m = o.cd.R * .7; g.strokeStyle = '#ff6a2b'; g.beginPath(); g.moveTo(o.cd.side > 0 ? o.x + m : b.l, y); g.lineTo(o.cd.side > 0 ? b.l + b.w : o.x - m, y); g.lineWidth = 3 / k; g.stroke(); }
    }
    if (drag?.row) { const f = 14 / k, dn = bare(drag.n.t), t = [dn.length > 26 ? dn.slice(0, 25) + '…' : dn], w = tw(t[0]) * f + f * 1.6, y = drag.y - 46 / k; round(drag.x - w / 2, y - f, w, f * 2, f); g.fillStyle = '#f6f3f9'; g.fill(); words(t, drag.x, y, f, '#17131c', 'center'); }
  }
  const redraw = () => { if (!pend) pend = requestAnimationFrame(paint); };
  document.fonts?.addEventListener?.('loadingdone', () => { wide = new Map(); cards = new WeakMap(); if (!all.hidden) { build(); redraw(); } });

  /* ---- Blick bewegen ---- */
  function fly(to, ms = 380) {
    cancelAnimationFrame(run);
    if (calm.matches) ms = 0;
    const c = { ...cam }, t0 = performance.now(), mid = v => [(W / 2 - v.x) / v.k, (H / 2 - v.y) / v.k], a = mid(c), b = mid(to);
    const step = now => {
      const t = ms ? clamp((now - t0) / ms, 0, 1) : 1, e = 1 - (1 - t) ** 3, k = c.k * (to.k / c.k) ** e, p = Math.abs(to.k / c.k - 1) < .001 ? e : (1 / c.k - 1 / k) / (1 / c.k - 1 / to.k);
      cam = t === 1 ? { ...to } : { k, x: W / 2 - (a[0] + (b[0] - a[0]) * p) * k, y: H / 2 - (a[1] + (b[1] - a[1]) * p) * k };
      redraw();
      if (t < 1) run = requestAnimationFrame(step);
    };
    step(t0);
  }
  const span = (l, f = box) => { const b = l.map(f); return { l: Math.min(...b.map(x => x.l)), t: Math.min(...b.map(x => x.t)), r: Math.max(...b.map(x => x.l + x.w)), b: Math.max(...b.map(x => x.t + x.h)) }; };
  function frame(l, max, f) {
    let c = cam, k = cam.k;
    for (let i = 0; i < 3; i++) { cam = { ...cam, k }; const s = span(l, f); k = clamp(Math.min((W - 28) / (s.r - s.l), (H - 28) / (s.b - s.t)), KMIN, max); c = { k, x: W / 2 - (s.l + s.r) / 2 * k, y: H / 2 - (s.t + s.b) / 2 * k }; }
    return c;
  }
  const keep = f => { const c = cam, r = f(); cam = c; return r; }; // rechnen, ohne den Blick zu verändern
  const rim = o => o.a ? brett.box(o) : round_(o), ganz = () => [...sheet, ...brett.list()];
  const fit = () => keep(() => frame(ganz(), 1.8, rim));
  const high = () => edit && visualViewport ? clamp(visualViewport.height - area.getBoundingClientRect().top + visualViewport.offsetTop, 120, H) : H;
  // Hinein: Bereich mit allen Themen, Thema in voller Breite, Punkt gut lesbar
  function into(n) {
    const o = where.get(n);
    if (!o || o.kind === 'mid') return fit();
    if (o.kind === 'area') return keep(() => frame([o, ...sheet.filter(x => x.up === n)], 2.6));
    if (o.kind === 'row') return aim(n, true);
    return keep(() => { const b = box(o), k = clamp((W - 32) / b.w, KMIN, 34 / o.cd.f); return { k, x: W / 2 - (b.l + b.w / 2) * k, y: b.h * k > H - 28 ? 14 - b.t * k : H / 2 - (b.t + b.h / 2) * k }; });
  }
  // Ein Thema lesbar ins Bild holen, sonst nichts bewegen
  function aim(n, close) {
    const o = where.get(n);
    if (!o) return cam;
    return keep(() => {
      const f = fontOf(o), k = clamp(cam.k, (close ? 16 : 12) / f, Math.max(12, 34) / f), V = high();
      const b = (cam = { ...cam, k }, box(o)), wideB = o.kind === 'row' && box(o.card).w * k <= W - 16 ? box(o.card) : b, x = (b.l + b.w / 2) * k, y = (b.t + b.h / 2) * k;
      return { k, x: wideB.w * k <= W - 16 ? W / 2 - (wideB.l + wideB.w / 2) * k : 14 - wideB.l * k, y: V * .45 - y };
    });
  }
  const inside = n => { const o = where.get(n); if (!o) return true; const b = o.kind === 'row' ? box(o) : round_(o), f = fontOf(o), l = b.l * cam.k + cam.x, t = b.t * cam.k + cam.y; return f * cam.k > 9 && l > -2 && t > -2 && l + Math.min(b.w, f * 6) * cam.k < W + 2 && t + Math.min(b.h, f * 2) * cam.k < high() + 2; };
  const reveal = n => { if (!inside(n)) fly(aim(n), 300); };
  const hold = () => { const s = span(ganz(), o => o.a ? brett.box(o) : box(o)), x = cam.x, y = cam.y; cam.x = clamp(x, 70 - s.r * cam.k, W - 70 - s.l * cam.k); cam.y = clamp(y, 70 - s.b * cam.k, H - 70 - s.t * cam.k); };
  const zoom = (k, x, y) => { k = clamp(k, KMIN, KMAX); cam.x = x - (x - cam.x) * k / cam.k; cam.y = y - (y - cam.y) * k / cam.k; cam.k = k; };

  /* ---- Leisten ---- */
  function bars() {
    zv.children[0].disabled = !past.length; zv.children[1].disabled = !vor.length; zv.hidden = !!edit || !(past.length || vor.length);
    bar.hidden = !!edit; form.hidden = !edit;
    const o = sel && where.get(sel), leaf = o && !sel.c.length, b = (a, more = '') => `<button data-a="${a}"${more}>${I(ACT[a][1])}${ACT[a][0]}</button>`;
    const eigen = !pen && brett.leiste();
    tools.classList.toggle('stift', pen || pal);
    tools.classList.toggle('gitter', !!eigen && brett.offen());
    if (eigen) { tools.innerHTML = eigen; return; }
    if (pal && o) { tools.innerHTML = COLORS.map((c, i) => `<button class="tup" data-pal="${i}" style="--c:${VIV[c]}" aria-label="Farbe ${i + 1}" aria-pressed="${o.c === c}"></button>`).join('') + `<button data-a="palzu">${I(ACT.tick[1])}Fertig</button>`; return; }
    tools.innerHTML = pen ? INK.map((c, i) => `<button class="tup" data-ink="${i}" style="--c:${c || 'var(--ink)'}" aria-label="Stift ${INAME[i]}" aria-pressed="${!rub && i === pc}"></button>`).join('') + `<button data-a="dick" aria-label="Stift: ${['fein', 'dick', 'Marker'][dick]}">${I(['<path d="M4 17c4-8 8 4 16-8"/>', '<path stroke-width="4" d="M4 17c4-8 8 4 16-8"/>', '<path stroke-width="8" stroke-opacity=".45" d="M5 16c4-7 8 3 14-7"/>'][dick])}${['Fein', 'Dick', 'Marker'][dick]}</button><button data-a="rub" aria-pressed="${rub}">${I('<path d="m4 15 9-10 7 6-8 9H8zM9 10l7 6M8 20h12"/>')}Radierer</button><button data-a="pen" aria-pressed="true">${I(ACT.tick[1])}Fertig</button>`
      : !o ? b('neu') + b('ding') + b('pen') + b('wahl') + b('tidy')
        : ['kid', ...(leaf && o.kind !== 'mid' ? ['tick'] : []), 'ren', ...(o.kind === 'row' || o.kind === 'mid' ? [] : ['col']), ...(o.kind === 'row' ? [] : ['pfeil']), ...(leaf && o.kind !== 'mid' ? ['todo'] : [])].map(a => a === 'todo' && window.karte?.eintrag(sel) ? b(a).replace('>Heute<', '>Im Planer<') : b(a, a === 'tick' ? ` aria-pressed="${!!sel.d}"` : '')).join('') + (o.kind === 'mid' ? '' : b('del'));
  }
  const pickOut = n => { sel = n; pal = false; brett.leer(); bars(); redraw(); };

  const parentOf = n => { let r = null; (function f(p) { for (const c of [...p.c, ...(p.z || [])]) { if (c === n) r = p; else if (!r) f(c); } })(root); return r; };
  const listOf = n => { const p = parentOf(n); return p.c.includes(n) ? p.c : p.z; };
  const has = (n, x) => n === x || n.c.some(c => has(c, x));
  let era = 0; // zählt hoch, wenn etwas vom anderen Gerät kam: ältere Schritte würden das sonst mit zurücknehmen
  const note = g => { const mine = era, f = () => { if (mine === era) g(); }; past.push(f); vor = []; if (past.length > 60) past.shift(); return () => { const i = past.lastIndexOf(f); if (i >= 0) { past.splice(i, 1); vor = []; f(); } }; };
  // Einen Schritt zurück oder wieder vor: Der jetzige Stand kommt auf den anderen Stapel
  function schritt(her, hin) { const f = her.pop(); if (!f) return; const mine = era, s = snap(); hin.push(() => { if (mine === era) s(); }); f(); bars(); }
  // Zustand merken, damit jede Änderung zurückgenommen werden kann
  function snap() {
    const l = [], r = root, keepSel = sel, dinge = root.b && structuredClone(root.b);
    (function f(n) { l.push([n, { ...n, c: [...n.c], ...(n.z ? { z: [...n.z] } : {}) }]); n.c.forEach(f); n.z?.forEach(f); })(root);
    return () => { root = r; for (const [n, o] of l) { for (const k in n) delete n[k]; Object.assign(n, o); } if (dinge) root.b = structuredClone(dinge); sel = keepSel; edit = null; done(); };
  }
  let later = 0;
  const soon = () => { clearTimeout(later); later = setTimeout(() => { later = 0; save(); }, 400); };
  const flush = () => { if (later) { clearTimeout(later); later = 0; save(); } };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  const done = () => { brett.putzen(); cards = new WeakMap(); if (!all.hidden) { place(); bars(); redraw(); } save(); draw(); };

  let back = null;
  function enter(n) {
    back = document.activeElement;
    sel = n && n !== root ? n : null; edit = null; pen = rub = pal = false; brett.ende(); past = []; vor = []; seek.value = ''; found.hidden = true;
    all.hidden = false;
    // Das iPhone meldet als Web-App eine zu kleine Höhe, die Leiste unten sitzt richtig
    const tabs = document.getElementById('tabs').getBoundingClientRect(), low = parseFloat(getComputedStyle(document.getElementById('tabs')).bottom);
    all.style.height = innerWidth < 900 && tabs.height ? Math.max(innerHeight, Math.round(tabs.bottom + low)) + 'px' : '';
    document.documentElement.classList.add('voll');
    for (const x of document.body.children) if (x !== all && !x.classList.contains('toast') && x.tagName !== 'SCRIPT') x.inert = true;
    // Der Stand vor dem ersten Schmierblatt bleibt als Sicherung liegen
    if (!(root.v >= 3)) { const q = KEY + (root.v ? '-alt2' : '-alt'); try { const old = localStorage.getItem(KEY); if (old && !localStorage.getItem(q)) localStorage.setItem(q, old); } catch { /* egal */ } }
    place(); bars();
    W = area.clientWidth; H = area.clientHeight;
    cam = fit();
    if (sel) cam = into(sel);
    save(); redraw();
    if (indexedDB && brett.list().length) setTimeout(brett.aufraeumen, 3000);
  }
  function leave() {
    if (edit?.kind === 'brett') quit();
    brett.ende(); flush(); cancelAnimationFrame(run); cancelAnimationFrame(slide);
    all.hidden = true; sel = edit = drag = line = null; fingers.clear();
    document.documentElement.classList.remove('voll');
    for (const x of document.body.children) x.inert = false;
    draw();
    back?.isConnected && back.focus({ preventScroll: true });
  }
  function write(kind, n, at) {
    edit = { kind, n, at };
    block.hidden = true; field.hidden = false; form.querySelector('[data-a=ende]').hidden = false;
    bars();
    field.value = kind === 'ren' ? n.t : '';
    field.placeholder = kind === 'ren' ? 'Name' : kind === 'frei' ? 'Neue Blase' : `Neu bei „${split(n.t)[1]}“`;
    field.setAttribute('aria-label', field.placeholder);
    field.focus({ preventScroll: true });
    if (kind === 'ren') field.select();
    redraw();
  }
  // Aus einem Zettel wird eine Blase: erste Zeile der Name, die übrigen Zeilen Punkte darunter
  function zurBlase(b, t) {
    const [name, ...rest] = t.split('\n').map(l => l.trim()).filter(Boolean);
    if (!name || count(root) + rest.length >= MAX) return null;
    const n = Object.assign(node(name), { c: rest.map(node), x: b.x, y: b.y, f: Math.min(b.w, b.h) / 2 * TF / RT });
    if (b.a === 'z') n.k = [5, 1, 2, 3, 4, 0, 0][b.k] ?? 0; // die ähnlichste Blasenfarbe
    free().push(n);
    return n;
  }
  const quit = () => { const e = edit; edit = null; field.blur(); block.blur(); if (e?.kind === 'brett') { if (e.undo && block.value.trimEnd() !== e.alt) note(e.undo); brett.textEnde(e.id, block.value, e.alt); } bars(); redraw(); };
  // Zettel, Formen und Textfelder: mehrere Zeilen, man sieht den Text beim Tippen schon auf dem Blatt
  function schreib(b, frisch) {
    edit = { kind: 'brett', id: b.i, alt: b.t || '', undo: frisch ? null : snap() };
    block.hidden = false; field.hidden = true;
    bars();
    form.querySelector('[data-a=ende]').hidden = true;
    block.value = b.t || '';
    block.placeholder = b.a === 'z' ? 'Zettel' : 'Text';
    block.focus({ preventScroll: true });
    const r = brett.box(b), V = high(), z = cam.k, oben = r.t * z + cam.y, unten = oben + r.h * z;
    if (oben < 0 || unten > V * .9 || r.l * z + cam.x < 0 || (r.l + r.w) * z + cam.x > W || r.w * z < 70) { const q = clamp(Math.max(z, 130 / r.w), KMIN, Math.min(KMAX, (W - 40) / r.w, V * .8 / r.h)); fly({ k: q, x: W / 2 - (r.l + r.w / 2) * q, y: V * .45 - (r.t + r.h / 2) * q }, 260); }
    redraw();
  }
  block.addEventListener('input', () => { if (edit?.kind === 'brett') brett.vorschau(edit.id, block.value); });
  // Eine freie Blase ist so groß, wie es zur Zoomstufe passt
  const bubble = (x, y) => { sel = null; write('frei', null, { x: (x - cam.x) / cam.k, y: (y - cam.y) / cam.k, f: 15 / cam.k }); };

  // Suche über alle Ebenen, ein Tipp springt an die Stelle
  let hits = [];
  function search() {
    const q = seek.value.trim().toLowerCase();
    found.hidden = !q;
    if (!q) return;
    hits = [];
    const look = (c, way) => { if (c.t.toLowerCase().includes(q)) hits.push([c, way]); c.c.forEach(x => look(x, [...way, c])); };
    root.c.forEach(c => look(c, [])); root.z?.forEach(c => look(c, []));
    for (const b of brett.list()) if (b.t?.toLowerCase().includes(q)) hits.push([b, []]);
    found.innerHTML = hits.length ? hits.slice(0, 30).map(([c, way], i) => { if (c.a) return `<button data-hit="${i}" style="--c:${brett.farbeVon(c)}"><b>${esc(c.t.slice(0, 90))}</b><small>${brett.art(c)}</small></button>`; const a = way[0] || c, j = root.c.indexOf(a); return `<button data-hit="${i}" style="--c:${tint(a, j)}"><b${c.d ? ' class="done"' : ''}>${esc(bare(c.t))}</b><small>${esc(way.map(x => split(x.t)[1]).join(' › ') || (j < 0 ? 'Freie Blase' : 'Bereich'))}</small></button>`; }).join('') : '<p class="mute">Nichts gefunden.</p>';
  }
  seek.addEventListener('input', search);

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (edit?.kind === 'brett') return quit();
    const v = field.value.trim().slice(0, LEN), { kind, n, at } = edit;
    if (!v) return quit();
    if (kind !== 'ren' && count(root) >= MAX) return toast(`Mehr als ${MAX} Einträge gehen nicht`);
    note(snap());
    const o = n && where.get(n), card = o?.kind === 'row' ? o.card.n : n, before = card && spanOf(card);
    let x = n;
    if (kind === 'ren') n.t = v;
    else if (kind === 'frei') free().push(x = { ...node(v), ...at });
    else { n.c.push(x = node(v)); delete n.d; }
    if (kind !== 'neu') { edit = null; field.blur(); }
    field.value = '';
    cards = new WeakMap();
    if (before) grow(card, before);
    sel = x;
    done();
    reveal(x); // „Darunter“ bleibt offen für den nächsten Punkt
  });

  function act(a) {
    const n = sel;
    if (a === 'zu') leave();
    else if (a === 'fit') { pickOut(null); fly(fit()); }
    else if (a === 'ende') { if (edit?.kind !== 'brett' && field.value.trim()) form.requestSubmit(); quit(); }
    else if (a === 'neu') bubble(W / 2, H * .4);
    else if (a === 'ding') brett.zeige('neu');
    else if (a === 'wahl') brett.zeige('lasso');
    else if (a === 'bild') teilen();
    else if (a === 'palzu') { pal = false; bars(); }
    else if (a === 'dick') { dick = (dick + 1) % 3; rub = false; bars(); }
    else if (a === 'pen') { pen = !pen; rub = false; pickOut(null); }
    else if (a === 'rub') { rub = !rub; bars(); }
    else if (a === 'undo') schritt(past, vor);
    else if (a === 'redo') schritt(vor, past);
    else if (a === 'tidy') { const undo = note(snap()); place(true); done(); fly(fit()); toast('Neu geordnet', undo); }
    else if (!n) return;
    else if (a === 'kid') { write('neu', n); reveal(n); }
    else if (a === 'ren') { write('ren', n); reveal(n); }
    else if (a === 'tick') { note(snap()); if (n.d) delete n.d; else n.d = 1; done(); }
    else if (a === 'col') { pal = true; bars(); }
    else if (a === 'pfeil') brett.pfeil(n === root ? '*' : n.i);
    else if (a === 'del') { const undo = note(snap()), l = listOf(n); l.splice(l.indexOf(n), 1); sel = null; done(); toast('Gelöscht: ' + n.t.slice(0, 40), undo); }
    else if (a === 'todo' && window.karte?.eintrag(n)) { const i = window.karte.eintrag(n); leave(); window.eintrag.oeffne(i.id); }
    else if (a === 'todo') {
      const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: n.t, date: null, time: '', done: false, created: Date.now() };
      S.items.push(it);
      saveItem(it);
      render();
      toast('Steht auf „Heute“ in deiner Liste', () => { S.items = S.items.filter(x => x !== it); del(it); render(); });
    }
  }
  all.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.hit != null) { const [n] = hits[+b.dataset.hit]; seek.value = ''; seek.blur(); found.hidden = true; if (n.a) { brett.waehle([n.i]); return fly(keep(() => frame([n], 3, brett.box))); } pickOut(n); return fly(into(n)); }
    if (b.dataset.ink != null) { pc = +b.dataset.ink; rub = false; return bars(); }
    if (b.dataset.pal != null) { note(snap()); sel.k = +b.dataset.pal; return done(); }
    if (b.dataset.ton != null) return brett.ton(+b.dataset.ton);
    if (b.dataset.b) return brett.tun(b.dataset.b);
    act(b.dataset.a);
  });
  document.addEventListener('keydown', e => {
    if (all.hidden) return;
    if (!edit && brett.taste(e)) return e.preventDefault();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !edit && e.target !== seek) { e.preventDefault(); return act(e.shiftKey ? 'redo' : 'undo'); }
    if (e.key !== 'Escape') return;
    if (edit) quit(); else if (!found.hidden) { seek.value = ''; search(); } else if (pen) act('pen'); else leave();
  });

  /* ---- Finger, Stift und Maus ---- */
  const fingers = new Map();
  let moved = false, press = 0, slide = 0, last = [], two = null, mode = '', start = null, tap = { t: -1e9 }, penAt = -1e9;
  const local = e => { const r = area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const world = ([x, y]) => [(x - cam.x) / cam.k, (y - cam.y) / cam.k];
  const spread = () => { const [a, b] = [...fingers.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const within = (b, x, y, m = 0) => x >= b.l - m && x <= b.l + b.w + m && y >= b.t - m && y <= b.t + b.h + m;
  function hit(p, skip) {
    const [x, y] = world(p), m = 5 / cam.k;
    for (let i = sheet.length - 1; i >= 0; i--) { const o = sheet[i], c = circ(o); if (o.n !== skip && Math.hypot(x - c.x, y - c.y) < c.R + m) return o; }
    for (let i = sheet.length - 1; i >= 0; i--) {
      const o = sheet[i];
      if (!o.cd?.rows.length || o.n === skip || o.cd.s * cam.k < .75 || !within(box(o), x, y, m)) continue;
      const r = o.cd.rows.find(r => within(box({ kind: 'row', r, card: o }), x, y, r.f * .4));
      if (r) return r.f * cam.k > 7.5 ? where.get(r.n) : o;
    }
    return null;
  }

  /* Ziehen: Blasen wandern frei, Punkte lassen sich in andere Themen legen oder herausnehmen */
  function lift(o, p) {
    const [x, y] = world(p);
    drag = { n: o.n, kind: o.kind, row: o.kind === 'row', x, y, p, p0: p, undo: snap(), to: null };
    mode = 'drag'; moved = true; sel = o.n; bars();
    navigator.vibrate?.(8);
    drag.to = goal(); redraw(); roll();
  }
  function goal() {
    const { n, kind, x, y } = drag;
    if (kind === 'area') return null;
    for (const o of sheet) {
      if (o.n === n || has(n, o.n) || o.cd) continue;
      if (Math.hypot(x - o.x, y - o.y) < circ(o).R && !(kind === 'card' && o.n.c.includes(n))) return { o };
    }
    if (kind === 'card') return null;
    for (let i = sheet.length - 1; i >= 0; i--) {
      const o = sheet[i], b = o.cd && box(o);
      if (!b || o.n === n || !within(b, x, y)) continue;
      // Rand eines Punkts sortiert daneben ein, die Mitte hängt darunter
      const r = Math.hypot(x - o.x, y - o.y) > o.cd.R && o.cd.rows.find(r => y >= o.y + r.y && y < o.y + r.y + r.h);
      if (!r) return { o, into: o.n, at: o.n.c.length };
      if (has(n, r.n)) return { o, same: true };
      const part = (y - o.y - r.y) / r.h, up = parentOf(r.n);
      return part > .28 && part < .72 ? { o: where.get(r.n), into: r.n, at: r.n.c.length } : { o, into: up, at: up.c.indexOf(r.n) + (part > .5), y: o.y + (part > .5 ? r.end : r.y) };
    }
    return null;
  }
  function carry(p) {
    const [x, y] = world(p);
    if (!drag.row) { drag.n.x += x - drag.x; drag.n.y += y - drag.y; build(); }
    Object.assign(drag, { x, y, p }); drag.to = goal(); redraw();
  }
  // Am Rand wandert die Fläche mit
  function roll() {
    if (!drag) return;
    const [x, y] = drag.p, go = (v, V) => v < 36 ? 6 : v > V - 36 ? -6 : 0, dx = go(x, W), dy = go(y, H);
    if (dx || dy) { cam.x += dx; cam.y += dy; carry(drag.p); }
    requestAnimationFrame(roll);
  }
  function drop(ok) {
    const { n, to, row, undo, x, y, p, p0 } = drag;
    drag = null; mode = '';
    if (!ok) return undo();
    if (to?.same || Math.hypot(p[0] - p0[0], p[1] - p0[1]) < 8) return undo();
    if (!to && !row) { note(undo); save(); bars(); return redraw(); }
    note(undo);
    const l = listOf(n), old = l.indexOf(n), dest = to?.into || to?.o.n, wasUp = where.get(n), co = to?.into ? to.o.card || to.o : null, h0 = co && spanOf(co.n);
    if (n.s) { free(); root.s = [...(root.s || []), ...n.s.map(s => ({ ...s, p: s.p.map((v, i) => v + (i % 2 ? wasUp.y : wasUp.x)) }))]; }
    for (const k of ['x', 'y', 'f', 's']) delete n[k];
    l.splice(old, 1);
    if (!to) free().push(Object.assign(n, { x, y, f: 14 / cam.k }));
    else if (to.at != null) { const at = to.at - (l === dest.c && old < to.at ? 1 : 0); dest.c.splice(at, 0, n); delete dest.d; }
    else { dest.c.push(n); delete dest.d; }
    cards = new WeakMap();
    if (h0) grow(co.n, h0);
    sel = n;
    done(); reveal(n);
    const undoIt = past.at(-1);
    toast(to ? `Verschoben zu „${split(dest.t)[1].slice(0, 24)}“` : 'Als freie Blase abgelegt', () => { if (past.at(-1) === undoIt) past.pop(); undoIt(); });
  }

  /* Zeichnen: Striche auf einem Thema gehören zu ihm und wandern mit */
  function wipe(p) {
    const [x, y] = world(p), R = 11 / cam.k;
    for (const o of sheet) {
      if (!o.n.s) continue;
      const dx = o.kind === 'mid' ? 0 : o.x, dy = o.kind === 'mid' ? 0 : o.y, s = o.n.s.filter(s => { for (let i = 0; i < s.p.length; i += 2) if (Math.hypot(s.p[i] + dx - x, s.p[i + 1] + dy - y) < R + s.w) return false; return true; });
      if (s.length !== o.n.s.length) { line.gone ||= new Map(); if (!line.gone.has(o.n)) line.gone.set(o.n, o.n.s); if (s.length) o.n.s = s; else delete o.n.s; redraw(); }
    }
  }
  function inkEnd() {
    const s = line; line = null;
    if (s.rub) { if (s.gone) { note(() => { for (const [n, l] of s.gone) n.s = l; save(); redraw(); }); soon(); bars(); } return; }
    const xs = s.p.filter((_, i) => !(i % 2)), ys = s.p.filter((_, i) => i % 2), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const o = [...sheet].reverse().find(o => o.cd && within(box(o), cx, cy)) || sheet[0], own = o.kind !== 'mid', dig = clamp(Math.ceil(Math.log10(cam.k * 10)), 1, 4), n = o.n, prev = n.s;
    n.s = [...(prev || []), { c: s.c, ...(s.m ? { m: 1 } : {}), w: +s.w.toFixed(dig + 1), p: s.p.map((v, i) => +(v - (own ? (i % 2 ? o.y : o.x) : 0)).toFixed(dig)) }];
    note(() => { if (prev) n.s = prev; else delete n.s; save(); redraw(); });
    bars();
    soon(); redraw();
  }
  const inkOn = p => { const [x, y] = world(p); mode = 'ink'; line = rub ? { rub: 1, p: [x, y], c: 0, w: 0 } : { c: pc, w: [3, 7, 20][dick] / cam.k, p: [x, y], ...(dick === 2 ? { m: 1 } : {}) }; if (rub) wipe(p); redraw(); };
  const inkGo = p => { if (line.rub) return wipe(p); const [x, y] = world(p), q = line.p; if (Math.hypot(x - q.at(-2), y - q.at(-1)) * cam.k > 1.2) { q.push(x, y); redraw(); } };

  area.addEventListener('pointerdown', e => {
    if (e.button || e.target.closest('.mz')) return;
    if (e.pointerType === 'touch' && (mode === 'ink' && start?.pen || performance.now() - penAt < 400)) return; // Handballen
    cancelAnimationFrame(slide); cancelAnimationFrame(run); clearTimeout(press);
    if (!fingers.size) { moved = false; mode = ''; }
    const p = local(e);
    fingers.set(e.pointerId, p);
    try { area.setPointerCapture(e.pointerId); } catch { /* egal */ }
    last = [[performance.now(), ...p]];
    if (fingers.size === 2) { if (mode === 'drag') drop(false); if (mode === 'brett') brett.abbruch(); if (mode === 'ink') { if (line?.gone) for (const [n, l] of line.gone) n.s = l; line = null; } mode = 'two'; two = spread(); moved = true; return redraw(); }
    if (fingers.size > 2) return;
    start = { p, pen: e.pointerType === 'pen', o: hit(p), t: performance.now() };
    if (edit) return;
    if (pen || (start.pen && !brett.lasso() && !brett.bindet() && !brett.wahl().length)) return inkOn(p);
    if (brett.runter(p)) { mode = 'brett'; return; }
    if (brett.bindet()) return;
    const b = start.b = brett.greifbar(p) || brett.treffer(p, start.o);
    if (b) { start.o = null; if (!b.l) press = setTimeout(() => { if (!moved && fingers.size === 1) { brett.waehle([b.i]); if (brett.greife(p)) { mode = 'brett'; moved = true; navigator.vibrate?.(8); } } }, 300); return; }
    const { o } = start;
    if (o && o.kind !== 'mid') press = setTimeout(() => { if (!moved && fingers.size === 1) lift(o, p); }, 380);
  });
  area.addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const now = local(e);
    if (mode === 'ink') { const l = e.getCoalescedEvents?.() || []; for (const q of l.length ? l : [e]) inkGo(local(q)); fingers.set(e.pointerId, now); if (Math.hypot(now[0] - start.p[0], now[1] - start.p[1]) > 5) moved = true; return; }
    if (mode === 'drag') { fingers.set(e.pointerId, now); return carry(now); }
    if (mode === 'brett') { fingers.set(e.pointerId, now); if (Math.hypot(now[0] - start.p[0], now[1] - start.p[1]) > 6) moved = true; if (moved) brett.zieh(now); return; }
    if (!moved && Math.hypot(now[0] - old[0], now[1] - old[1]) < 7) return;
    if (!moved) { moved = true; clearTimeout(press); fingers.set(e.pointerId, now); const { o, b } = start; if (b && !edit && brett.hat(b.i) && brett.greife(start.p)) { mode = 'brett'; return brett.zieh(now); } if (o && o.n === sel && o.kind !== 'mid' && !edit) { lift(o, start.p); carry(now); } return; }
    fingers.set(e.pointerId, now);
    if (mode === 'two') { if (fingers.size < 2) return; const s = spread(); cam.x += s[1] - two[1]; cam.y += s[2] - two[2]; zoom(cam.k * s[0] / (two[0] || 1), s[1], s[2]); two = s; }
    else { cam.x += now[0] - old[0]; cam.y += now[1] - old[1]; last.push([performance.now(), ...now]); if (last.length > 5) last.shift(); }
    hold(); redraw();
  });
  const up = e => {
    if (!fingers.delete(e.pointerId)) return;
    clearTimeout(press);
    if (mode === 'drag') return drop(e.type === 'pointerup');
    if (mode === 'brett') { mode = ''; return brett.hoch(e.type === 'pointerup'); }
    if (mode === 'ink') {
      mode = ''; if (start.pen) penAt = performance.now();
      // Kurz mit dem Stift getippt heißt auswählen, nicht zeichnen
      if (!moved && !pen && performance.now() - start.t < 300) { line = null; return redraw(); }
      moved = true; return line && inkEnd();
    }
    if (fingers.size || !moved || mode === 'two' || calm.matches) return;
    const a = last[0], z = last.at(-1), dt = z[0] - a[0];
    if (dt < 8 || performance.now() - z[0] > 60) return;
    let vx = (z[1] - a[1]) / dt, vy = (z[2] - a[2]) / dt, t = performance.now();
    const glide = now => { const d = Math.min(now - t, 32); t = now; cam.x += vx * d; cam.y += vy * d; vx *= .996 ** d; vy *= .996 ** d; hold(); redraw(); if (Math.hypot(vx, vy) > .02) slide = requestAnimationFrame(glide); };
    slide = requestAnimationFrame(glide);
  };
  area.addEventListener('pointerup', up);
  area.addEventListener('pointercancel', up);
  // Tippen: auswählen. Ist etwas noch zu klein zum Lesen, geht es hinein. Doppelt auf freie Fläche: neue Blase
  area.addEventListener('click', e => {
    if (e.target.closest('.mz')) return;
    if (moved) { moved = false; return; }
    if (edit) { if (edit.kind !== 'brett' && field.value.trim()) form.requestSubmit(); return quit(); }
    if (pen) return;
    const p = local(e), now = performance.now(), twice = now - tap.t < 330 && Math.hypot(p[0] - tap.p[0], p[1] - tap.p[1]) < 28, o = twice ? tap.o : hit(p);
    tap = twice ? { t: -1e9 } : { t: now, p, o };
    if (brett.tipp(p, twice, o)) return;
    if (twice) { if (!o) return bubble(...p); pickOut(o.n); return fly(into(o.n)); }
    if (!o) return pickOut(null);
    if (o.kind === 'row' && !o.n.c.length && o.r.f * cam.k > 10 && Math.abs(world(p)[0] - o.card.x - o.r.x) < o.r.f) { note(snap()); if (o.n.d) delete o.n.d; else o.n.d = 1; return done(); }
    const far = o.cd && o.cd.f * cam.k < 7;
    pickOut(far && o.up ? o.up : o.n);
    if (far || (o.kind === 'area' && TF * cam.k < 9)) fly(into(sel)); else if (o.cd?.rows.length && RF[0] * o.cd.s * cam.k < 7) fly(into(sel));
  });
  area.addEventListener('contextmenu', e => e.preventDefault());
  for (const n of ['gesturestart', 'gesturechange']) area.addEventListener(n, e => e.preventDefault());
  area.addEventListener('wheel', e => { e.preventDefault(); cancelAnimationFrame(run); const [x, y] = local(e); if (e.ctrlKey || e.metaKey) zoom(cam.k * Math.exp(-e.deltaY / 200), x, y); else { cam.x -= e.deltaX; cam.y -= e.deltaY; } hold(); redraw(); }, { passive: false });
  new ResizeObserver(() => { const w = area.clientWidth, h = area.clientHeight; if (all.hidden || !w || (w === W && h === H)) return; const turned = Math.abs(w - W) > 40; W = w; H = h; if (turned) cam = sel ? into(sel) : fit(); redraw(); }).observe(area);
  visualViewport?.addEventListener('resize', () => { if (edit?.n && !all.hidden) reveal(sel || edit.n); });
  // Für die Tests: wo liegt ein Thema auf dem Bildschirm
  cv.ort = t => { for (const [n, o] of where) if (n.t.includes(t)) { const b = o.kind === 'row' ? box(o) : round_(o), r = area.getBoundingClientRect(); return { x: r.left + b.l * cam.k + cam.x, y: r.top + b.t * cam.k + cam.y, w: b.w * cam.k, h: b.h * cam.k, kind: o.kind, k: cam.k, an: n === sel, px: fontOf(o) * cam.k }; } return null; };

  // Für die Tests: welche Themen sich überdecken
  cv.lap = () => { const l = sheet.filter(o => o.kind !== 'free').map(o => ({ t: o.n.t, x: o.x, y: o.y, e: o.cd ? { l: o.cd.l, t: o.cd.t, r: o.cd.l + o.cd.w, b: o.cd.t + o.cd.h } : ball(o.d.R) })); return l.flatMap((a, i) => l.slice(i + 1).filter(b => lapX(a, b, -.5) > 0 && lapY(a, b, -.5) > 0).map(b => a.t + ' / ' + b.t)); };

  // Das ganze Blatt als Bild teilen oder sichern
  function teilen() {
    const alt = [cam, W, H], s = (cam = fit(), span(ganz(), rim)), q = Math.min(devicePixelRatio || 1, 3), breit = s.r - s.l + 60, hoch = s.b - s.t + 60, max = 2600 / q;
    const z = Math.min(max / breit, max / hoch, 3), punkte = document.createElement('canvas');
    W = Math.round(breit * z); H = Math.round(hoch * z); cam = { k: z, x: (30 - s.l) * z, y: (30 - s.t) * z };
    still = halt = true; paint(0); still = false;
    punkte.width = cv.width; punkte.height = cv.height; punkte.getContext('2d').drawImage(cv, 0, 0);
    [cam, W, H] = alt; halt = true; paint(0);
    punkte.toBlob(async b => {
      const f = new File([b], 'Schmierblatt.png', { type: 'image/png' });
      if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({ files: [f] })) { try { return await navigator.share({ files: [f] }); } catch (e) { if (e.name === 'AbortError') return; } }
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: f.name }); a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); toast('Als Bild gesichert', null);
    }, 'image/png');
  }

  // Für die Tests: Platz eines Dings vom Brett auf dem Bildschirm
  cv.ding = id => { const b = brett.list().find(b => b.i === id), r = area.getBoundingClientRect(), q = brett.box(b); return { x: r.left + q.l * cam.k + cam.x, y: r.top + q.t * cam.k + cam.y, w: q.w * cam.k, h: q.h * cam.k }; };

  /* ---- Übersicht bedienen ---- */
  el.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.go != null) { const n = root.c[+d.go]; enter(n); }
    else if (d.do === 'open') enter();
    else if (d.do === 'neu') { root = node('Ich'); save(); draw(); enter(); write('neu', root); }
    else if (d.do === 'cancel') { paste = false; draw(); }
    else if (d.do === 'paste') { paste = true; draw(); }
    else if (d.do === 'clip') {
      const say = t => { el.querySelector('#mmHint').textContent = t; };
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { return say('Das hat dein Gerät nicht erlaubt. Füge den Text unten ins Feld ein.'); }
      if (!/\n\s+\S/.test(text)) return say('In der Zwischenablage liegt keine Themenliste. Kopiere den Text und tippe noch einmal.');
      take(parse(text));
    }
    else if (d.do === 'copy') {
      try { await navigator.clipboard.writeText(print(root)); b.textContent = 'Kopiert'; } catch { b.textContent = 'Kopieren nicht möglich'; }
    }
  });
  function take(r) {
    if (!r) return;
    const old = root;
    root = r; paste = false;
    save(); draw();
    toast(old ? 'Karte ersetzt' : `${count(root)} Einträge übernommen`, () => { root = old; if (!all.hidden) leave(); save(); draw(); });
  }
  el.addEventListener('submit', e => { e.preventDefault(); take(parse(e.target.querySelector('textarea').value)); });

  // Zugang für den Abgleich
  window.gedankenraum = {
    lesen: () => { flush(); return root; },
    pruefen: t => valid(t) ? ids(t) : null,
    zahl: () => root ? count(root) : 0,
    offen: () => !all.hidden,
    leiste: () => { if (!all.hidden && !edit) bars(); },
    // Änderungen aus dem Planer: Kennung → { t: neuer Text, d: erledigt, e: zugehöriger Eintrag }
    aendere(w) {
      if (!root) return;
      (function f(n) { for (const x of [...n.c, ...(n.z || [])]) { const a = w.get(x.i); if (a) { if (a.t) x.t = a.t.slice(0, LEN); if (a.e) x.e = a.e; if ('d' in a) { if (a.d) x.d = 1; else delete x.d; } } f(x); } })(root);
      era++; past = []; vor = [];
      done();
    },
    belegt: () => fingers.size > 0 || !!drag || !!line || edit?.kind === 'brett',
    setzen(t) {
      clearTimeout(later); later = 0;
      const byId = id => { let r = null; if (id) (function f(n) { for (const x of [...n.c, ...(n.z || [])]) { if (x.i === id) r = x; if (!r) f(x); } })(t); return r; };
      const top = n => n && (n === root ? t : byId(n.i));
      const s = top(sel), en = top(edit?.n);
      era++; past = []; vor = []; tap = { t: -1e9 }; root = t; sel = s; cards = new WeakMap();
      if (edit?.n) { if (en) edit.n = en; else { edit = null; field.blur(); toast('Der Eintrag wurde auf dem anderen Gerät gelöscht'); } }
      if (!all.hidden) { place(); bars(); redraw(); if (!found.hidden) search(); }
      save(); if (!paste) draw();
    },
  };

  draw();
  window.app.show(window.app.tab(), true);
})();
