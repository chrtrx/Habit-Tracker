// Gedankenraum: Mindmap zum Hineintippen. Mitte, Bereiche und Themen als Karte, Stichpunkte als Liste.
// Inhalte liegen nur auf dem Gerät. Das Repo ist öffentlich, hier gehören keine privaten Punkte hinein.
(() => {
  const KEY = 'np:mindmap'; // „np:“, damit die Karte mit ins Backup kommt
  const MAX = 800, LEN = 200;
  const { S, saveItem, delItem: del, render, toast } = window.planer;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const node = t => ({ t: String(t).trim().slice(0, LEN), c: [] });
  const valid = n => n && typeof n.t === 'string' && Array.isArray(n.c) && n.c.every(valid);
  let root = (() => { try { const r = JSON.parse(localStorage.getItem(KEY)); return valid(r) ? r : null; } catch { return null; } })();
  let path = [], mode = 'add', openRow = -1, paste = false, dir = '', find = '';

  const save = () => { try { root ? localStorage.setItem(KEY, JSON.stringify(root)) : localStorage.removeItem(KEY); } catch { alert('Der Speicher ist voll, die Änderung wurde nicht gesichert.'); } };
  const chain = () => path.reduce((a, i) => [...a, a.at(-1).c[i]], [root]);
  const count = n => n.c.reduce((s, x) => s + 1 + count(x), 0);

  // Fortschritt zählt nur Punkte ohne Unterpunkte
  const leaves = n => n.c.length ? n.c.flatMap(leaves) : [n];
  const progress = n => { const l = n.c.length ? leaves(n) : []; return [l.filter(x => x.d).length, l.length]; };
  // Jeder Bereich behält seine Farbe bis in die Stichpunkte
  const COLORS = ['#b79df0', '#ff9270', '#f07ab8', '#59b2ea', '#7ed492', '#f2c14e', '#4fd0c2', '#d3a98a'];
  const color = (p, i) => COLORS[(p.length ? p[0] : i) % COLORS.length];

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
  const line = n => { const [d, all] = progress(n); return `<span class="pr" aria-hidden="true"><i style="width:${all ? d / all * 100 : 0}%"></i></span>`; };
  const tick = '<svg viewBox="0 0 14 11" aria-hidden="true"><path d="m1 5 4 4 8-8"/></svg>';

  function map(cur, depth) {
    const n = cur.c.length, X = 180, Y = 214, rx = n > 2 ? 120 : 0, ry = 160, pc = (v, of) => (v / of * 100).toFixed(2) + '%';
    const pos = cur.c.map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [X + rx * Math.cos(a), Y + ry * Math.sin(a), a]; });
    return `<div class="mm ${dir}${n > 6 ? ' eng' : ''}"><svg viewBox="0 0 360 430" aria-hidden="true">${pos.map(([x, y, a], i) => `<path style="stroke:${color(path, i)}" d="M${X} ${Y}Q${(X + (x - X) * .5 - 22 * Math.sin(a)).toFixed(1)} ${(Y + (y - Y) * .5 + 22 * Math.cos(a)).toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}"/>`).join('')}</svg>
      <button class="mid${depth ? ' sub' : ''}" style="--c:${color(path, 0)}" data-do="rename" aria-label="${esc(cur.t)} umbenennen">${depth && split(cur.t)[0] ? `<i>${split(cur.t)[0]}</i>` : ''}<span>${esc(split(cur.t)[1])}</span><small>${state(cur)}</small></button>
      ${cur.c.map((c, i) => `<button class="nd" data-go="${i}" style="--c:${color(path, i)};left:${pc(pos[i][0], 360)};top:${pc(pos[i][1], 430)}">${icon(c.t)}<span>${esc(split(c.t)[1])}</span><small>${state(c)}</small></button>`).join('')}</div>`;
  }
  const rows = cur => `<div class="kopf" style="--c:${color(path, 0)}">${icon(cur.t)}<div><h3>${esc(split(cur.t)[1])}</h3><small>${state(cur)}</small></div></div>${cur.c.length ? line(cur) : ''}` + (cur.c.length ? `<ul>${cur.c.map((c, i) => `<li class="${c.d ? 'done' : ''}"><button class="ck" data-tick="${i}" aria-label="${esc(c.t)} erledigt" aria-pressed="${!!c.d}">${tick}</button><button class="tx" data-row="${i}" aria-expanded="${openRow === i}">${esc(c.t)}${c.c.length ? `<small>${plural(c.c.length, 'Unterpunkt', 'Unterpunkte')}</small>` : ''}</button>${openRow === i ? `<div class="more"><button data-todo="${i}">Auf die Liste setzen</button><button data-go="${i}">${c.c.length ? 'Unterpunkte öffnen' : 'Unterpunkt anlegen'}</button><button data-ren="${i}">Umbenennen</button><button data-del="${i}">Löschen</button></div>` : ''}</li>`).join('')}</ul>` : '<p class="mute">Noch keine Punkte.</p>');
  // Suche über alle Ebenen, ein Tipp springt an die Stelle
  function hits() {
    const q = find.toLowerCase(), out = [];
    const walk = (n, p, names) => n.c.forEach((c, i) => { const at = [...p, i]; if (c.t.toLowerCase().includes(q)) out.push([at, c, names]); walk(c, at, [...names, split(c.t)[1]]); });
    walk(root, [], []);
    return out.length ? `<ul class="hits">${out.slice(0, 30).map(([p, c, names]) => `<li class="${c.d ? 'done' : ''}" style="--c:${COLORS[p[0] % COLORS.length]}"><button data-jump="${p.join('.')}"><b>${esc(c.t)}</b><small>${esc(names.join(' › ') || 'Bereich')}</small></button></li>`).join('')}</ul>` : '<p class="mute">Nichts gefunden.</p>';
  }

  function draw(focus) {
    const top = `<div class="hd"><h2>Gedankenraum</h2>${root ? `<small>${plural(count(root), 'Eintrag', 'Einträge')}</small>` : ''}</div>`;
    if (paste || !root) {
      el.innerHTML = top + `<p class="mute">${root ? 'Der eingefügte Text ersetzt deine jetzige Karte.' : 'Sammle hier, was dich beschäftigt: erst dein Name, dann Bereiche, Themen und Stichpunkte.'}</p>
        <button class="los clip" data-do="clip">Aus Zwischenablage übernehmen</button><p class="mute" id="mmHint" role="status"></p>
        <form data-f="paste"><textarea rows="7" aria-label="Themen als Text" placeholder="Ich&#10;  Sport&#10;    Training&#10;      - Plan für Januar"></textarea><p class="mute">Eine Zeile pro Punkt. Einrücken mit zwei Leerzeichen macht daraus einen Unterpunkt.</p>
        <div class="acts"><button class="add">Übernehmen</button>${root ? '<button type="button" class="pill" data-do="cancel">Abbrechen</button>' : ''}</div></form>`;
      return;
    }
    const line = chain(), cur = line.at(-1), depth = path.length, round = depth < 2 && cur.c.length > 0 && cur.c.length <= 8, seek = !depth && count(root) > 8 ? `<input type="search" class="such" autocomplete="off" enterkeyhint="search" placeholder="Suchen" aria-label="Im Gedankenraum suchen" value="${esc(find)}">` : '';
    const crumbs = depth ? `<nav aria-label="Pfad">${line.slice(0, -1).map((n, i) => `<button data-up="${i}">${esc(split(n.t)[1])}</button><span aria-hidden="true">›</span>`).join('')}<b>${esc(split(cur.t)[1])}</b></nav>` : '';
    const ren = mode === 'rename';
    el.innerHTML = top + crumbs + seek + `<div class="feld">${find && !depth ? hits() : round ? map(cur, depth) : rows(cur)}</div>` + `<form class="in" data-f="edit"><input maxlength="${LEN}" autocomplete="off" enterkeyhint="done" aria-label="${ren ? 'Neuer Name' : 'Neuer Punkt'}" placeholder="${ren ? 'Neuer Name' : esc('Neu bei „' + split(cur.t)[1] + '“')}" value="${ren ? esc(cur.t) : ''}"><button class="add" aria-label="${ren ? 'Umbenennen' : 'Hinzufügen'}">${ren ? 'OK' : '+'}</button></form>
      <div class="acts">${ren ? '<button class="pill" data-do="cancel">Abbrechen</button>' : `<button class="pill" data-do="rename">Umbenennen</button>${depth ? '<button class="pill" data-do="remove">Löschen</button>' : '<button class="pill" data-do="copy">Als Text kopieren</button><button class="pill" data-do="paste">Text einfügen</button>'}`}</div>`;
    dir = '';
    if (focus) { const i = el.querySelector('form input'); i.focus(); if (ren) i.select(); }
  }
  const change = focus => { save(); draw(focus); };
  function drop(parent, i, back) {
    const [n] = parent.c.splice(i, 1);
    openRow = -1;
    if (back) path.pop();
    change();
    toast('Gelöscht: ' + n.t.slice(0, 40), () => { parent.c.splice(i, 0, n); change(); });
  }

  el.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b || !el.contains(b)) return;
    const d = b.dataset, cur = root && chain().at(-1);
    if (d.jump != null) {
      const p = d.jump.split('.').map(Number), leaf = !p.reduce((n, i) => n.c[i], root).c.length && p.length > 1;
      path = leaf ? p.slice(0, -1) : p; openRow = leaf ? p.at(-1) : -1; find = ''; mode = 'add'; dir = 'deeper'; draw();
    }
    else if (d.go != null) { path.push(+d.go); find = ''; openRow = -1; mode = 'add'; dir = 'deeper'; draw(); }
    else if (d.up != null) { path = path.slice(0, +d.up); openRow = -1; mode = 'add'; dir = 'higher'; draw(); }
    else if (d.row != null) { openRow = openRow === +d.row ? -1 : +d.row; draw(); }
    else if (d.tick != null) { const n = cur.c[+d.tick]; n.d ? delete n.d : n.d = 1; change(); }
    else if (d.ren != null) { path.push(+d.ren); openRow = -1; mode = 'rename'; draw(true); }
    else if (d.del != null) drop(cur, +d.del);
    else if (d.todo != null) {
      const it = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: cur.c[+d.todo].t, date: null, time: '', done: false, created: Date.now() };
      S.items.push(it);
      saveItem(it);
      render();
      openRow = -1;
      draw();
      toast('Steht auf „Heute“ in deiner Liste', () => { S.items = S.items.filter(x => x !== it); del(it); render(); });
    }
    else if (d.do === 'rename') { mode = 'rename'; draw(true); }
    else if (d.do === 'cancel') { mode = 'add'; paste = false; draw(); }
    else if (d.do === 'paste') { paste = true; draw(); }
    else if (d.do === 'clip') {
      const say = t => { el.querySelector('#mmHint').textContent = t; };
      let text = '';
      try { text = await navigator.clipboard.readText(); } catch { return say('Das hat dein Gerät nicht erlaubt. Füge den Text unten ins Feld ein.'); }
      if (!/\n\s+\S/.test(text)) return say('In der Zwischenablage liegt keine Themenliste. Kopiere den Text und tippe noch einmal.');
      take(parse(text));
    }
    else if (d.do === 'remove') { const line = chain(); drop(line.at(-2), path.at(-1), true); }
    else if (d.do === 'copy') {
      try { await navigator.clipboard.writeText(print(root)); b.textContent = 'Kopiert'; } catch { b.textContent = 'Kopieren nicht möglich'; }
    }
  });
  function take(r) {
    if (!r) return;
    const old = root;
    root = r; path = []; paste = false; mode = 'add'; find = '';
    change();
    toast(old ? 'Karte ersetzt' : `${count(root)} Einträge übernommen`, () => { root = old; path = []; change(); });
  }
  el.addEventListener('input', e => {
    if (!e.target.matches('.such')) return;
    find = e.target.value.trim();
    el.querySelector('.feld').innerHTML = find ? hits() : map(root, 0);
  });
  el.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.dataset.f === 'paste') {
      take(parse(e.target.querySelector('textarea').value));
      return;
    }
    const v = e.target.querySelector('input').value.trim(), cur = chain().at(-1);
    if (!v) return;
    if (mode === 'rename') { cur.t = v; mode = 'add'; change(); }
    else if (count(root) < MAX) { cur.c.push(node(v)); change(true); }
  });

  draw();
  window.app.show(window.app.tab(), true);
})();
