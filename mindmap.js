// Gedankenraum: Übersicht als Karte im Tab „Ziele“, dazu ein großes Schmierblatt mit Zetteln, freien Blasen und Stift.
// Baum: { t Text, c Unterpunkte, d erledigt }. Fürs Blatt: x y Platz, k Farbe, f Schriftgröße freier Blasen, s Striche, i feste Kennung für den Abgleich. An der Wurzel: z freie Blasen.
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
    if ('z' in n) n.z = Array.isArray(n.z) ? n.z.filter(z => valid(z) && Number.isFinite(z.x) && Number.isFinite(z.y) && z.f > 0) : [];
    return true;
  };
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
  const print = (n, d = 0) => '  '.repeat(d) + (d > 2 ? '- ' : '') + (n.d ? '[x] ' : '') + n.t + '\n' + n.c.map(x => print(x, d + 1)).join('') + (n.z?.length ? print({ t: 'Freie Blasen', c: n.z }, d + 1) : '');

  /* ---- Anzeige ---- */
  const el = document.createElement('section');
  el.className = 'card';
  el.id = 'cMind';
  document.querySelector('main').append(el);
  // Führendes Emoji wird zum Symbol, sonst der erste Buchstabe
  const split = t => { const m = t.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.+)$/u); return m ? [m[1], m[2]] : ['', t]; };
  const icon = t => { const [e, n] = split(t); return `<u aria-hidden="true">${e || esc([...n][0]?.toUpperCase() || '·')}</u>`; };
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const state = n => { const [d, all] = progress(n); return !all ? 'leer' : d === all ? 'fertig' : d ? `${d} von ${all}` : plural(all, 'Punkt', 'Punkte'); };

  // Übersicht: Mitte und Bereiche, ein Tipp öffnet die große Fläche an dieser Stelle
  function map() {
    const n = root.c.length, X = 180, Y = 214, rx = n > 2 ? 120 : 0, ry = 160, pc = (v, of) => (v / of * 100).toFixed(2) + '%';
    const pos = root.c.map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [X + rx * Math.cos(a), Y + ry * Math.sin(a), a]; });
    return `<div class="mm${n > 6 ? ' eng' : ''}"><svg viewBox="0 0 360 430" aria-hidden="true">${pos.map(([x, y, a], i) => `<path style="stroke:${COLORS[root.c[i].k ?? -1] || color(i)}" d="M${X} ${Y}Q${(X + (x - X) * .5 - 22 * Math.sin(a)).toFixed(1)} ${(Y + (y - Y) * .5 + 22 * Math.cos(a)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>`).join('')}</svg>
      <button class="mid" data-do="open"><span>${esc(split(root.t)[1])}</span><small>${state(root)}</small></button>
      ${root.c.map((c, i) => `<button class="nd" data-go="${i}" style="--c:${COLORS[c.k ?? -1] || color(i)};left:${pc(pos[i][0], 360)};top:${pc(pos[i][1], 430)}">${icon(c.t)}<span>${esc(split(c.t)[1])}</span><small>${state(c)}</small></button>`).join('')}</div>`;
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

  /* ---- Große Fläche: ein Blatt mit Zetteln. Je näher man herangeht, desto mehr steht da ---- */
  const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ACT = {
    neu: ['Blase', '<path d="M12 5v14M5 12h14"/>'], pen: ['Zeichnen', '<path d="M4 20c4 0 3-4 6-4s2 3 5 3 5-2 5-2M8 12l8-8 3 3-8 8-4 1z"/>'], undo: ['Zurück', '<path d="M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>'], tidy: ['Ordnen', '<path d="M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z"/>'],
    kid: ['Darunter', '<path d="M5 4v7a3 3 0 0 0 3 3h4M17 10v8M13 14h8"/>'], tick: ['Erledigt', '<path d="m5 12.5 4.5 4.5L19 7.5"/>'], ren: ['Name', '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>'],
    col: ['Farbe', '<path d="M12 4s6 6.500 6 10.500a6 6 0 0 1-12 0C6 10.500 12 4 12 4z"/>'], todo: ['Heute', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'], del: ['Löschen', '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'],
  };
  const all = document.createElement('div');
  all.id = 'mmAll';
  all.hidden = true;
  all.setAttribute('role', 'dialog');
  all.setAttribute('aria-modal', 'true');
  all.setAttribute('aria-label', 'Gedankenraum');
  all.innerHTML = `<div class="mb"><button data-a="zu">Fertig</button><input type="search" autocomplete="off" enterkeyhint="search" placeholder="Suchen" aria-label="Im Gedankenraum suchen"><button data-a="fit" aria-label="Alles zeigen">${I('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>')}</button></div>
    <form class="mb me" hidden><input maxlength="${LEN}" autocomplete="off" enterkeyhint="done"><button type="submit" class="add">OK</button><button type="button" data-a="ende">Fertig</button></form>
    <div class="mf"><canvas aria-label="Blatt mit deinen Themen. Als Liste bekommst du sie über „Als Text kopieren“."></canvas></div><div class="mh" hidden></div><div class="mt" role="toolbar" aria-label="Aktionen"></div>`;
  document.body.append(all);
  const [bar, form, area, found, tools] = ['.mb', '.me', '.mf', '.mh', '.mt'].map(q => all.querySelector(q)), cv = area.querySelector('canvas'), g = cv.getContext('2d'), seek = bar.querySelector('input'), field = form.querySelector('input');
  const calm = matchMedia('(prefers-reduced-motion:reduce)'), FONT = '"Instrument Sans",system-ui,sans-serif';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), KMIN = .04, KMAX = 40;
  const INK = ['', '#ff6a2b', '#2c8fe0', '#d8449a', '#2f9d5c']; // leer: Schriftfarbe, passt sich hell und dunkel an
  const INAME = ['Schwarz oder Weiß', 'Orange', 'Blau', 'Pink', 'Grün'];
  let sel = null, edit = null, cam = { x: 0, y: 0, k: 1 }, run = 0, W = 1, H = 1, dark = false, pend = 0, pen = false, pc = 0, rub = false, line = null, past = [], drag = null;

  /* ---- Maße: Zettel sind 138 breit, Punkte darin brechen um ---- */
  const CW = 138, PAD = 9, TF = 10.5, RF = [5.2, 4, 3.1, 2.5];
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
  function cardOf(n, s) {
    const old = cards.get(n);
    if (old && old.s === s) return old;
    const f = TF * s, w = CW * s, ls = wrap(n.t, (w - 2 * PAD * s) / f), rows = [];
    let y = PAD * s + ls.length * f * 1.15 + 5 * s;
    (function flow(l, d, x) {
      for (const c of l) {
        const rf = RF[Math.min(d, 3)] * s, rl = wrap(c.t, (w - x - PAD * s - rf * 1.6) / rf), h = rl.length * rf * 1.22 + rf * .75;
        rows.push({ n: c, d, x, y, h, f: rf, ls: rl, end: 0 }); const me = rows.at(-1);
        y += h; flow(c.c, d + 1, x + rf * 1.2); me.end = y;
      }
    })(n.c, 0, PAD * s);
    const r = { s, w, h: Math.max((n.c.length ? 58 : 32) * s, y + (n.c.length ? 6 * s : 1)), f, ls, rows };
    cards.set(n, r);
    return r;
  }

  /* ---- Blatt: jedes Thema hat einen freien Platz, gemessen vom Thema darüber ---- */
  let sheet = [], where = new Map();
  const free = () => root.z ||= [];
  const tint = (n, i) => COLORS[n.k ?? -1] || (i < 0 ? '#f2c14e' : color(i));
  function build() {
    sheet = []; where = new Map();
    const put = o => { sheet.push(o); where.set(o.n, o); o.cd?.rows.forEach(r => where.set(r.n, { kind: 'row', n: r.n, card: o, r })); return o; };
    const mid = put({ kind: 'mid', n: root, x: root.x || 0, y: root.y || 0, c: '#8d3190' });
    root.c.forEach((a, i) => { const c = tint(a, i), o = put({ kind: 'area', n: a, x: mid.x + a.x, y: mid.y + a.y, c }); a.c.forEach(n => put({ kind: 'card', n, up: a, x: o.x + n.x, y: o.y + n.y, c: COLORS[n.k ?? -1] || c, cd: cardOf(n, 1) })); });
    for (const n of root.z || []) put({ kind: 'free', n, x: n.x, y: n.y, c: tint(n, -1), cd: n.c.length ? cardOf(n, n.f / TF) : null });
  }
  // Blasen haben Mindestgrößen auf dem Bildschirm, damit der Überblick lesbar bleibt
  const pillF = o => o.kind === 'mid' ? clamp(13 / cam.k, 30, 80) : o.kind === 'area' ? clamp(12.5 / cam.k, 26, 58) : o.n.f;
  function box(o) {
    if (o.kind === 'row') { const b = box(o.card), r = o.r; return { l: b.l + r.x - r.f * .4, t: b.t + r.y, w: b.w - r.x - r.f * .4, h: r.h }; }
    if (o.cd) return { l: o.x - o.cd.w / 2, t: o.y, w: o.cd.w, h: o.cd.h };
    const f = pillF(o), ls = wrap(o.n.t, o.kind === 'free' ? 15 : 9), w = Math.max(...ls.map(tw)) * f + f * 1.6, h = (ls.length * 1.15 + .85) * f, lift = o.kind === 'area' ? Math.max(0, h / 2 - 25) : 0;
    return { l: o.x - w / 2, t: o.y - h / 2 - lift, w, h, f, ls };
  }

  // Themen ohne Platz bekommen einen. all: alles neu ordnen
  function place(anew) {
    if (anew) for (const a of root.c) { delete a.x; delete a.y; for (const n of a.c) { delete n.x; delete n.y; } }
    const fine = n => Number.isFinite(n.x) && Number.isFinite(n.y), first = !root.c.some(fine);
    const inner = a => {
      const cols = a.c.length > 6 ? 3 : a.c.length > 1 ? 2 : 1, step = CW + 8, low = Array(cols).fill(34);
      const slot = x => clamp(Math.round(x / step + (cols - 1) / 2), 0, cols - 1);
      for (const n of a.c) if (fine(n)) { const i = slot(n.x); low[i] = Math.max(low[i], n.y + cardOf(n, 1).h + 8); }
      for (const n of a.c) if (!fine(n)) { const i = low.indexOf(Math.min(...low)); n.x = (i - (cols - 1) / 2) * step; n.y = low[i]; low[i] += cardOf(n, 1).h + 8; }
      return { w: Math.max(200, cols * step), h: Math.max(...low) };
    };
    const size = root.c.map(inner);
    if (first && root.c.length) {
      const n = root.c.length, cols = n < 5 ? Math.min(n, 2) : 3, cw = Math.max(...size.map(s => s.w)) + 44, cells = [];
      const rows = n < 5 ? Math.ceil(n / 2) : Math.ceil((n + 1) / 3), midRow = Math.floor((rows - 1) / 2);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (n < 5 || r !== midRow || c !== 1) cells.push([r, c]);
      let y = 0, mx = 0, my = 0; const pos = [];
      for (let r = 0; r < rows; r++) {
        const at = cells.map((c, i) => [c, i]).filter(([c, i]) => c[0] === r && i < n), tall = Math.max(150, ...at.map(([, i]) => size[i].h)), last = at.length;
        at.forEach(([c, i], j) => { pos[i] = [((n < 5 || r !== midRow ? j - (last - 1) / 2 : c[1] - 1)) * cw, y]; });
        if (n >= 5 && r === midRow) my = y + tall / 2 - 20;
        y += tall + 74;
        if (n < 5 && r === 0) { my = y - 4; y += 92; }
      }
      root.c.forEach((a, i) => { a.x = pos[i][0] - mx; a.y = pos[i][1] - my; });
    } else for (const a of root.c) if (!fine(a)) { a.x = 0; a.y = Math.max(150, ...root.c.filter(fine).map(b => b.y + Math.max(40, ...b.c.map(n => n.y + cardOf(n, 1).h)) + 70)); }
    build();
  }
  // Wird ein Zettel länger, rücken die darunter nach
  function grow(n, before) {
    const o = where.get(n), up = o?.up;
    if (!up) return;
    const d = cardOf(n, 1).h - before;
    if (d) for (const x of up.c) if (x !== n && Math.abs(x.x - n.x) < CW && x.y >= n.y + before - 4) x.y += d;
  }

  /* ---- Zeichnen ---- */
  const mixed = new Map();
  const mix = (a, b, p) => { const k = a + b + p; if (!mixed.has(k)) { const v = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = v(a), y = v(b); mixed.set(k, '#' + x.map((q, i) => Math.round(q * p + y[i] * (1 - p)).toString(16).padStart(2, '0')).join('')); } return mixed.get(k); };
  const seen = f => clamp((f * cam.k - 5) / 3, 0, 1); // wie gut diese Schrift gerade lesbar ist
  const round = (l, t, w, h, r) => { g.beginPath(); g.roundRect(l, t, w, h, r); };
  const words = (ls, x, y, f, c, align, b = 600) => { g.fillStyle = c; g.font = `${b} ${f}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle'; ls.forEach((s, i) => g.fillText(s, x, y + i * f * 1.18)); };
  function trace(s) { const p = s.p; g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length - 2; i += 2) g.quadraticCurveTo(p[i], p[i + 1], (p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2); g.lineTo(p.at(-2) + .001, p.at(-1)); g.strokeStyle = INK[s.c] || (dark ? '#f6f3f9' : '#33244f'); g.lineWidth = s.w; g.stroke(); }
  function hook(x, y, f) { g.strokeStyle = dark ? '#7ed492' : '#2f7d4f'; g.lineWidth = f * .17; g.beginPath(); g.moveTo(x - f * .38, y); g.lineTo(x - f * .08, y + f * .3); g.lineTo(x + f * .5, y - f * .38); g.stroke(); }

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
    const q = Math.min(devicePixelRatio || 1, rough ? 1.5 : 3), ink = dark ? '#f6f3f9' : '#211a2b', mute = dark ? '#b9b2c2' : '#6a6272', bg = dark ? '#0e0c11' : '#faf8fc', k = cam.k;
    if (cv.width !== Math.round(W * q) || cv.height !== Math.round(H * q)) { cv.width = Math.round(W * q); cv.height = Math.round(H * q); }
    g.setTransform(q, 0, 0, q, 0, 0); g.globalAlpha = 1; g.lineCap = g.lineJoin = 'round';
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    let s = 24 * k; while (s < 18) s *= 4; while (s > 72) s /= 4;
    g.fillStyle = dark ? '#ffffff17' : '#211a2b1f'; g.beginPath();
    for (let x = ((cam.x % s) + s) % s; x < W; x += s) for (let y = ((cam.y % s) + s) % s; y < H; y += s) g.rect(x - .8, y - .8, 1.6, 1.6);
    g.fill();
    g.translate(cam.x, cam.y); g.scale(k, k);
    const X0 = -cam.x / k, Y0 = -cam.y / k, X1 = X0 + W / k, Y1 = Y0 + H / k, mid = sheet[0];
    g.lineWidth = clamp(2.2 / k, 2.5, 7);
    for (const o of sheet) if (o.kind === 'area') { g.strokeStyle = o.c; g.beginPath(); g.moveTo(mid.x, mid.y); g.quadraticCurveTo(mid.x + (o.x - mid.x) * .12, o.y - (o.y - mid.y) * .22, o.x, o.y); g.stroke(); }
    for (const o of sheet) if (o.cd) {
      const b = box(o), cd = o.cd, u = cd.s;
      if (b.l > X1 || b.l + b.w < X0 || b.t > Y1 || b.t + b.h < Y0) continue;
      round(b.l, b.t + 2 * u, b.w, b.h, 9 * u); g.fillStyle = dark ? '#00000066' : '#1c102e1c'; g.fill();
      round(b.l, b.t, b.w, b.h, 9 * u); g.fillStyle = mix(o.c, dark ? '#17151b' : '#ffffff', dark ? .24 : .3); g.fill();
      const ta = seen(cd.f);
      if (ta) { g.globalAlpha = ta; words(cd.ls, b.l + PAD * u, b.t + PAD * u + cd.f * .55, cd.f, ink, 'left'); g.globalAlpha = 1; if (o.n.d) hook(b.l + b.w - 11 * u, b.t + 14 * u, cd.f); }
      for (const r of cd.rows) {
        const y = b.t + r.y, x = b.l + r.x, a = seen(r.f);
        if (y > Y1) break; if (y + r.h < Y0) continue;
        // Von Weitem nur Striche, von Nahem der Text
        if (a < .3) { g.globalAlpha = (1 - a / .3) * (dark ? .3 : .22); g.fillStyle = ink; g.fillRect(x, y + r.h / 2 - r.f * .16, Math.min(b.w - r.x - PAD * u, tw(r.ls[0]) * r.f), r.f * .32); g.globalAlpha = 1; }
        if (!a) continue;
        const my = y + r.f * .95, dot = r.f * .36; g.globalAlpha = clamp((a - .3) / .7, 0, 1);
        g.beginPath(); g.arc(x + dot, my, r.n.c.length ? dot * .6 : dot, 0, 7);
        if (r.n.c.length) { g.fillStyle = mix(o.c, ink, .7); g.fill(); } else { g.lineWidth = r.f * .1; g.strokeStyle = mute; g.stroke(); if (r.n.d) hook(x + dot, my, r.f * .75); }
        words(r.ls, x + r.f * 1.25, my, r.f, r.n.d ? mute : ink, 'left', r.d ? 500 : 600); g.globalAlpha = 1;
      }
    }
    for (const o of sheet) if (!o.cd) {
      const b = box(o);
      if (b.l > X1 || b.l + b.w < X0 || b.t > Y1 || b.t + b.h < Y0 || b.f * k < 1.5) continue;
      const r = Math.min(b.h / 2, b.f * 1.05);
      round(b.l, b.t + b.f * .1, b.w, b.h, r); g.fillStyle = dark ? '#00000066' : '#1c102e1c'; g.fill();
      if (o.kind === 'mid') { const l = g.createLinearGradient(0, b.t, 0, b.t + b.h); l.addColorStop(0, '#ab3a83'); l.addColorStop(.5, '#6a288c'); l.addColorStop(1, '#2a0d3d'); g.fillStyle = l; } else g.fillStyle = o.kind === 'area' ? o.c : mix(o.c, dark ? '#17151b' : '#ffffff', dark ? .34 : .5);
      round(b.l, b.t, b.w, b.h, r); g.fill();
      if (b.f * k > 4) words(b.ls, b.l + b.w / 2, b.t + b.h / 2 - (b.ls.length - 1) * b.f * .59, b.f, o.kind === 'mid' ? '#fff' : o.kind === 'area' ? '#17131c' : ink, 'center');
      if (o.n.d) hook(b.l + b.w - b.f * .2, b.t + b.f * .1, b.f);
    }
    for (const o of sheet) if (o.n.s) { if (o.kind !== 'mid') g.translate(o.x, o.y); o.n.s.forEach(trace); if (o.kind !== 'mid') g.translate(-o.x, -o.y); }
    if (line) trace(line);
    const ring = (b, c) => { const m = 3.5 / k; round(b.l - m, b.t - m, b.w + 2 * m, b.h + 2 * m, Math.min(b.h / 2 + m, 12 / k)); g.strokeStyle = c; g.lineWidth = 2.5 / k; g.stroke(); };
    const so = sel && where.get(sel);
    if (so) ring(box(so), ink);
    if (edit?.at) { const f = edit.at.f; round(edit.at.x - f * 4, edit.at.y - f, f * 8, f * 2, f); g.setLineDash([f * .4, f * .4]); g.strokeStyle = mute; g.lineWidth = f * .1; g.stroke(); g.setLineDash([]); }
    if (drag?.to && !drag.to.same) {
      const { o, y } = drag.to;
      ring(box(o), '#ff6a2b');
      if (y != null) { const b = box(o); g.beginPath(); g.moveTo(b.l + PAD, y); g.lineTo(b.l + b.w - PAD, y); g.lineWidth = 3 / k; g.stroke(); }
    }
    if (drag?.row) { const f = 14 / k, t = [drag.n.t.length > 26 ? drag.n.t.slice(0, 25) + '…' : drag.n.t], w = tw(t[0]) * f + f * 1.6, y = drag.y - 46 / k; round(drag.x - w / 2, y - f, w, f * 2, f); g.fillStyle = dark ? '#f6f3f9' : '#33244f'; g.fill(); words(t, drag.x, y, f, dark ? '#17131c' : '#fff', 'center'); }
  }
  const redraw = () => { if (!pend) pend = requestAnimationFrame(paint); };
  function theme() { const d = getComputedStyle(document.documentElement).colorScheme === 'dark'; if (d !== dark) { dark = d; redraw(); } }
  matchMedia('(prefers-color-scheme:dark)').addEventListener('change', () => setTimeout(theme, 50));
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
  const span = l => { const b = l.map(box); return { l: Math.min(...b.map(x => x.l)), t: Math.min(...b.map(x => x.t)), r: Math.max(...b.map(x => x.l + x.w)), b: Math.max(...b.map(x => x.t + x.h)) }; };
  function frame(l, max) {
    let c = cam, k = cam.k;
    for (let i = 0; i < 3; i++) { cam = { ...cam, k }; const s = span(l); k = clamp(Math.min((W - 28) / (s.r - s.l), (H - 28) / (s.b - s.t)), KMIN, max); c = { k, x: W / 2 - (s.l + s.r) / 2 * k, y: H / 2 - (s.t + s.b) / 2 * k }; }
    return c;
  }
  const keep = f => { const c = cam, r = f(); cam = c; return r; }; // rechnen, ohne den Blick zu verändern
  const fit = () => keep(() => frame(sheet, 1.4));
  const high = () => edit && visualViewport ? clamp(visualViewport.height - area.getBoundingClientRect().top + visualViewport.offsetTop, 120, H) : H;
  // Hinein: Bereich mit allen Zetteln, Zettel in voller Breite, Punkt gut lesbar
  function into(n) {
    const o = where.get(n);
    if (!o || o.kind === 'mid') return fit();
    if (o.kind === 'area') return keep(() => frame([o, ...sheet.filter(x => x.up === n)], 2.6));
    if (o.kind === 'row') return aim(n, true);
    return keep(() => { const b = box(o), k = clamp((W - 32) / b.w, KMIN, o.cd ? 34 / o.cd.f : 22 / b.f); return { k, x: W / 2 - (b.l + b.w / 2) * k, y: b.h * k > H - 28 ? 14 - b.t * k : H / 2 - (b.t + b.h / 2) * k }; });
  }
  // Ein Thema lesbar ins Bild holen, sonst nichts bewegen
  function aim(n, close) {
    const o = where.get(n);
    if (!o) return cam;
    return keep(() => {
      const f = o.kind === 'row' ? o.r.f : o.cd ? o.cd.f : pillF(o), k = clamp(cam.k, (close ? 16 : 12) / f, Math.max(12, 34) / f), V = high();
      const b = (cam = { ...cam, k }, box(o)), wideB = o.kind === 'row' && box(o.card).w * k <= W - 16 ? box(o.card) : b, x = (b.l + b.w / 2) * k, y = (b.t + b.h / 2) * k;
      return { k, x: wideB.w * k <= W - 16 ? W / 2 - (wideB.l + wideB.w / 2) * k : 14 - wideB.l * k, y: V * .45 - y };
    });
  }
  const inside = n => { const o = where.get(n); if (!o) return true; const b = box(o), f = o.kind === 'row' ? o.r.f : o.cd ? o.cd.f : b.f, l = b.l * cam.k + cam.x, t = b.t * cam.k + cam.y; return f * cam.k > 9 && l > -2 && t > -2 && l + Math.min(b.w, f * 6) * cam.k < W + 2 && t + Math.min(b.h, f * 2) * cam.k < high() + 2; };
  const reveal = n => { if (!inside(n)) fly(aim(n), 300); };
  const hold = () => { const s = keep(() => span(sheet)), x = cam.x, y = cam.y; cam.x = clamp(x, 70 - s.r * cam.k, W - 70 - s.l * cam.k); cam.y = clamp(y, 70 - s.b * cam.k, H - 70 - s.t * cam.k); };
  const zoom = (k, x, y) => { k = clamp(k, KMIN, KMAX); cam.x = x - (x - cam.x) * k / cam.k; cam.y = y - (y - cam.y) * k / cam.k; cam.k = k; };

  /* ---- Leisten ---- */
  function bars() {
    bar.hidden = !!edit; form.hidden = !edit;
    const o = sel && where.get(sel), leaf = o && !sel.c.length, b = (a, more = '') => `<button data-a="${a}"${more}>${I(ACT[a][1])}${ACT[a][0]}</button>`;
    tools.classList.toggle('stift', pen);
    tools.innerHTML = pen ? INK.map((c, i) => `<button class="tup" data-ink="${i}" style="--c:${c || 'var(--ink)'}" aria-label="Stift ${INAME[i]}" aria-pressed="${!rub && i === pc}"></button>`).join('') + `<button data-a="rub" aria-pressed="${rub}">${I('<path d="m4 15 9-10 7 6-8 9H8zM9 10l7 6M8 20h12"/>')}Radierer</button>${b('undo', past.length ? '' : ' disabled')}<button data-a="pen" aria-pressed="true">${I(ACT.tick[1])}Fertig</button>`
      : !o ? b('neu') + b('pen') + b('tidy') + b('undo', past.length ? '' : ' disabled')
        : ['kid', ...(leaf && o.kind !== 'mid' ? ['tick'] : []), 'ren', ...(o.kind === 'row' || o.kind === 'mid' ? [] : ['col']), ...(leaf && o.kind !== 'mid' ? ['todo'] : [])].map(a => b(a, a === 'tick' ? ` aria-pressed="${!!sel.d}"` : '')).join('') + (o.kind === 'mid' ? '' : b('del'));
  }
  const pickOut = n => { sel = n; bars(); redraw(); };

  const parentOf = n => { let r = null; (function f(p) { for (const c of [...p.c, ...(p.z || [])]) { if (c === n) r = p; else if (!r) f(c); } })(root); return r; };
  const listOf = n => { const p = parentOf(n); return p.c.includes(n) ? p.c : p.z; };
  const has = (n, x) => n === x || n.c.some(c => has(c, x));
  let era = 0; // zählt hoch, wenn etwas vom anderen Gerät kam: ältere Schritte würden das sonst mit zurücknehmen
  const note = g => { const mine = era, f = () => { if (mine === era) g(); }; past.push(f); if (past.length > 60) past.shift(); return () => { const i = past.lastIndexOf(f); if (i >= 0) { past.splice(i, 1); f(); } }; };
  // Zustand merken, damit jede Änderung zurückgenommen werden kann
  function snap() {
    const l = [], r = root, keepSel = sel;
    (function f(n) { l.push([n, { ...n, c: [...n.c], ...(n.z ? { z: [...n.z] } : {}) }]); n.c.forEach(f); n.z?.forEach(f); })(root);
    return () => { root = r; for (const [n, o] of l) { for (const k in n) delete n[k]; Object.assign(n, o); } sel = keepSel; edit = null; done(); };
  }
  let later = 0;
  const soon = () => { clearTimeout(later); later = setTimeout(() => { later = 0; save(); }, 400); };
  const flush = () => { if (later) { clearTimeout(later); later = 0; save(); } };
  addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
  const done = () => { cards = new WeakMap(); if (!all.hidden) { place(); bars(); redraw(); } save(); draw(); };

  let back = null;
  function enter(n) {
    back = document.activeElement;
    sel = n && n !== root ? n : null; edit = null; pen = rub = false; past = []; seek.value = ''; found.hidden = true;
    all.hidden = false;
    // Das iPhone meldet als Web-App eine zu kleine Höhe, die Leiste unten sitzt richtig
    const tabs = document.getElementById('tabs').getBoundingClientRect(), low = parseFloat(getComputedStyle(document.getElementById('tabs')).bottom);
    all.style.height = innerWidth < 900 && tabs.height ? Math.max(innerHeight, Math.round(tabs.bottom + low)) + 'px' : '';
    document.documentElement.classList.add('voll');
    for (const x of document.body.children) if (x !== all && !x.classList.contains('toast') && x.tagName !== 'SCRIPT') x.inert = true;
    // Der Stand vor dem ersten Schmierblatt bleibt als Sicherung liegen
    if (!root.v) { try { const old = localStorage.getItem(KEY); if (old && !localStorage.getItem(KEY + '-alt')) localStorage.setItem(KEY + '-alt', old); root.v = 2; } catch { /* egal */ } }
    theme();
    place(); bars();
    W = area.clientWidth; H = area.clientHeight;
    cam = fit();
    if (sel) cam = into(sel);
    save(); redraw();
  }
  function leave() {
    flush(); cancelAnimationFrame(run); cancelAnimationFrame(slide);
    all.hidden = true; sel = edit = drag = line = null; fingers.clear();
    document.documentElement.classList.remove('voll');
    for (const x of document.body.children) x.inert = false;
    draw();
    back?.isConnected && back.focus({ preventScroll: true });
  }
  function write(kind, n, at) {
    edit = { kind, n, at };
    bars();
    field.value = kind === 'ren' ? n.t : '';
    field.placeholder = kind === 'ren' ? 'Name' : kind === 'frei' ? 'Neue Blase' : `Neu bei „${split(n.t)[1]}“`;
    field.setAttribute('aria-label', field.placeholder);
    field.focus({ preventScroll: true });
    if (kind === 'ren') field.select();
    redraw();
  }
  const quit = () => { edit = null; field.blur(); bars(); redraw(); };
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
    found.innerHTML = hits.length ? hits.slice(0, 30).map(([c, way], i) => { const a = way[0] || c, j = root.c.indexOf(a); return `<button data-hit="${i}" style="--c:${tint(a, j)}"><b${c.d ? ' class="done"' : ''}>${esc(c.t)}</b><small>${esc(way.map(x => split(x.t)[1]).join(' › ') || (j < 0 ? 'Freie Blase' : 'Bereich'))}</small></button>`; }).join('') : '<p class="mute">Nichts gefunden.</p>';
  }
  seek.addEventListener('input', search);

  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = field.value.trim().slice(0, LEN), { kind, n, at } = edit;
    if (!v) return quit();
    if (kind !== 'ren' && count(root) >= MAX) return toast(`Mehr als ${MAX} Einträge gehen nicht`);
    note(snap());
    const o = n && where.get(n), card = o?.kind === 'row' ? o.card.n : n, before = card && where.get(card)?.cd?.h;
    let x = n;
    if (kind === 'ren') n.t = v;
    else if (kind === 'frei') free().push(x = { ...node(v), ...at });
    else { n.c.push(x = node(v)); delete n.d; }
    if (kind !== 'neu') { edit = null; field.blur(); }
    field.value = '';
    cards = new WeakMap();
    if (before && where.get(card).up) grow(card, before);
    sel = x;
    done();
    reveal(x); // „Darunter“ bleibt offen für den nächsten Punkt
  });

  function act(a) {
    const n = sel;
    if (a === 'zu') leave();
    else if (a === 'fit') { pickOut(null); fly(fit()); }
    else if (a === 'ende') { if (field.value.trim()) form.requestSubmit(); quit(); }
    else if (a === 'neu') bubble(W / 2, H * .4);
    else if (a === 'pen') { pen = !pen; rub = false; pickOut(null); }
    else if (a === 'rub') { rub = !rub; bars(); }
    else if (a === 'undo') { past.pop()?.(); bars(); }
    else if (a === 'tidy') { const undo = note(snap()); place(true); done(); fly(fit()); toast('Zettel neu geordnet', undo); }
    else if (!n) return;
    else if (a === 'kid') { write('neu', n); reveal(n); }
    else if (a === 'ren') { write('ren', n); reveal(n); }
    else if (a === 'tick') { note(snap()); if (n.d) delete n.d; else n.d = 1; done(); }
    else if (a === 'col') { note(snap()); const o = where.get(n); n.k = (COLORS.indexOf(o.c) + 1) % COLORS.length; done(); }
    else if (a === 'del') { const undo = note(snap()), l = listOf(n); l.splice(l.indexOf(n), 1); sel = null; done(); toast('Gelöscht: ' + n.t.slice(0, 40), undo); }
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
    if (b.dataset.hit != null) { const [n] = hits[+b.dataset.hit]; seek.value = ''; seek.blur(); found.hidden = true; pickOut(n); return fly(into(n)); }
    if (b.dataset.ink != null) { pc = +b.dataset.ink; rub = false; return bars(); }
    act(b.dataset.a);
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || all.hidden) return;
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
    const [x, y] = world(p), m = 6 / cam.k;
    for (let i = sheet.length - 1; i >= 0; i--) { const o = sheet[i]; if (!o.cd && o.n !== skip && box(o).f * cam.k > 3 && within(box(o), x, y, m)) return o; }
    for (let i = sheet.length - 1; i >= 0; i--) {
      const o = sheet[i], b = o.cd && box(o);
      if (!b || o.n === skip || !within(b, x, y, m / 2)) continue;
      const r = o.cd.rows.find(r => r.f * cam.k > 7.5 && y >= b.t + r.y && y < b.t + r.y + r.h);
      return r ? where.get(r.n) : o;
    }
    return null;
  }

  /* Ziehen: Zettel und Blasen wandern frei, Punkte lassen sich in andere Zettel legen oder herausnehmen */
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
      if (o.n === n || has(n, o.n) || o.cd || o.kind === 'free') continue;
      if (within(box(o), x, y) && !(kind === 'card' && o.n.c.includes(n))) return { o };
    }
    if (kind === 'card') return null;
    for (let i = sheet.length - 1; i >= 0; i--) {
      const o = sheet[i], b = o.cd && box(o);
      if (!b || o.n === n || !within(b, x, y)) continue;
      // Rand eines Punkts sortiert daneben ein, die Mitte hängt darunter
      const r = o.cd.rows.find(r => y >= b.t + r.y && y < b.t + r.y + r.h);
      if (!r) return { o, into: o.n, at: o.n.c.length, y: b.t + o.cd.h - 5 * o.cd.s };
      if (has(n, r.n)) return { o, same: true };
      const part = (y - b.t - r.y) / r.h, up = parentOf(r.n);
      return part > .28 && part < .72 ? { o: where.get(r.n), into: r.n, at: r.n.c.length } : { o, into: up, at: up.c.indexOf(r.n) + (part > .5), y: b.t + (part > .5 ? r.end : r.y) };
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
    const l = listOf(n), old = l.indexOf(n), dest = to?.into || to?.o.n, wasUp = where.get(n), co = to?.into ? to.o.card || to.o : null, h0 = co?.cd.h;
    if (n.s) { free(); root.s = [...(root.s || []), ...n.s.map(s => ({ ...s, p: s.p.map((v, i) => v + (i % 2 ? wasUp.y : wasUp.x)) }))]; }
    for (const k of ['x', 'y', 'f', 's']) delete n[k];
    l.splice(old, 1);
    if (!to) free().push(Object.assign(n, { x, y, f: 14 / cam.k }));
    else if (to.at != null) { const at = to.at - (l === dest.c && old < to.at ? 1 : 0); dest.c.splice(at, 0, n); delete dest.d; }
    else { dest.c.push(n); delete dest.d; }
    cards = new WeakMap();
    if (co?.up) grow(co.n, h0);
    sel = n;
    done(); reveal(n);
    const undoIt = past.at(-1);
    toast(to ? `Verschoben zu „${split(dest.t)[1].slice(0, 24)}“` : 'Als freie Blase abgelegt', () => { if (past.at(-1) === undoIt) past.pop(); undoIt(); });
  }

  /* Zeichnen: Striche auf einem Zettel gehören zu ihm und wandern mit */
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
    n.s = [...(prev || []), { c: s.c, w: +s.w.toFixed(dig + 1), p: s.p.map((v, i) => +(v - (own ? (i % 2 ? o.y : o.x) : 0)).toFixed(dig)) }];
    note(() => { if (prev) n.s = prev; else delete n.s; save(); redraw(); });
    if (past.length < 3) bars();
    soon(); redraw();
  }
  const inkOn = p => { const [x, y] = world(p); mode = 'ink'; line = rub ? { rub: 1, p: [x, y], c: 0, w: 0 } : { c: pc, w: 3 / cam.k, p: [x, y] }; if (rub) wipe(p); redraw(); };
  const inkGo = p => { if (line.rub) return wipe(p); const [x, y] = world(p), q = line.p; if (Math.hypot(x - q.at(-2), y - q.at(-1)) * cam.k > 1.2) { q.push(x, y); redraw(); } };

  area.addEventListener('pointerdown', e => {
    if (e.button) return;
    if (e.pointerType === 'touch' && (mode === 'ink' && start?.pen || performance.now() - penAt < 400)) return; // Handballen
    cancelAnimationFrame(slide); cancelAnimationFrame(run); clearTimeout(press);
    if (!fingers.size) { moved = false; mode = ''; }
    const p = local(e);
    fingers.set(e.pointerId, p);
    try { area.setPointerCapture(e.pointerId); } catch { /* egal */ }
    last = [[performance.now(), ...p]];
    if (fingers.size === 2) { if (mode === 'drag') drop(false); if (mode === 'ink') { if (line?.gone) for (const [n, l] of line.gone) n.s = l; line = null; } mode = 'two'; two = spread(); moved = true; return redraw(); }
    if (fingers.size > 2) return;
    start = { p, pen: e.pointerType === 'pen', o: hit(p), t: performance.now() };
    if (edit) return;
    if (pen || start.pen) return inkOn(p);
    const { o } = start;
    if (o && o.kind !== 'mid') press = setTimeout(() => { if (!moved && fingers.size === 1) lift(o, p); }, 380);
  });
  area.addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const now = local(e);
    if (mode === 'ink') { const l = e.getCoalescedEvents?.() || []; for (const q of l.length ? l : [e]) inkGo(local(q)); fingers.set(e.pointerId, now); if (Math.hypot(now[0] - start.p[0], now[1] - start.p[1]) > 5) moved = true; return; }
    if (mode === 'drag') { fingers.set(e.pointerId, now); return carry(now); }
    if (!moved && Math.hypot(now[0] - old[0], now[1] - old[1]) < 7) return;
    if (!moved) { moved = true; clearTimeout(press); fingers.set(e.pointerId, now); const { o } = start; if (o && o.n === sel && o.kind !== 'mid' && !edit) { lift(o, start.p); carry(now); } return; }
    fingers.set(e.pointerId, now);
    if (mode === 'two') { if (fingers.size < 2) return; const s = spread(); cam.x += s[1] - two[1]; cam.y += s[2] - two[2]; zoom(cam.k * s[0] / (two[0] || 1), s[1], s[2]); two = s; }
    else { cam.x += now[0] - old[0]; cam.y += now[1] - old[1]; last.push([performance.now(), ...now]); if (last.length > 5) last.shift(); }
    hold(); redraw();
  });
  const up = e => {
    if (!fingers.delete(e.pointerId)) return;
    clearTimeout(press);
    if (mode === 'drag') return drop(e.type === 'pointerup');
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
    if (moved) { moved = false; return; }
    if (edit) { if (field.value.trim()) form.requestSubmit(); return quit(); }
    if (pen) return;
    const p = local(e), now = performance.now(), twice = now - tap.t < 330 && Math.hypot(p[0] - tap.p[0], p[1] - tap.p[1]) < 28, o = twice ? tap.o : hit(p);
    tap = twice ? { t: -1e9 } : { t: now, p, o };
    if (twice) { if (!o) return bubble(...p); pickOut(o.n); return fly(into(o.n)); }
    if (!o) return pickOut(null);
    if (o.kind === 'row' && !o.n.c.length && o.r.f * cam.k > 10 && world(p)[0] < box(o).l + o.r.f * 1.7) { note(snap()); if (o.n.d) delete o.n.d; else o.n.d = 1; return done(); }
    const far = o.cd && o.cd.f * cam.k < 7;
    pickOut(far && o.up ? o.up : o.n);
    if (far || (o.kind === 'area' && TF * cam.k < 7)) fly(into(sel)); else if (o.cd?.rows.length && RF[0] * o.cd.s * cam.k < 7) fly(into(sel));
  });
  area.addEventListener('contextmenu', e => e.preventDefault());
  for (const n of ['gesturestart', 'gesturechange']) area.addEventListener(n, e => e.preventDefault());
  area.addEventListener('wheel', e => { e.preventDefault(); cancelAnimationFrame(run); const [x, y] = local(e); if (e.ctrlKey || e.metaKey) zoom(cam.k * Math.exp(-e.deltaY / 200), x, y); else { cam.x -= e.deltaX; cam.y -= e.deltaY; } hold(); redraw(); }, { passive: false });
  new ResizeObserver(() => { const w = area.clientWidth, h = area.clientHeight; if (all.hidden || !w || (w === W && h === H)) return; const turned = Math.abs(w - W) > 40; W = w; H = h; if (turned) cam = sel ? into(sel) : fit(); redraw(); }).observe(area);
  visualViewport?.addEventListener('resize', () => { if (edit?.n && !all.hidden) reveal(sel || edit.n); });
  // Für die Tests: wo liegt ein Thema auf dem Bildschirm
  cv.ort = t => { for (const [n, o] of where) if (n.t.includes(t)) { const b = box(o), r = area.getBoundingClientRect(); return { x: r.left + b.l * cam.k + cam.x, y: r.top + b.t * cam.k + cam.y, w: b.w * cam.k, h: b.h * cam.k, kind: o.kind, k: cam.k, an: n === sel, px: (o.r?.f || o.cd?.f || b.f) * cam.k }; } return null; };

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
    belegt: () => fingers.size > 0 || !!drag || !!line,
    setzen(t) {
      clearTimeout(later); later = 0;
      const byId = id => { let r = null; if (id) (function f(n) { for (const x of [...n.c, ...(n.z || [])]) { if (x.i === id) r = x; if (!r) f(x); } })(t); return r; };
      const top = n => n && (n === root ? t : byId(n.i));
      const s = top(sel), en = top(edit?.n);
      era++; past = []; tap = { t: -1e9 }; root = t; sel = s; cards = new WeakMap();
      if (edit?.n) { if (en) edit.n = en; else { edit = null; field.blur(); toast('Der Eintrag wurde auf dem anderen Gerät gelöscht'); } }
      if (!all.hidden) { place(); bars(); redraw(); if (!found.hidden) search(); }
      save(); if (!paste) draw();
    },
  };

  draw();
  window.app.show(window.app.tab(), true);
})();
