// Freie Dinge auf dem Schmierblatt: Zettel, Text, Formen, Pfeile und Fotos. Dazu Auswahl mit dem Lasso, Größe ziehen, Hilfslinien, Ausrichten, Sperren.
// Sie liegen an der Wurzel der Mindmap in b: { i Kennung, a Art (z Zettel, t Text, f Form, p Foto, l Linie), x y Mitte, w h Größe, t Text, k Farbe, l gesperrt }.
// Formen: q (r Rechteck, o Kreis, d Raute), Text: f Schriftgröße, Formen und Linien: d Strichstärke. Linien: u und v sind Kennungen oder feste Punkte [x, y], s 1 mit Spitze.
// Fotos liegen groß nur auf dem Gerät (IndexedDB), im Blatt und im Abgleich steckt eine kleine Vorschau m. Lädt vor mindmap.js, das alles Gemeinsame hereinreicht.
window.brett = api => {
  const { g, area, tw, wrap, words, redraw, note, snap, done, toast, tag, I } = api;
  const TON = ['#ffd95e', '#ff9d6b', '#ff92c6', '#7fc4ff', '#83dda0', '#bda4ff', '#f6f3f9'], NAME = ['Gelb', 'Orange', 'Pink', 'Blau', 'Grün', 'Lila', 'Weiß'];
  const ART = { z: 'Zettel', t: 'Text', f: 'Form', p: 'Foto', l: 'Linie' }, dunkel = '#1d1723';
  const list = () => api.root()?.b || [], by = id => list().find(b => b.i === id), k = () => api.cam().k;
  let ids = [], modus = '', werk = null, lasso = null, von = null, hilfe = [], farbe = false, mehr = false;

  // Kaputte Angaben wegwerfen, statt die Karte zu verlieren
  const fest = e => typeof e === 'string' || Array.isArray(e) && e.length === 2 && e.every(Number.isFinite);
  const gut = b => b && typeof b.i === 'string' && ART[b.a] && (b.a === 'l' ? fest(b.u) && fest(b.v) && b.d > 0 : [b.x, b.y].every(Number.isFinite) && b.w > 0 && b.h > 0 && (b.a !== 't' || b.f > 0));

  /* ---- Maße ---- */
  let stand = null, knoten = new Map();
  function node(id) {
    if (stand !== api.sheet()) { stand = api.sheet(); knoten = new Map(); for (const [n, o] of api.where()) knoten.set(n === api.root() ? '*' : n.i, o); }
    return knoten.get(id);
  }
  // Mitte und Größe von allem, woran ein Pfeil hängen kann
  function geo(id) {
    const b = by(id);
    if (b) return b.a === 'l' ? null : { x: b.x, y: b.y, w: b.w, h: b.h, q: b.a === 'f' ? b.q : 'r' };
    const o = node(id);
    if (!o) return null;
    if (o.kind === 'row' && !api.klar(o)) { const c = api.circ(o.card); return { x: c.x, y: c.y, w: 2 * c.R, h: 2 * c.R, q: 'o' }; } // Punkt noch ausgeblendet: Pfeil zeigt auf sein Thema
    if (o.kind === 'row') { const r = api.box(o); return { x: r.l + r.w / 2, y: r.t + r.h / 2, w: r.w, h: r.h, q: 'r' }; }
    const c = api.circ(o);
    return { x: c.x, y: c.y, w: 2 * c.R, h: 2 * c.R, q: 'o' };
  }
  function rand(G, x, y, luft) { // Punkt auf dem Umriss in Richtung (x, y)
    const dx = x - G.x, dy = y - G.y, a = G.w / 2 + luft, b = G.h / 2 + luft, d = Math.hypot(dx, dy);
    if (G.punkt || !d) return [G.x, G.y];
    const t = G.q === 'o' ? 1 / Math.hypot(dx / a, dy / b) : G.q === 'd' ? 1 / (Math.abs(dx) / a + Math.abs(dy) / b) : Math.min(a / Math.abs(dx || 1e-9), b / Math.abs(dy || 1e-9));
    return [G.x + dx * Math.min(t, 1), G.y + dy * Math.min(t, 1)];
  }
  const ende = e => typeof e === 'string' ? geo(e) : { x: e[0], y: e[1], punkt: 1 };
  // Anfang, Ende und Scheitel. Liegt etwas im Weg, macht der Pfeil einen Bogen darum
  function enden(b) {
    const A = ende(b.u), B = ende(b.v);
    if (!A || !B) return null;
    const lu = b.d * 2, mach = (x, y) => [...rand(A, x, y, lu), ...rand(B, x, y, lu), x, y], mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
    const gerade = [...rand(A, B.x, B.y, lu), ...rand(B, A.x, A.y, lu)]; gerade.push((gerade[0] + gerade[2]) / 2, (gerade[1] + gerade[3]) / 2);
    if (A.punkt || B.punkt) return gerade;
    const nx = A.y - B.y, ny = B.x - A.x, c = bogen(b, A, B, gerade, s => mach(mx + nx * s, my + ny * s));
    return c ? mach(mx + nx * c, my + ny * c) : gerade;
  }
  const auf = (e, t) => { const s = 1 - t; return [s * s * e[0] + 2 * s * t * e[4] + t * t * e[2], s * s * e[1] + 2 * s * t * e[5] + t * t * e[3]]; };
  const boegen = new WeakMap(); let lauf = 0; // lauf zählt hoch, wenn sich Dinge bewegt haben
  function bogen(b, A, B, gerade, mach) {
    const key = [A.x, A.y, A.w, B.x, B.y, B.w].map(v => v.toFixed(1)).join() + lauf, alt = boegen.get(b);
    if (alt && alt.key === key && alt.s === api.sheet()) return alt.c;
    const fern = G => Math.hypot(G.x - A.x, G.y - A.y) > 1 && Math.hypot(G.x - B.x, G.y - B.y) > 1, weg = [];
    for (const o of api.sheet()) { const c = api.circ(o), G = { x: c.x, y: c.y, a: c.R, b: c.R }; if (fern(G)) weg.push(G); }
    for (const o of list()) if (o !== b && 'ztp'.includes(o.a) && fern(o)) weg.push({ x: o.x, y: o.y, a: o.w / 2, b: o.h / 2 });
    const zahl = e => { let n = 0; for (const o of weg) for (let t = .04; t < 1; t += .08) { const [x, y] = auf(e, t); if (Math.abs(x - o.x) < o.a + b.d && Math.abs(y - o.y) < o.b + b.d) { n++; break; } } return n; };
    let c = 0, best = zahl(gerade);
    for (const s of [.2, -.2, .4, -.4, .65, -.65, 1, -1, 1.4, -1.4]) { if (!best) break; const n = zahl(mach(s)); if (n < best) { best = n; c = s; } }
    boegen.set(b, { key, s: api.sheet(), c });
    return c;
  }
  function box(b) {
    if (b.a !== 'l') return { l: b.x - b.w / 2, t: b.y - b.h / 2, w: b.w, h: b.h };
    const e = enden(b) || [0, 0, 0, 0, 0, 0], [mx, my] = auf(e, .5), l = Math.min(e[0], e[2], mx), t = Math.min(e[1], e[3], my);
    return { l, t, w: Math.max(e[0], e[2], mx) - l, h: Math.max(e[1], e[3], my) - t };
  }
  const zeilen = (t, max) => t.split('\n').flatMap(l => l.trim() ? wrap(l, max) : ['']);
  // Ein Textfeld ist so hoch wie sein Text
  const mass = b => { if (b.a === 't') { const oben = b.y - b.h / 2; b.h = zeilen(b.t || 'Text', b.w / b.f).length * b.f * 1.25; b.y = oben + b.h / 2; } };
  // Größte Schrift, die in den Zettel passt. Gerechnet auf Breite 1, damit das Ergebnis beim Zoomen und Ziehen gilt
  const passt = new Map();
  function satz(t, w, h, max) {
    const key = `${(h / w).toFixed(2)}|${(max / w).toFixed(3)}|${t}`;
    let r = passt.get(key);
    if (!r) {
      const lang = Math.max(...t.split(/\s+/).map(tw)), H = h / w;
      let f = max / w, ls;
      for (;; f *= .93) { ls = zeilen(t, 1 / f); if (f < .02 || (ls.length * f * 1.22 <= H && (lang * f <= 1 || f < .07))) break; }
      if (passt.size > 500) passt.clear();
      passt.set(key, r = { f, ls });
    }
    return { f: r.f * w, ls: r.ls };
  }

  /* ---- Fotos ---- */
  const bilder = new Map();
  const lager = art => new Promise((ok, nein) => { const r = indexedDB.open('planer-bilder', 1); r.onupgradeneeded = () => r.result.createObjectStore('b'); r.onerror = () => nein(r.error); r.onsuccess = () => ok(r.result.transaction('b', art).objectStore('b')); });
  const warte = r => new Promise((ok, nein) => { r.onsuccess = () => ok(r.result); r.onerror = () => nein(r.error); });
  const lade = url => new Promise((ok, nein) => { const i = new Image(); i.onload = () => ok(i); i.onerror = nein; i.src = url; });
  function bild(b) {
    if (!bilder.has(b.p)) {
      const e = { i: null };
      bilder.set(b.p, e);
      (async () => {
        if (b.m) e.i = await lade(b.m).catch(() => null);
        redraw();
        const blob = await lager('readonly').then(s => warte(s.get(b.p))).catch(() => null);
        if (blob) { const u = URL.createObjectURL(blob); e.i = await lade(u).catch(() => e.i); URL.revokeObjectURL(u); redraw(); }
      })();
    }
    return bilder.get(b.p).i;
  }
  const klein = (i, max) => { const w = i.naturalWidth, h = i.naturalHeight, z = Math.min(1, max / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * z)); c.height = Math.max(1, Math.round(h * z)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height); return c; };
  async function foto(datei, p) {
    const u = URL.createObjectURL(datei);
    let i;
    try { i = await lade(u); } catch { return toast('Dieses Bild lässt sich nicht öffnen', null); } finally { URL.revokeObjectURL(u); }
    if (!api.offen()) return;
    const id = tag(), gross = await new Promise(r => klein(i, 1600).toBlob(r, 'image/jpeg', .82));
    try { await warte((await lager('readwrite')).put(gross, id)); } catch { toast('Das Foto wird nur klein gesichert, der Speicher macht nicht mit', null); }
    if (!api.offen() || !api.root()) return;
    const w = 190 / k(), b = neu({ a: 'p', p: id, m: klein(i, 240).toDataURL('image/jpeg', .55), w, h: w * i.naturalHeight / i.naturalWidth }, p);
    const undo = note(b.undo);
    modus = ''; wahl([b.b.i]); done(); toast('Foto eingefügt', undo);
  }
  const datei = document.createElement('input');
  datei.type = 'file'; datei.accept = 'image/*'; datei.hidden = true;
  datei.addEventListener('change', () => { const f = datei.files[0]; datei.value = ''; if (f) foto(f); });
  document.body.append(datei);

  /* ---- Zeichnen ---- */
  const eckig = (l, t, w, h, r) => { g.beginPath(); g.roundRect(l, t, w, h, r); };
  function umriss(b) {
    const { l, t, w, h } = box(b);
    if (b.q === 'o') { g.beginPath(); g.ellipse(b.x, b.y, w / 2, h / 2, 0, 0, 7); }
    else if (b.q === 'd') { g.beginPath(); g.moveTo(b.x, t); g.lineTo(l + w, b.y); g.lineTo(b.x, t + h); g.lineTo(l, b.y); g.closePath(); }
    else eckig(l, t, w, h, Math.min(w, h, b.d * 40) * .14);
  }
  const mitte = (s, x, y, f, c, seite) => words(s.ls, x, y - (s.ls.length - 1) * f * .61, f, c, seite, 600, 1.22);
  function linie(b) {
    const e = enden(b);
    if (!e) return;
    const [x1, y1, x2, y2, cx, cy] = e, w = Math.atan2(y2 - cy, x2 - cx), L = Math.hypot(x2 - x1, y2 - y1), s = b.s ? Math.min(b.d * 6, L * .5) : 0;
    g.strokeStyle = g.fillStyle = TON[b.k] || TON[6]; g.lineWidth = b.d;
    g.beginPath(); g.moveTo(x1, y1); g.quadraticCurveTo(cx, cy, x2 - Math.cos(w) * s * .7, y2 - Math.sin(w) * s * .7); g.stroke();
    if (s) { g.beginPath(); g.moveTo(x2, y2); for (const d of [.46, -.46]) g.lineTo(x2 - Math.cos(w + d) * s, y2 - Math.sin(w + d) * s); g.closePath(); g.fill(); }
  }
  function male(ebene, v) {
    const z = k();
    for (const b of list()) {
      const unten = b.a === 'f' || b.a === 'l';
      if (unten !== (ebene === 'unten')) continue;
      const r = box(b), rl = b.a === 'l' ? b.d * 6 : b.w * .05, c = TON[b.k] || TON[6];
      if (r.l - rl > v.r || r.l + r.w + rl < v.l || r.t - rl > v.b || r.t + r.h + rl < v.t) continue;
      if (b.a === 'l') linie(b);
      else if (b.a === 'f') {
        umriss(b); g.globalAlpha = .2; g.fillStyle = c; g.fill(); g.globalAlpha = 1; g.strokeStyle = c; g.lineWidth = b.d; g.stroke();
        if (b.t) { const e = b.q === 'd' ? .5 : b.q === 'o' ? .7 : .86, s = satz(b.t, b.w * e, b.h * e, Math.min(b.d * 9, b.w * .3)); if (s.f * z > 3) mitte(s, b.x, b.y, s.f, '#f6f3f9', 'center'); }
      } else if (b.a === 'z') {
        eckig(r.l + b.w * .012, r.t + b.w * .025, b.w, b.h, b.w * .05); g.fillStyle = '#0006'; g.fill();
        eckig(r.l, r.t, b.w, b.h, b.w * .05); g.fillStyle = c; g.fill();
        if (b.t) { const e = b.w * .09, s = satz(b.t, b.w - 2 * e, b.h - 2 * e, b.w * .125); if (s.f * z > 3) words(s.ls, r.l + e, r.t + e + s.f * .6, s.f, dunkel, 'left', 600, 1.22); }
      } else if (b.a === 't') { if (b.f * z > 3) words(zeilen(b.t || 'Text', b.w / b.f), r.l, r.t + b.f * .62, b.f, b.t ? c : '#a8a1b1', 'left', 600, 1.25); }
      else {
        const i = bild(b);
        g.save(); eckig(r.l, r.t, b.w, b.h, b.w * .04); g.clip();
        if (i) g.drawImage(i, r.l, r.t, b.w, b.h); else { g.fillStyle = '#2a2631'; g.fillRect(r.l, r.t, b.w, b.h); }
        g.restore();
      }
    }
  }
  // Was die Auswahl gerade umschließt
  const teil = id => by(id) || node(id);
  const rahmen = id => { const b = by(id); if (b) return box(b); const G = geo(id); return G && { l: G.x - G.w / 2, t: G.y - G.h / 2, w: G.w, h: G.h }; };
  const huelle = l => { const r = l.map(rahmen).filter(Boolean); if (!r.length) return null; const a = Math.min(...r.map(b => b.l)), t = Math.min(...r.map(b => b.t)); return { l: a, t, w: Math.max(...r.map(b => b.l + b.w)) - a, h: Math.max(...r.map(b => b.t + b.h)) - t }; };
  const einzeln = () => ids.length === 1 && modus !== 'lasso' ? by(ids[0]) : null;
  function griffe() {
    const b = einzeln();
    if (!b || b.l) return [];
    if (b.a === 'l') { const e = enden(b); return e ? [[e[0], e[1], 'u'], [e[2], e[3], 'v']] : []; }
    const r = box(b);
    return [[r.l, r.t, 0], [r.l + r.w, r.t, 1], [r.l + r.w, r.t + r.h, 2], [r.l, r.t + r.h, 3]];
  }
  function marken() {
    const z = k(), blau = '#8cc8ff';
    for (const id of ids) {
      const b = by(id), r = rahmen(id);
      if (!r || b?.a === 'l') continue;
      const m = 3 / z;
      g.strokeStyle = blau; g.lineWidth = 2 / z; if (b?.l) g.setLineDash([6 / z, 5 / z]);
      if (b) { g.strokeRect(r.l - m, r.t - m, r.w + 2 * m, r.h + 2 * m); } else { g.beginPath(); g.ellipse(r.l + r.w / 2, r.t + r.h / 2, r.w / 2 + m, r.h / 2 + m, 0, 0, 7); g.stroke(); }
      g.setLineDash([]);
    }
    for (const [x, y] of griffe()) { g.beginPath(); g.arc(x, y, 7 / z, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = blau; g.lineWidth = 2.5 / z; g.stroke(); }
    if (von) { const r = rahmen(von); if (r) { g.strokeStyle = '#ff9a66'; g.lineWidth = 2.5 / z; g.setLineDash([7 / z, 6 / z]); g.strokeRect(r.l - 5 / z, r.t - 5 / z, r.w + 10 / z, r.h + 10 / z); g.setLineDash([]); } }
    g.strokeStyle = '#ffb14a'; g.lineWidth = 1.2 / z;
    for (const [x1, y1, x2, y2] of hilfe) { g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); }
    if (werk?.ziel) { const r = rahmen(werk.ziel); if (r) { g.lineWidth = 3 / z; g.strokeRect(r.l - 4 / z, r.t - 4 / z, r.w + 8 / z, r.h + 8 / z); } }
    if (lasso) { g.beginPath(); lasso.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fillStyle = '#8cc8ff22'; g.fill(); g.strokeStyle = blau; g.lineWidth = 2 / z; g.setLineDash([6 / z, 5 / z]); g.stroke(); g.setLineDash([]); }
  }

  /* ---- Treffen ---- */
  const drin = (r, x, y, m) => x >= r.l - m && x <= r.l + r.w + m && y >= r.t - m && y <= r.t + r.h + m;
  const naehe = (e, x, y) => { let m = Infinity, p = [e[0], e[1]]; for (let i = 1; i <= 10; i++) { const q = auf(e, i / 10); m = Math.min(m, strecke([...p, ...q], x, y)); p = q; } return m; };
  function strecke(e, x, y) { const dx = e[2] - e[0], dy = e[3] - e[1], t = Math.max(0, Math.min(1, ((x - e[0]) * dx + (y - e[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(x - e[0] - dx * t, y - e[1] - dy * t); }
  // o: was mindmap.js dort gefunden hat. Zettel, Text und Fotos liegen über den Blasen, Formen und Linien darunter
  function treffer(p, o) {
    const [x, y] = api.world(p), z = k(), m = 4 / z, l = [...list()].reverse();
    const b = l.find(b => 'ztp'.includes(b.a) && drin(box(b), x, y, m));
    if (b || o) return b || null;
    return l.find(b => { if (b.a !== 'l') return false; const e = enden(b); return e && naehe(e, x, y) < 13 / z; })
      || l.find(b => {
        if (b.a !== 'f' || !drin(box(b), x, y, m)) return false;
        if (!b.l) return b.q !== 'o' || Math.hypot((x - b.x) / b.w, (y - b.y) / b.h) < .5 + m / b.w;
        return !drin(box(b), x, y, -14 / z); // gesperrte Rahmen nur am Rand, innen soll man arbeiten können
      }) || null;
  }
  // Was schon markiert ist, lässt sich überall anfassen, auch wo eine Blase darin liegt
  function greifbar(p) { const [x, y] = api.world(p); return ids.map(by).find(b => b && !b.l && b.a !== 'l' && drin(box(b), x, y, 4 / k())) || null; }
  function kennung(p) { const o = api.hit(p), b = treffer(p, o); return b ? b.a === 'l' ? null : b.i : o ? o.n === api.root() ? '*' : o.n.i : null; }

  /* ---- Auswählen und Bewegen ---- */
  function wahl(l) { ids = l; farbe = mehr = false; api.ohne(); api.bars(); redraw(); }
  const leer = () => { ids = []; farbe = mehr = false; von = null; };
  // Zieht man einen Bereich, kommen seine Themen von selbst mit
  const oben = () => ids.filter(id => { const o = !by(id) && node(id); return !(o && o.up && ids.includes(o.up.i)); });
  function versetze(t, x0, y0, dx, dy) {
    if (t.a === 'l') { for (const e of ['u', 'v']) if (Array.isArray(t[e])) t[e] = [x0[e][0] + dx, x0[e][1] + dy]; return; }
    const n = t.a ? t : t.n; n.x = x0 + dx; n.y = y0 + dy;
  }
  const lage = () => oben().map(teil).filter(t => t && !t.l && t.kind !== 'mid' && t.kind !== 'row').map(t => t.a === 'l' ? [t, { u: t.u, v: t.v }, 0] : [t, t.a ? t.x : t.n.x, t.a ? t.y : t.n.y]);
  function greife(p) { // Auswahl ziehen
    const l = lage();
    if (!l.length) return false;
    werk = { art: 'zug', von: api.world(p), l, r: huelle(ids), undo: snap(), andere: andere() };
    return true;
  }
  // Kanten und Mitten der anderen Dinge, an denen es einrastet
  function andere() {
    const z = k(), [W, H] = api.size(), c = api.cam(), v = { l: -c.x / z, t: -c.y / z, w: W / z, h: H / z }, r = [];
    for (const b of list()) if (b.a !== 'l' && !ids.includes(b.i)) r.push(box(b));
    for (const o of api.sheet()) if (!ids.includes(o.n === api.root() ? '*' : o.n.i) && !(o.up && ids.includes(o.up.i))) { const c = api.circ(o); r.push({ l: c.x - c.R, t: c.y - c.R, w: 2 * c.R, h: 2 * c.R }); }
    return r.filter(b => b.l < v.l + v.w && b.l + b.w > v.l && b.t < v.t + v.h && b.t + b.h > v.t);
  }
  function rasten(r, kx = [0, .5, 1], ky = [0, .5, 1]) {
    const z = k(), nah = 6 / z, best = { x: null, y: null };
    for (const o of werk.andere) for (const [a, l, w, ks] of [['x', 'l', 'w', kx], ['y', 't', 'h', ky]]) for (const i of ks) for (const j of [0, .5, 1]) {
      const d = o[l] + o[w] * j - r[l] - r[w] * i;
      if (Math.abs(d) < nah && (!best[a] || Math.abs(d) < Math.abs(best[a].d) - 1e-9)) best[a] = { d, v: o[l] + o[w] * j, o };
    }
    hilfe = [];
    const dx = best.x?.d || 0, dy = best.y?.d || 0, l = r.l + dx, t = r.t + dy;
    if (best.x) { const { o, v } = best.x; hilfe.push([v, Math.min(o.t, t), v, Math.max(o.t + o.h, t + r.h)]); }
    if (best.y) { const { o, v } = best.y; hilfe.push([Math.min(o.l, l), v, Math.max(o.l + o.w, l + r.w), v]); }
    return [dx, dy];
  }

  function runter(p) { // true: gehört dem Brett
    if (modus === 'lasso') {
      const id = kennung(p);
      if (id && ids.includes(id)) { werk = { art: 'warte', p }; return true; }
      lasso = [api.world(p)]; werk = { art: 'lasso' };
      return true;
    }
    if (von) return false;
    const [x, y] = api.world(p), z = k(), b = einzeln();
    let g0 = null, nah = 22 / z;
    for (const q of griffe()) { const d = Math.hypot(q[0] - x, q[1] - y); if (d < nah) { nah = d; g0 = q; } }
    if (!g0) return false;
    if (b.a !== 'l' && nah > 11 / z && Math.abs(x - b.x) < b.w * .34 && Math.abs(y - b.y) < b.h * .34) return false; // sehr kleine Dinge bleiben beweglich
    werk = b.a === 'l' ? { art: 'ende', b, e: g0[2], undo: snap() } : { art: 'groesse', b, e: g0[2], alt: { ...b }, dx: g0[0] - x, dy: g0[1] - y, undo: snap(), andere: andere() };
    return true;
  }
  function zieh(p) {
    const [x, y] = api.world(p), w = werk, z = k();
    if (!w) return;
    if (w.art === 'warte') { if (Math.hypot(p[0] - w.p[0], p[1] - w.p[1]) < 7 || !greife(w.p)) return; return zieh(p); }
    w.weg = true;
    if (w.art === 'lasso') { const q = lasso.at(-1); if (Math.hypot(x - q[0], y - q[1]) * z > 3) lasso.push([x, y]); }
    else if (w.art === 'zug') {
      let dx = x - w.von[0], dy = y - w.von[1];
      if (w.r) { const [ax, ay] = rasten({ ...w.r, l: w.r.l + dx, t: w.r.t + dy }); dx += ax; dy += ay; }
      for (const [t, x0, y0] of w.l) versetze(t, x0, y0, dx, dy);
      if (w.l.some(([t]) => !t.a)) api.build();
    } else if (w.art === 'ende') {
      const id = kennung(p), fremd = id && id !== w.b[w.e === 'u' ? 'v' : 'u'] ? id : null;
      w.ziel = fremd; w.b[w.e] = fremd || [x, y];
    } else if (w.art === 'groesse') {
      const { b, alt, e } = w, r = box(alt), rechts = e === 1 || e === 2, unten = e > 1, fx = rechts ? r.l : r.l + r.w, fy = unten ? r.t : r.t + r.h, min = 26 / z;
      let px = x + w.dx, py = y + w.dy;
      const frei = b.a === 'z' || b.a === 'f';
      if (frei) { const [ax, ay] = rasten({ l: Math.min(px, fx), t: Math.min(py, fy), w: Math.abs(px - fx), h: Math.abs(py - fy) }, [rechts ? 1 : 0], [unten ? 1 : 0]); px += ax; py += ay; }
      let W = Math.max(min, (px - fx) * (rechts ? 1 : -1)), H = Math.max(min, (py - fy) * (unten ? 1 : -1));
      if (!frei) { const s = Math.max(W / alt.w, H / alt.h, min / Math.min(alt.w, alt.h)); W = alt.w * s; H = alt.h * s; if (b.a === 't') b.f = alt.f * s; }
      b.w = W; b.h = H; b.x = fx + W / 2 * (rechts ? 1 : -1); b.y = fy + H / 2 * (unten ? 1 : -1);
    }
    redraw();
  }
  const innen = (x, y) => { let d = false; for (let i = 0, j = lasso.length - 1; i < lasso.length; j = i++) { const [a, b] = lasso[i], [c, e] = lasso[j]; if (b > y !== e > y && x < (c - a) * (y - b) / (e - b) + a) d = !d; } return d; };
  function hoch(ok) {
    const w = werk; werk = null; hilfe = []; lauf++;
    if (!w) return;
    if (w.art === 'lasso') {
      if (ok && w.weg && lasso.length > 2) {
        const l = list().filter(b => { const r = box(b); return innen(r.l + r.w / 2, r.t + r.h / 2); }).map(b => b.i);
        for (const o of api.sheet()) if (o.kind !== 'mid' && innen(o.x, o.y)) l.push(o.n.i);
        ids = [...new Set([...ids, ...l])];
        if (!l.length) toast('Da liegt nichts. Umfahre die Mitte der Dinge', null);
      }
      lasso = null; api.bars(); return redraw();
    }
    if (w.art === 'warte') return;
    if (!ok) return w.undo();
    if (!w.weg) return redraw();
    if (w.art === 'groesse') mass(w.b);
    note(w.undo); done();
  }

  /* ---- Anlegen ---- */
  function neu(b, p) {
    let q = p && api.world(p);
    // Passt es nirgends hin, lieber etwas kleiner als auf anderem
    if (!q) for (const s of b.a === 't' ? [1] : [1, .75, .55]) if (q = platz(b.w * s, b.h * s)) { b.w *= s; b.h *= s; break; }
    const undo = snap(), [x, y] = q || notfall(), e = { i: tag(), a: b.a, x, y, ...b };
    (api.root().b ||= []).push(e);
    return { b: e, undo };
  }
  // Eine freie Stelle im Bild, möglichst oben, damit die Tastatur sie nicht verdeckt
  function platz(w, h) {
    const [W, H] = api.size(), z = k(), alle = ids; ids = []; const da = andere(); ids = alle;
    let best = null;
    for (let py = h * z / 2 + 12; py < H - h * z / 2 - 8; py += 14) for (let px = w * z / 2 + 12; px <= W - w * z / 2 - 12 + .1; px += Math.max(8, (W - w * z - 24) / 16)) {
      const [x, y] = api.world([px, py]), m = 6 / z;
      if (da.some(r => x - w / 2 - m < r.l + r.w && x + w / 2 + m > r.l && y - h / 2 - m < r.t + r.h && y + h / 2 + m > r.t)) continue;
      const d = Math.hypot(px - W / 2, py - H * .3); if (!best || d < best.d) best = { d, p: [x, y] };
    }
    return best?.p;
  }
  function notfall() {
    const [W, H] = api.size(), z = k(), [x, y] = api.world([W / 2, H * .34]);
    let n = 0; while (list().some(o => o.a !== 'l' && Math.hypot(o.x - x - n / z, o.y - y - n / z) < 8 / z) && n < 200) n += 18;
    return [x + n / z, y + n / z];
  }
  function lege(art) {
    const z = k();
    if (art === 'p') return datei.click();
    if (art === 'l' || art === 's') {
      const [W, H] = api.size(), undo = snap(), [x, y] = api.world([W / 2, H * .4]), b = { i: tag(), a: 'l', u: [x - 60 / z, y + 30 / z], v: [x + 60 / z, y - 30 / z], k: 6, d: 3 / z, ...(art === 'l' ? { s: 1 } : {}) };
      (api.root().b ||= []).push(b); note(undo); modus = ''; wahl([b.i]); done();
      return toast('Zieh ein Ende auf eine Blase oder einen Zettel, dann hängt es daran', null);
    }
    const { b, undo } = neu(art === 'z' ? { a: 'z', w: 140 / z, h: 140 / z, t: '', k: 0 } : art === 't' ? { a: 't', w: 220 / z, h: 25 / z, f: 20 / z, t: '', k: 6 } : { a: 'f', q: art, w: (art === 'o' ? 130 : 170) / z, h: (art === 'r' ? 110 : 130) / z, t: '', k: 3, d: 2.5 / z });
    modus = ''; note(undo); wahl([b.i]);
    if (art === 'z' || art === 't') { done(); api.schreib(b, true); } else done();
  }
  function textEnde(b, t, alt) {
    b = by(b);
    if (!b) return;
    t = t.replace(/\s+$/, '').slice(0, 1000);
    if (b.a === 't' && !t) { api.root().b = list().filter(o => o !== b); ids = []; }
    else { b.t = t; mass(b); }
    if (t !== alt) done();
  }
  const verbinde = ziel => {
    const undo = snap(), b = { i: tag(), a: 'l', u: von, v: ziel, k: 6, d: 2.6 / k(), s: 1 };
    // Beide Enden an Dingen: Strich passend zur kleineren Größe, damit er auch später stimmt
    (api.root().b ||= []).push(b); von = null; note(undo); wahl([b.i]); done();
  };
  function tipp(p, doppelt, o) { // true: erledigt
    if (von) { const id = kennung(p); if (id === von) { von = null; api.bars(); redraw(); } else verbinde(id || api.world(p)); return true; }
    if (modus === 'lasso') { const id = kennung(p) ?? treffer(p, api.hit(p))?.i; if (!id || id === '*') ids = []; else ids = ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]; api.bars(); redraw(); return true; }
    const b = treffer(p, o);
    if (!b) { if (ids.length) leer(); return false; }
    if (doppelt && 'ztf'.includes(b.a) && !b.l) { wahl([b.i]); api.schreib(b); return true; }
    wahl([b.i]);
    if (doppelt && b.a === 'p') api.hin(b); // Foto groß ansehen
    return true;
  }

  /* ---- Leiste ---- */
  const P = {
    z: ['Zettel', '<path d="M5 4h14v10l-5 6H5zM19 14h-5v6"/>'], t: ['Text', '<path d="M5 7V5h14v2M12 5v14M9 19h6"/>'], r: ['Rechteck', '<rect x="4" y="6" width="16" height="12" rx="2"/>'], o: ['Kreis', '<circle cx="12" cy="12" r="8"/>'],
    d: ['Raute', '<path d="m12 3 9 9-9 9-9-9z"/>'], l: ['Pfeil', '<path d="M5 19 19 5M10 5h9v9"/>'], s: ['Linie', '<path d="M5 19 19 5"/>'], p: ['Foto', '<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="9" cy="10" r="1.500"/><path d="m4 17 5-4 3 2 4-4 5 5"/>'],
    text: ['Text', '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>'], farbe: ['Farbe', '<path d="M12 4s6 6.500 6 10.500a6 6 0 0 1-12 0C6 10.500 12 4 12 4z"/>'], pfeil: ['Pfeil', '<path d="M5 19 19 5M10 5h9v9"/>'], kopie: ['Kopie', '<rect x="8" y="8" width="12" height="12" rx="3"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>'],
    ebene: ['Ebene', '<path d="m12 4 9 5-9 5-9-5zM3 14l9 5 9-5"/>'], sperre: ['Sperren', '<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'], frei: ['Lösen', '<rect x="5" y="11" width="14" height="9" rx="2.500"/><path d="M8 11V8a4 4 0 0 1 7.500-2"/>'],
    spitze: ['Spitze', '<path d="M4 12h16M14 6l6 6-6 6"/>'], reihe: ['Ausrichten', '<path d="M12 3v18M5 7h14v3H5zM8 14h8v3H8z"/>'], weg: ['Löschen', '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'], mehr: ['Mehr', '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>'], planer: ['In Planer', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'], blase: ['Zur Blase', '<circle cx="12" cy="12" r="8.500"/><path d="M12 8.500v7M8.500 12h7"/>'],
    zu: ['Fertig', '<path d="m5 12.500 4.500 4.500L19 7.500"/>'], auf: ['Zurück', '<path d="m14 6-6 6 6 6"/>'],
  };
  const kn = (a, more = '') => `<button data-b="${a}"${more}>${I(P[a][1])}${P[a][0]}</button>`;
  function leiste() { // null: mindmap.js zeigt seine eigene
    ids = ids.filter(teil);
    if (von) return `<p>Tippe auf das Ziel des Pfeils</p>${kn('auf')}`;
    if (modus === 'neu') return ['z', 't', 'p', 'l', 'r', 'o', 'd', 's'].map(a => kn(a)).join('') + kn('auf');
    if (farbe && ids.length) return TON.map((c, i) => `<button class="tup" data-ton="${i}" style="--c:${c}" aria-label="${NAME[i]}" aria-pressed="${ids.map(by).some(b => b && b.k === i)}"></button>`).join('') + kn('zu');
    if (modus === 'lasso') return (ids.length ? (ids.some(by) ? kn('farbe') + kn('kopie') : '') + (ids.length > 1 ? kn('reihe') : '') + kn('weg') : '<p>Umfahre mit dem Finger oder tippe an, was du auswählen willst</p>') + kn('zu');
    const b = einzeln();
    if (!b) return null;
    if (b.l) return `<p>Gesperrt</p>${kn('frei')}`;
    if (mehr) return ('zt'.includes(b.a) && b.t ? kn('planer') + kn('blase') : '') + kn('ebene') + kn('sperre') + kn('auf');
    return (b.a === 'z' || b.a === 't' || b.a === 'f' ? kn('text') : '') + (b.a === 'p' ? '' : kn('farbe')) + (b.a === 'l' ? kn('spitze', ` aria-pressed="${!!b.s}"`) : kn('pfeil')) + kn('kopie') + kn('weg') + (b.a === 'l' ? '' : kn('mehr'));
  }
  function tun(a) {
    const b = einzeln();
    if (modus === 'neu' && a !== 'auf' && P[a]) return lege(a);
    if (a === 'auf') { von = null; modus = ''; mehr = false; }
    else if (a === 'mehr') mehr = true;
    else if (a === 'planer' && b) {
      const [erst, ...rest] = b.t.split('\n').map(t => t.trim()).filter(Boolean), { undo } = window.eintrag.anlegen({ text: erst.slice(0, 200), date: null, time: '', todo: true, notiz: rest.join('\n') });
      mehr = false; window.planer.render(); api.bars();
      return toast('Steht als To-do in deinem Planer', undo);
    } else if (a === 'blase' && b) {
      const undo = snap(), n = api.zurBlase(b, b.t), r = api.root();
      if (!n) return toast('Das Blatt ist voll', null);
      r.b = r.b.filter(o => o !== b);
      for (const o of r.b) for (const e of ['u', 'v']) if (o[e] === b.i) o[e] = n.i;
      ids = []; mehr = false; api.build(); note(undo); done();
      return toast('Jetzt eine Blase', null);
    }
    else if (a === 'zu') { if (farbe) farbe = false; else { modus = ''; ids = []; } }
    else if (a === 'farbe') farbe = true;
    else if (a === 'text' && b) return api.schreib(b);
    else if (a === 'pfeil' && b) von = b.i;
    else if (a === 'spitze' && b) { note(snap()); if (b.s) delete b.s; else b.s = 1; return done(); }
    else if ((a === 'sperre' || a === 'frei') && b) { mehr = false; note(snap()); if (b.l) delete b.l; else b.l = 1; done(); return toast(b.l ? 'Gesperrt, bleibt jetzt liegen' : 'Wieder beweglich', null); }
    else if (a === 'ebene' && b) { mehr = false; note(snap()); const l = api.root().b, vorn = l.at(-1) !== b; l.splice(l.indexOf(b), 1); if (vorn) l.push(b); else l.unshift(b); done(); return toast(vorn ? 'Nach vorn geholt' : 'Nach hinten gelegt', null); }
    else if (a === 'kopie') {
      note(snap());
      const um = new Map(), d = 22 / k(), l = ids.map(by).filter(Boolean);
      for (const o of l) um.set(o.i, tag());
      const wohin = e => typeof e === 'string' ? um.get(e) || e : [e[0] + d, e[1] + d];
      api.root().b.push(...l.map(o => { const n = { ...o, i: um.get(o.i) }; delete n.l; if (n.a === 'l') { n.u = wohin(o.u); n.v = wohin(o.v); } else { n.x += d; n.y += d; } return n; }));
      ids = [...um.values()];
      return done();
    } else if (a === 'reihe') {
      const l = lage().filter(([t]) => t.a !== 'l').map(([t, x, y]) => ({ t, x, y, r: rahmen(t.a ? t.i : t.n.i) }));
      if (l.length < 2) return;
      note(snap());
      const breit = q => Math.max(...l.map(o => o.r[q] + o.r[q === 'l' ? 'w' : 'h'] / 2)) - Math.min(...l.map(o => o.r[q] + o.r[q === 'l' ? 'w' : 'h'] / 2)), [p, s, q, c] = breit('l') >= breit('t') ? ['l', 'w', 't', 'h'] : ['t', 'h', 'l', 'w'];
      l.sort((a, b) => a.r[p] + a.r[s] / 2 - b.r[p] - b.r[s] / 2);
      const summe = l.reduce((n, o) => n + o.r[s], 0), platz = l.at(-1).r[p] + l.at(-1).r[s] - l[0].r[p], lu = Math.max(14 / k(), (platz - summe) / (l.length - 1)), linie = l.reduce((n, o) => n + o.r[q] + o.r[c] / 2, 0) / l.length;
      let v = l[0].r[p];
      for (const o of l) { const d1 = v - o.r[p], d2 = linie - o.r[q] - o.r[c] / 2; versetze(o.t, o.x, o.y, p === 'l' ? d1 : d2, p === 'l' ? d2 : d1); v += o.r[s] + lu; }
      return done();
    } else if (a === 'weg') {
      const undo = note(snap()), n = ids.length, weg = new Set(ids), r = api.root();
      if (r.b) r.b = r.b.filter(o => !weg.has(o.i));
      for (const id of oben()) { const o = !by(id) && node(id); if (o && o.n !== r) { const l = api.listOf(o.n); if (l?.includes(o.n)) l.splice(l.indexOf(o.n), 1); } }
      ids = []; done();
      return toast(n === 1 ? 'Gelöscht' : `${n} Dinge gelöscht`, undo);
    }
    api.bars(); redraw();
  }
  function ton(i) { note(snap()); for (const id of ids) { const b = by(id); if (b && !b.l && b.a !== 'p') b.k = i; } farbe = modus === 'lasso'; done(); }
  // Pfeile, deren Ziel es nicht mehr gibt, verschwinden mit. Nur bei eigenen Änderungen, nie beim Abgleich
  function putzen() {
    const r = api.root(); lauf++; stand = null;
    if (!r?.b?.some(b => b.a === 'l')) return;
    const da = new Set(['*', ...r.b.filter(b => b.a !== 'l').map(b => b.i)]); (function f(n) { for (const x of [...n.c, ...(n.z || [])]) { da.add(x.i); f(x); } })(r);
    const l = r.b.filter(b => b.a !== 'l' || [b.u, b.v].every(e => typeof e !== 'string' || da.has(e)));
    if (l.length !== r.b.length) r.b = l;
  }

  /* ---- Einfügen und Tasten am Rechner und iPad ---- */
  const tippt = e => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName);
  document.addEventListener('paste', e => {
    if (!api.offen() || tippt(e) || !api.root()) return;
    const f = [...e.clipboardData?.files || []].find(f => f.type.startsWith('image/')), t = e.clipboardData?.getData('text/plain').trim();
    if (!f && !t) return;
    e.preventDefault();
    if (f) return foto(f);
    const z = k(), { b, undo } = neu({ a: 'z', w: 150 / z, h: 150 / z, t: t.slice(0, 1000), k: 0 });
    note(undo); wahl([b.i]); done();
  });
  area.addEventListener('dragover', e => e.preventDefault());
  area.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].find(f => f.type.startsWith('image/')); if (f) foto(f, api.local(e)); });
  function taste(e) {
    if (tippt(e)) return false;
    if (e.key === 'Escape' && (von || modus || ids.length)) { if (von) von = null; else if (ids.length) ids = []; else modus = ''; farbe = false; api.bars(); redraw(); return true; }
    if ((e.key === 'Delete' || e.key === 'Backspace') && ids.length && !einzeln()?.l) { tun('weg'); return true; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && ids.some(by)) { tun('kopie'); return true; }
    return false;
  }

  // Fotos, die seit 30 Tagen auf keinem Blatt mehr liegen, geben ihren Platz frei
  async function aufraeumen() {
    const MERK = 'planer:fotos-weg', da = new Set(list().filter(b => b.a === 'p').map(b => b.p)); let alt = {};
    try { alt = JSON.parse(localStorage.getItem(MERK)) || {}; } catch { /* egal */ }
    try {
      const neu = {}, t = Date.now();
      for (const id of await warte((await lager('readonly')).getAllKeys())) if (!da.has(id)) { if (alt[id] && t - alt[id] > 30 * 864e5) await warte((await lager('readwrite')).delete(id)); else neu[id] = alt[id] || t; }
      if (Object.keys(neu).length) localStorage.setItem(MERK, JSON.stringify(neu)); else localStorage.removeItem(MERK);
    } catch { /* kein Speicher, nichts aufzuräumen */ }
  }

  return {
    aufraeumen, gut, male, marken, treffer, greifbar, runter, zieh, hoch, greife, tipp, leiste, tun, ton, putzen, taste, box, textEnde, list,
    offen: () => modus === 'neu', lasso: () => modus === 'lasso', bindet: () => !!von,
    waehle: wahl, leer, hat: id => ids.includes(id), wahl: () => ids,
    zeige: m => { leer(); modus = m; api.ohne(); api.bars(); redraw(); },
    pfeil: id => { ids = []; modus = ''; von = id; api.ohne(); api.bars(); redraw(); },
    vorschau: (id, t) => { const b = by(id); if (b) { b.t = t; mass(b); redraw(); } },
    ende: () => { leer(); modus = ''; werk = lasso = null; hilfe = []; },
    abbruch: () => hoch(false), laeuft: () => !!werk, art: b => ART[b.a], farbeVon: b => TON[b.k] || TON[6],
  };
};
