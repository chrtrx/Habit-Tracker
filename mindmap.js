// Gedankenraum: Mindmap zum Hineintippen. Mitte und Bereiche als Kreise, Stichpunkte als Liste.
// Inhalte liegen nur auf dem Gerät. Das Repo ist öffentlich, hier gehören keine privaten Punkte hinein.
(() => {
  const KEY = 'np:mindmap'; // „np:“, damit die Karte mit ins Backup kommt
  const MAX = 800, LEN = 200;
  const { S, saveItem, delItem: del, render, toast } = window.planer;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const node = t => ({ t: String(t).trim().slice(0, LEN), c: [] });
  const valid = n => n && typeof n.t === 'string' && Array.isArray(n.c) && n.c.every(valid);
  let root = (() => { try { const r = JSON.parse(localStorage.getItem(KEY)); return valid(r) ? r : null; } catch { return null; } })();
  let path = [], mode = 'add', openRow = -1, paste = false, dir = '';

  const save = () => { try { root ? localStorage.setItem(KEY, JSON.stringify(root)) : localStorage.removeItem(KEY); } catch { alert('Der Speicher ist voll, die Änderung wurde nicht gesichert.'); } };
  const chain = () => path.reduce((a, i) => [...a, a.at(-1).c[i]], [root]);
  const count = n => n.c.reduce((s, x) => s + 1 + count(x), 0);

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
  // Führendes Emoji wird zum Symbol über dem Namen
  const label = t => { const m = t.match(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*(.+)$/u); return m ? `<i>${m[1]}</i><span>${esc(m[2])}</span>` : `<span>${esc(t)}</span>`; };

  function circles(cur, depth) {
    const n = cur.c.length, size = n > 6 ? 78 : n > 5 ? 90 : 100, R = 180 - size / 2 - 2;
    const pos = cur.c.map((_, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n; return [180 + R * Math.cos(a), 180 + R * Math.sin(a)]; });
    const pc = v => (v / 3.6).toFixed(2) + '%';
    return `<div class="mm ${dir}" style="--s:${pc(size)}"><svg viewBox="0 0 360 360" aria-hidden="true">${pos.map(p => `<path d="M180 180L${p[0].toFixed(1)} ${p[1].toFixed(1)}"/>`).join('')}</svg>
      <button class="mid" data-do="rename" aria-label="${esc(cur.t)} umbenennen">${label(cur.t)}</button>
      ${cur.c.map((c, i) => `<button class="nd" data-go="${i}" style="left:${pc(pos[i][0])};top:${pc(pos[i][1])}">${label(c.t)}<small>${c.c.length ? plural(c.c.length, depth ? 'Punkt' : 'Thema', depth ? 'Punkte' : 'Themen') : 'leer'}</small></button>`).join('')}</div>`;
  }
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  const rows = cur => `<h3>${esc(cur.t)}</h3>` + (cur.c.length ? `<ul>${cur.c.map((c, i) => `<li class="${c.d ? 'done' : ''}"><button class="ck" data-tick="${i}" aria-label="${esc(c.t)} erledigt" aria-pressed="${!!c.d}"><svg viewBox="0 0 14 11" aria-hidden="true"><path d="m1 5 4 4 8-8"/></svg></button><button class="tx" data-row="${i}" aria-expanded="${openRow === i}">${esc(c.t)}${c.c.length ? `<small>${plural(c.c.length, 'Unterpunkt', 'Unterpunkte')}</small>` : ''}</button>${openRow === i ? `<div class="more"><button data-todo="${i}">Auf die Liste setzen</button><button data-go="${i}">${c.c.length ? 'Unterpunkte öffnen' : 'Unterpunkt anlegen'}</button><button data-ren="${i}">Umbenennen</button><button data-del="${i}">Löschen</button></div>` : ''}</li>`).join('')}</ul>` : '<p class="mute">Noch keine Punkte.</p>');

  function draw(focus) {
    const top = `<div class="hd"><h2>Gedankenraum</h2>${root ? `<small>${plural(count(root), 'Punkt', 'Punkte')}</small>` : ''}</div>`;
    if (paste || !root) {
      el.innerHTML = top + `<p class="mute">${root ? 'Der eingefügte Text ersetzt deine jetzige Karte.' : 'Sammle hier, was dich beschäftigt: erst dein Name, dann Bereiche, Themen und Stichpunkte.'}</p>
        <form data-f="paste"><textarea rows="7" aria-label="Themen als Text" placeholder="Ich&#10;  Sport&#10;    Training&#10;      - Plan für Januar"></textarea><p class="mute">Eine Zeile pro Punkt. Einrücken mit zwei Leerzeichen macht daraus einen Unterpunkt.</p>
        <div class="acts"><button class="add">Übernehmen</button>${root ? '<button type="button" class="pill" data-do="cancel">Abbrechen</button>' : ''}</div></form>`;
      return;
    }
    const line = chain(), cur = line.at(-1), depth = path.length, round = depth < 2 && cur.c.length > 0 && cur.c.length <= 8;
    const crumbs = depth ? `<nav aria-label="Pfad">${line.slice(0, -1).map((n, i) => `<button data-up="${i}">${esc(n.t)}</button><span aria-hidden="true">›</span>`).join('')}<b>${esc(cur.t)}</b></nav>` : '';
    const ren = mode === 'rename';
    el.innerHTML = top + crumbs + (round ? circles(cur, depth) : rows(cur)) + `<form class="in" data-f="edit"><input maxlength="${LEN}" autocomplete="off" enterkeyhint="done" aria-label="${ren ? 'Neuer Name' : 'Neuer Punkt'}" placeholder="${ren ? 'Neuer Name' : esc('Neu bei „' + cur.t + '“')}" value="${ren ? esc(cur.t) : ''}"><button class="add" aria-label="${ren ? 'Umbenennen' : 'Hinzufügen'}">${ren ? 'OK' : '+'}</button></form>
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
    if (d.go != null) { path.push(+d.go); openRow = -1; mode = 'add'; dir = 'deeper'; draw(); }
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
    else if (d.do === 'remove') { const line = chain(); drop(line.at(-2), path.at(-1), true); }
    else if (d.do === 'copy') {
      try { await navigator.clipboard.writeText(print(root)); b.textContent = 'Kopiert'; } catch { b.textContent = 'Kopieren nicht möglich'; }
    }
  });
  el.addEventListener('submit', e => {
    e.preventDefault();
    if (e.target.dataset.f === 'paste') {
      const r = parse(e.target.querySelector('textarea').value);
      if (!r) return;
      const old = root;
      root = r; path = []; paste = false; mode = 'add';
      change();
      if (old) toast('Karte ersetzt', () => { root = old; path = []; change(); });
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
