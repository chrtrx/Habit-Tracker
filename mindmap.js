// Gedankenraum: Übersicht als Karte im Tab „Ziele“, dazu eine große Fläche zum Schieben, Zoomen, Aufklappen und Umhängen.
// Inhalte liegen nur auf dem Gerät. Das Repo ist öffentlich, hier gehören keine privaten Punkte hinein.
(() => {
  const KEY = 'np:mindmap'; // „np:“, damit die Karte mit ins Backup kommt
  const MAX = 800, LEN = 200;
  const { S, saveItem, delItem: del, render, toast } = window.planer;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const node = t => ({ t: String(t).trim().slice(0, LEN), c: [] });
  const valid = n => n && typeof n.t === 'string' && Array.isArray(n.c) && n.c.every(valid);
  let root = (() => { try { const r = JSON.parse(localStorage.getItem(KEY)); return valid(r) ? r : null; } catch { return null; } })();
  let paste = false;

  const save = () => { try { root ? localStorage.setItem(KEY, JSON.stringify(root)) : localStorage.removeItem(KEY); } catch { alert('Der Speicher ist voll, die Änderung wurde nicht gesichert.'); } };
  const count = n => n.c.reduce((s, x) => s + 1 + count(x), 0);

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
  const print = (n, d = 0) => '  '.repeat(d) + (d > 2 ? '- ' : '') + (n.d ? '[x] ' : '') + n.t + '\n' + n.c.map(x => print(x, d + 1)).join('');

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
    return `<div class="mm${n > 6 ? ' eng' : ''}"><svg viewBox="0 0 360 430" aria-hidden="true">${pos.map(([x, y, a], i) => `<path style="stroke:${color(i)}" d="M${X} ${Y}Q${(X + (x - X) * .5 - 22 * Math.sin(a)).toFixed(1)} ${(Y + (y - Y) * .5 + 22 * Math.cos(a)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>`).join('')}</svg>
      <button class="mid" data-do="open"><span>${esc(split(root.t)[1])}</span><small>${state(root)}</small></button>
      ${root.c.map((c, i) => `<button class="nd" data-go="${i}" style="--c:${color(i)};left:${pc(pos[i][0], 360)};top:${pc(pos[i][1], 430)}">${icon(c.t)}<span>${esc(split(c.t)[1])}</span><small>${state(c)}</small></button>`).join('')}</div>`;
  }
  const areas = () => `<ul>${root.c.map((c, i) => `<li><button class="tx" data-go="${i}">${esc(c.t)}<small>${state(c)}</small></button></li>`).join('')}</ul>`;

  function draw() {
    const top = `<div class="hd"><h2>Gedankenraum</h2>${root ? `<small>${plural(count(root), 'Eintrag', 'Einträge')}</small>` : ''}</div>`;
    if (paste || !root) {
      el.innerHTML = top + `<p class="mute">${root ? 'Der eingefügte Text ersetzt deine jetzige Karte.' : 'Sammle hier, was dich beschäftigt: Bereiche, Themen und Stichpunkte.'}</p>
        ${root ? '' : '<button class="los clip" data-do="neu">Neue Mindmap beginnen</button>'}<button class="los clip" data-do="clip">Aus Zwischenablage übernehmen</button><p class="mute" id="mmHint" role="status"></p>
        <form data-f="paste"><textarea rows="7" aria-label="Themen als Text" placeholder="Ich&#10;  Sport&#10;    Training&#10;      - Plan für Januar"></textarea><p class="mute">Eine Zeile pro Punkt. Einrücken mit zwei Leerzeichen macht daraus einen Unterpunkt.</p>
        <div class="acts"><button class="add">Übernehmen</button>${root ? '<button type="button" class="pill" data-do="cancel">Abbrechen</button>' : ''}</div></form>`;
      return;
    }
    el.innerHTML = top + (root.c.length > 8 ? areas() : map()) + `<button class="los clip" data-do="open">Mindmap öffnen</button>
      <div class="acts"><button class="pill" data-do="copy">Als Text kopieren</button><button class="pill" data-do="paste">Text einfügen</button></div>`;
  }

  /* ---- Große Fläche ---- */
  const I = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ACT = {
    kid: ['Darunter', '<path d="M5 4v7a3 3 0 0 0 3 3h4M17 10v8M13 14h8"/>'], sib: ['Daneben', '<path d="M4 7h16M12 12v8M8 16h8"/>'], tick: ['Erledigt', '<path d="m5 12.5 4.5 4.5L19 7.5"/>'],
    ren: ['Name', '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>'], todo: ['Heute', '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'], del: ['Löschen', '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>'],
  };
  const all = document.createElement('div');
  all.id = 'mmAll';
  all.hidden = true;
  all.setAttribute('role', 'dialog');
  all.setAttribute('aria-modal', 'true');
  all.setAttribute('aria-label', 'Gedankenraum');
  all.innerHTML = `<div class="mb"><button data-a="zu">Fertig</button><input type="search" autocomplete="off" enterkeyhint="search" placeholder="Suchen" aria-label="Im Gedankenraum suchen"><button data-a="fit" aria-label="Alles zeigen">${I('<path d="M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5"/>')}</button></div>
    <form class="mb me" hidden><input maxlength="${LEN}" autocomplete="off" enterkeyhint="done"><button type="submit" class="add">OK</button><button type="button" data-a="ende">Fertig</button></form>
    <div class="mf"><div class="mw"><svg class="ml" aria-hidden="true"></svg></div></div><div class="mh" hidden></div><div class="mt" role="toolbar" aria-label="Aktionen"></div>`;
  document.body.append(all);
  const [bar, form, area, found, tools] = ['.mb', '.me', '.mf', '.mh', '.mt'].map(q => all.querySelector(q)), world = all.querySelector('.mw'), wires = all.querySelector('.ml'), seek = bar.querySelector('input'), field = form.querySelector('input');
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  const GX = [30, 24, 22], GY = [16, 8, 6]; // Abstände je Ebene
  let open = new WeakSet(), els = new Map(), vis = new Map(), sel = null, edit = null, cam = { x: 0, y: 0, k: 1 }, run = 0, size = { w: 1, h: 1 };
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const shut = n => n.c.length && !open.has(n);

  const put = () => { world.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.k})`; };
  // Ein Rest der Karte bleibt immer im Bild
  const hold = () => { const W = area.clientWidth, H = area.clientHeight; cam.x = clamp(cam.x, 90 - size.w * cam.k, W - 90); cam.y = clamp(cam.y, 90 - size.h * cam.k, H - 90); };

  function paintNode(o) {
    const { n, d } = o, b = els.get(n), [e, name] = split(n.t);
    const cls = `mp m${Math.min(d, 3)}${n === sel ? ' an' : ''}${n.d ? ' done' : ''}`, h = `${e ? `<i aria-hidden="true">${e}</i>` : ''}<span>${esc(name)}</span>${shut(n) ? `<em>${n.c.length}</em>` : ''}`;
    if (b.className !== cls) b.className = cls;
    if (b.h !== h) b.innerHTML = b.h = h;
    b.style.setProperty('--c', color(o.top));
    if (n.c.length) b.setAttribute('aria-expanded', String(open.has(n))); else b.removeAttribute('aria-expanded');
    b.setAttribute('aria-pressed', String(n === sel));
  }

  // Sichtbare Punkte sammeln, messen, als Baum nach rechts setzen und weich dorthin bewegen
  function arrange(aim, jump) {
    const before = vis;
    vis = new Map();
    const walk = (n, d, p, top) => { const o = { n, d, p, top, kids: [] }; vis.set(n, o); if (open.has(n)) o.kids = n.c.map((c, i) => walk(c, d + 1, o, d ? top : i)); return o; };
    const first = walk(root, 0, null, 0);
    for (const [n, b] of els) if (!vis.has(n)) { b.remove(); els.delete(n); }
    for (const o of vis.values()) {
      if (!els.has(o.n)) { const b = document.createElement('button'); b.node = o.n; els.set(o.n, b); world.append(b); o.neu = true; }
      paintNode(o);
    }
    const wide = [];
    for (const o of vis.values()) { const b = els.get(o.n); o.w = b.offsetWidth; o.h = b.offsetHeight; wide[o.d] = Math.max(wide[o.d] || 0, o.w); }
    const gx = d => GX[Math.min(d, 2)], gy = d => GY[Math.min(d, 2)], left = wide.map((_, d) => wide.slice(0, d).reduce((s, w, i) => s + w + gx(i), 0));
    const need = o => o.need = Math.max(o.h, o.kids.reduce((s, k) => s + need(k), 0) + gy(o.d) * Math.max(0, o.kids.length - 1));
    const set = (o, y) => {
      o.x = left[o.d]; o.y = y + (o.need - o.h) / 2;
      let at = y + (o.need - o.kids.reduce((s, k) => s + k.need, 0) - gy(o.d) * Math.max(0, o.kids.length - 1)) / 2;
      for (const k of o.kids) { set(k, at); at += k.need + gy(o.d); }
    };
    need(first); set(first, 0);
    size = { w: left.at(-1) + wide.at(-1), h: first.need };
    const from = new Map();
    for (const o of vis.values()) { const old = before.get(o.n), up = o.p && (before.get(o.p.n) || o.p); from.set(o, old && !o.neu ? [old.cx ?? old.x, old.cy ?? old.y] : up ? [up.cx ?? up.x, up.cy ?? up.y] : [o.x, o.y]); }
    const start = { ...cam }, goal = aim ? aim() : null, t0 = performance.now(), len = jump || calm.matches ? 0 : 260;
    cancelAnimationFrame(run);
    const step = now => {
      const t = len ? clamp((now - t0) / len, 0, 1) : 1, k = 1 - (1 - t) ** 3;
      const lines = [];
      for (const o of vis.values()) {
        const [x, y] = from.get(o), b = els.get(o.n);
        o.cx = x + (o.x - x) * k; o.cy = y + (o.y - y) * k;
        b.style.transform = `translate(${o.cx.toFixed(1)}px,${o.cy.toFixed(1)}px)`;
        b.style.opacity = o.neu ? k : 1;
        if (o.p) { const p = o.p, x1 = p.cx + p.w - 2, y1 = p.cy + p.h / 2, x2 = o.cx + 2, y2 = o.cy + o.h / 2, m = (x1 + x2) / 2 + (x2 - x1) * .1; lines.push(`<path style="stroke:${color(o.top)}" d="M${x1.toFixed(1)} ${y1.toFixed(1)}C${m.toFixed(1)} ${y1.toFixed(1)} ${m.toFixed(1)} ${y2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}"/>`); }
      }
      wires.innerHTML = lines.join('');
      if (goal) { cam = { x: start.x + (goal.x - start.x) * k, y: start.y + (goal.y - start.y) * k, k: start.k + (goal.k - start.k) * k }; put(); }
      if (t < 1) run = requestAnimationFrame(step);
    };
    step(t0);
    bars();
  }

  const fit = () => {
    const W = area.clientWidth, H = area.clientHeight, k = clamp(Math.min((W - 24) / size.w, (H - 24) / size.h), .62, 1.1);
    return { k, x: size.w * k < W - 24 ? (W - size.w * k) / 2 : 12, y: size.h * k < H - 24 ? (H - size.h * k) / 2 : 12 };
  };
  // Punkt samt aufgeklappten Kindern ins Bild holen, sonst nichts bewegen
  const show = n => () => {
    const o = vis.get(n); if (!o) return fit();
    const W = area.clientWidth, H = area.clientHeight, l = [o, ...o.kids], room = (W - 28) / (Math.max(...l.map(a => a.x + a.w)) - o.x), k = clamp(Math.min(cam.k < .85 ? 1 : cam.k, room), .7, 1.6);
    const x0 = Math.min(...l.map(a => a.x)) * k, x1 = Math.max(...l.map(a => a.x + a.w)) * k, y0 = Math.min(...l.map(a => a.y)) * k, y1 = Math.max(...l.map(a => a.y + a.h)) * k;
    const mid = [(o.x + o.w / 2) * cam.k + cam.x - (o.x + o.w / 2) * k, (o.y + o.h / 2) * cam.k + cam.y - (o.y + o.h / 2) * k];
    const axis = (at, a, b, V) => b - a > V - 28 ? 14 - a : clamp(at, 14 - a, V - 14 - b);
    return { k, x: axis(mid[0], x0, x1, W), y: axis(mid[1], y0, y1, H) };
  };

  function bars() {
    bar.hidden = !!edit; form.hidden = !edit;
    const leaf = sel && !sel.c.length;
    tools.innerHTML = sel ? ['kid', ...(sel === root ? [] : ['sib']), ...(leaf ? ['tick'] : []), 'ren', ...(leaf && sel !== root ? ['todo'] : []), ...(sel === root ? [] : ['del'])].map(a => `<button data-a="${a}"${a === 'tick' ? ` aria-pressed="${!!sel.d}"` : ''}>${I(ACT[a][1])}${ACT[a][0]}</button>`).join('') : '<p>Antippen klappt auf. Halten und ziehen verschiebt.</p>';
  }

  const parentOf = n => { let r = null; (function f(p) { for (const c of p.c) { if (c === n) r = p; else if (!r) f(c); } })(root); return r; };
  const has = (n, x) => n === x || n.c.some(c => has(c, x));
  // Zustand merken, damit jede Änderung zurückgenommen werden kann
  function snap() {
    const l = [], r = root;
    (function f(n) { l.push([n, [...n.c], n.t, n.d]); n.c.forEach(f); })(root);
    return () => { root = r; for (const [n, c, t, d] of l) { n.c = c; n.t = t; if (d) n.d = 1; else delete n.d; } sel = null; edit = null; done(); };
  }
  const done = aim => { save(); draw(); if (!all.hidden) arrange(aim); };

  let back = null;
  function enter(n) {
    back = document.activeElement;
    open = new WeakSet([root, ...(count(root) <= 24 ? (function f(x) { return [x, ...x.c.flatMap(f)]; })(root) : root.c)]);
    for (const b of els.values()) b.remove();
    els = new Map(); vis = new Map(); sel = n || null; edit = null; seek.value = ''; found.hidden = true;
    all.hidden = false;
    // Das iPhone meldet als Web-App eine zu kleine Höhe, die Leiste unten sitzt richtig
    const tabs = document.getElementById('tabs').getBoundingClientRect(), low = parseFloat(getComputedStyle(document.getElementById('tabs')).bottom);
    all.style.height = innerWidth < 900 && tabs.height ? Math.max(innerHeight, Math.round(tabs.bottom + low)) + 'px' : '';
    document.documentElement.classList.add('voll');
    for (const x of document.body.children) if (x !== all && !x.classList.contains('toast') && x.tagName !== 'SCRIPT') x.inert = true;
    arrange(null, true);
    cam = fit();
    if (n) cam = show(n)();
    hold(); put();
  }
  function leave() {
    all.hidden = true; sel = edit = null;
    document.documentElement.classList.remove('voll');
    for (const x of document.body.children) x.inert = false;
    draw();
    back?.isConnected && back.focus({ preventScroll: true });
  }
  function write(kind, n) {
    edit = { kind, n };
    bars();
    field.value = kind === 'ren' ? n.t : '';
    field.placeholder = kind === 'ren' ? 'Name' : `Neu bei „${split(n.t)[1]}“`;
    field.setAttribute('aria-label', field.placeholder);
    field.focus({ preventScroll: true });
    if (kind === 'ren') field.select();
  }

  // Suche über alle Ebenen, ein Tipp springt an die Stelle
  let hits = [];
  function search() {
    const q = seek.value.trim().toLowerCase();
    found.hidden = !q;
    if (!q) return;
    hits = [];
    (function f(n, line) { n.c.forEach(c => { if (c.t.toLowerCase().includes(q)) hits.push([c, line]); f(c, [...line, c]); }); })(root, []);
    found.innerHTML = hits.length ? hits.slice(0, 30).map(([c, line], i) => `<button data-hit="${i}" style="--c:${color(root.c.indexOf(line[0] || c))}"><b${c.d ? ' class="done"' : ''}>${esc(c.t)}</b><small>${esc(line.map(x => split(x.t)[1]).join(' › ') || 'Bereich')}</small></button>`).join('') : '<p class="mute">Nichts gefunden.</p>';
  }
  seek.addEventListener('input', search);

  form.addEventListener('submit', e => {
    e.preventDefault();
    const v = field.value.trim().slice(0, LEN), { kind, n } = edit;
    if (!v) { edit = null; field.blur(); return bars(); }
    if (kind === 'ren') { n.t = v; edit = null; field.blur(); return done(show(n)); }
    if (count(root) >= MAX) return toast(`Mehr als ${MAX} Einträge gehen nicht`);
    const x = node(v);
    if (edit.after) n.c.splice(n.c.indexOf(edit.after) + 1, 0, x); else n.c.push(x);
    if (edit.after) edit.after = x;
    delete n.d; open.add(n); sel = x; field.value = '';
    done(show(x)); // Eingabe bleibt offen für den nächsten Punkt
  });

  all.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (e.target.closest('.mf')) {
      if (moved) { moved = false; return; }
      if (!b) { if (sel) { sel = null; edit = null; arrange(); } return; }
      const n = b.node, again = sel === n;
      if (edit) { edit = null; field.blur(); }
      sel = n;
      if (n.c.length && n !== root) { if (shut(n)) open.add(n); else if (again) open.delete(n); }
      return arrange(show(n));
    }
    if (!b) return;
    if (b.dataset.hit != null) {
      const [n, line] = hits[+b.dataset.hit];
      open.add(root); line.forEach(x => open.add(x));
      if (n.c.length) open.add(n);
      sel = n; seek.value = ''; seek.blur(); found.hidden = true;
      return arrange(show(n));
    }
    const a = b.dataset.a, n = sel;
    if (a === 'zu') leave();
    else if (a === 'fit') arrange(fit);
    else if (a === 'ende') { const v = field.value.trim(); if (v) form.requestSubmit(); edit = null; field.blur(); bars(); }
    else if (!n) return;
    else if (a === 'kid') write('neu', n);
    else if (a === 'sib') { write('neu', parentOf(n)); edit.after = n; }
    else if (a === 'ren') write('ren', n);
    else if (a === 'tick') { if (n.d) delete n.d; else n.d = 1; done(); }
    else if (a === 'del') { edit = null; field.blur(); const undo = snap(), p = parentOf(n); p.c.splice(p.c.indexOf(n), 1); sel = p === root ? null : p; done(); toast('Gelöscht: ' + n.t.slice(0, 40), undo); }
    else if (a === 'todo') {
      const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: n.t, date: null, time: '', done: false, created: Date.now() };
      S.items.push(it);
      saveItem(it);
      render();
      toast('Steht auf „Heute“ in deiner Liste', () => { S.items = S.items.filter(x => x !== it); del(it); render(); });
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || all.hidden) return;
    if (edit) { edit = null; field.blur(); bars(); } else if (!found.hidden) { seek.value = ''; search(); } else leave();
  });

  /* ---- Finger: schieben, zoomen, Punkt halten und umhängen ---- */
  const fingers = new Map();
  let moved = false, press = 0, lift = null, slide = 0, last = [];
  const local = e => { const r = area.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const zoom = (k, x, y) => { k = clamp(k, .3, 2.2); cam.x = x - (x - cam.x) * k / cam.k; cam.y = y - (y - cam.y) * k / cam.k; cam.k = k; };
  const spread = () => { const [a, b] = [...fingers.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  let two = null;

  function pick(b, e) {
    const g = b.cloneNode(true);
    g.className += ' los2';
    g.removeAttribute('style');
    g.style.setProperty('--c', b.style.getPropertyValue('--c'));
    all.append(g);
    lift = { n: b.node, g, to: null };
    moved = true;
    b.classList.add('weg');
    navigator.vibrate?.(8);
    at = [e.clientX, e.clientY];
    carry(...at);
    roll();
  }
  // Am Rand wandert die Fläche mit, damit auch weit entfernte Punkte erreichbar sind
  let at = [0, 0];
  function roll() {
    if (!lift) return;
    const r = area.getBoundingClientRect(), go = (v, a, b) => v < a + 44 ? 6 : v > b - 44 ? -6 : 0, dx = go(at[0], r.left, r.right), dy = go(at[1], r.top, r.bottom);
    if (dx || dy) { cam.x += dx; cam.y += dy; hold(); put(); carry(...at); }
    requestAnimationFrame(roll);
  }
  function mark(to) {
    if (lift.to) els.get(lift.to[0])?.classList.remove('rein', 'vor', 'nach');
    lift.to = to;
    if (to) els.get(to[0]).classList.add(to[1]);
  }
  function carry(x, y) {
    const g = lift.g;
    g.style.transform = `translate(${x - g.offsetWidth / 2}px,${y - all.getBoundingClientRect().top - g.offsetHeight - 14}px)`;
    // Nächster Punkt unter dem Finger: Rand sortiert daneben ein, Mitte hängt darunter
    let best = null, near = 44;
    for (const [n, b] of els) {
      if (has(lift.n, n)) continue;
      const r = b.getBoundingClientRect(), dist = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
      if (dist < near) { near = dist; best = [n, r]; }
    }
    if (!best) return mark(null);
    const [n, r] = best, part = (y - r.top) / r.height;
    mark([n, n === root ? 'rein' : part < .28 ? 'vor' : part > .72 ? 'nach' : 'rein']);
  }
  function drop(ok) {
    const { n, g, to } = lift;
    g.remove();
    els.get(n)?.classList.remove('weg');
    mark(null);
    lift = null;
    if (!ok || !to) return;
    const undo = snap(), old = parentOf(n), [t, how] = to;
    old.c.splice(old.c.indexOf(n), 1);
    if (how === 'rein') { t.c.push(n); delete t.d; open.add(t); }
    else { const p = parentOf(t); p.c.splice(p.c.indexOf(t) + (how === 'nach'), 0, n); }
    sel = n;
    done(show(n));
    toast('Verschoben: ' + split(n.t)[1].slice(0, 30), undo);
  }

  area.addEventListener('pointerdown', e => {
    if (e.button) return;
    cancelAnimationFrame(slide);
    if (!fingers.size) moved = false;
    fingers.set(e.pointerId, local(e));
    last = [[performance.now(), ...local(e)]];
    clearTimeout(press);
    if (fingers.size === 2) { two = spread(); moved = true; if (lift) drop(false); }
    const b = e.target.closest('.mp');
    if (fingers.size === 1 && b && b.node !== root) press = setTimeout(() => { if (!moved && fingers.size === 1) pick(b, e); }, 380);
  });
  addEventListener('pointermove', e => {
    const old = fingers.get(e.pointerId);
    if (!old) return;
    const now = local(e);
    if (lift) { fingers.set(e.pointerId, now); at = [e.clientX, e.clientY]; return carry(...at); }
    if (!moved && Math.hypot(now[0] - old[0], now[1] - old[1]) < 7) return;
    if (!moved) { moved = true; clearTimeout(press); cancelAnimationFrame(run); fingers.set(e.pointerId, now); if (vis.size) settle(); return; }
    fingers.set(e.pointerId, now);
    if (fingers.size === 2) { const s = spread(); cam.x += s[1] - two[1]; cam.y += s[2] - two[2]; zoom(cam.k * s[0] / (two[0] || 1), s[1], s[2]); two = s; }
    else { cam.x += now[0] - old[0]; cam.y += now[1] - old[1]; last.push([performance.now(), ...now]); if (last.length > 5) last.shift(); }
    hold(); put();
  });
  // Läuft beim Anfassen noch eine Bewegung, springt sie ans Ziel
  function settle() { const c = { ...cam }; arrange(null, true); cam = c; put(); }
  const up = e => {
    if (!fingers.delete(e.pointerId)) return;
    clearTimeout(press);
    if (lift) return drop(e.type === 'pointerup');
    if (fingers.size || !moved || calm.matches) return;
    const a = last[0], z = last.at(-1), dt = z[0] - a[0];
    if (dt < 8 || performance.now() - z[0] > 60) return;
    let vx = (z[1] - a[1]) / dt, vy = (z[2] - a[2]) / dt, t = performance.now();
    const glide = now => { const d = Math.min(now - t, 32); t = now; cam.x += vx * d; cam.y += vy * d; vx *= .996 ** d; vy *= .996 ** d; hold(); put(); if (Math.hypot(vx, vy) > .02) slide = requestAnimationFrame(glide); };
    slide = requestAnimationFrame(glide);
  };
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
  area.addEventListener('contextmenu', e => e.preventDefault());
  area.addEventListener('wheel', e => { e.preventDefault(); const [x, y] = local(e); if (e.ctrlKey || e.metaKey) zoom(cam.k * Math.exp(-e.deltaY / 200), x, y); else { cam.x -= e.deltaX; cam.y -= e.deltaY; } hold(); put(); }, { passive: false });
  addEventListener('resize', () => { if (!all.hidden && !edit) { hold(); put(); } });

  /* ---- Übersicht bedienen ---- */
  el.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.go != null) { const n = root.c[+d.go]; enter(n); }
    else if (d.do === 'open') enter();
    else if (d.do === 'neu') { root = node('Ich'); save(); draw(); enter(root); write('neu', root); }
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

  draw();
  window.app.show(window.app.tab(), true);
})();
