// Zeitstrahl im Tagesplan: Tag planen mit Terminen, Aufgaben und Bausteinen.
// Lädt vor heute.js und bekommt von dort Zugriff auf Plan und Planer-Funktionen.
window.makeZeit = ({ S, plan, saveItem, render, repaint, parse, todayK, pk, esc, toast, go }) => {
  const PX = 56, STEP = 15, DUR = 30;
  const BKEY = 'np:bausteine', TKEY = 'np:trainingszeit'; // „np:“, damit beides ins Backup kommt
  const START = [['Fokuszeit', 90], ['Pause', 15], ['Essen', 45], ['Spaziergang', 30], ['Haushalt', 30]];
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const blocks = () => { const b = load(BKEY, START); return Array.isArray(b) ? b.filter(x => Array.isArray(x) && x[0]) : START; };
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const len = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' h';
  const nowM = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  let sel = '', slot = null, edit = false, shownDay = '', land = '', dragging = false, rest = -9, aimed = null;
  const range = [0, 1440]; // immer der ganze Tag

  // Geplantes Training hat meist keine Uhrzeit, die gewählte merken wir uns hier
  const tid = (k, name) => k + '|' + name;
  const trainTime = (k, name) => load(TKEY, {})[tid(k, name)] || '';
  function setTrain(id, time) {
    const all = load(TKEY, {}), old = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    Object.keys(all).forEach(k => { if (k < old) delete all[k]; });
    time ? all[id] = time : delete all[id];
    store(TKEY, all);
    dispatchEvent(new Event('bloecke'));
  }

  // Alles mit Uhrzeit als Block, der Rest wartet oben
  function split(k) {
    const day0 = +pk(k), timed = [], open = [], allDay = [];
    for (const x of plan(k)) {
      if (x.kind === 'cal') {
        if (!x.time) { allDay.push(x); continue; }
        const at = v => Math.round((new Date(v) - day0) / 6e4), s = Math.max(0, at(x.s)), e = Math.min(1440, at(x.e));
        timed.push({ ...x, id: 'c' + timed.length, s, d: Math.max(STEP, e - s), fixed: true });
      } else if (!x.time) open.push(x);
      else timed.push({ ...x, s: mins(x.time), d: x.kind === 'train' ? Math.max(STEP, Math.round((x.secs || 1800) / 60)) : x.dur || DUR, fixed: x.kind === 'train' && x.done });
    }
    return { timed, open, allDay };
  }
  // Überlappende Blöcke teilen sich die Breite
  function lanes(list) {
    const l = list.slice().sort((a, b) => a.s - b.s || b.d - a.d);
    let group = [], end = -1;
    const close = () => { const n = Math.max(0, ...group.map(x => x.lane)) + 1; group.forEach(x => { x.of = n; }); group = []; };
    for (const x of l) {
      if (x.s >= end) { close(); end = -1; }
      const used = group.filter(g => g.s + Math.max(25, g.d) > x.s).map(g => g.lane);
      x.lane = 0;
      while (used.includes(x.lane)) x.lane++;
      group.push(x);
      end = Math.max(end, x.s + Math.max(25, x.d));
    }
    close();
    return l;
  }
  function free(k, d) {
    const busy = split(k).timed.sort((a, b) => a.s - b.s);
    let t = slot ?? (k === todayK() ? Math.ceil(nowM() / STEP) * STEP : 540);
    const first = Math.min(t, 1440 - d);
    if (slot != null) return first;
    for (const b of busy) if (b.s < t + d && b.s + b.d > t) t = Math.ceil((b.s + b.d) / STEP) * STEP;
    return t + d <= 1440 ? t : first;
  }

  const block = x => `<div class="zb ${x.kind}${x.done ? ' done' : ''}${x.fixed ? ' fix' : ''}${x.id === sel ? ' sel' : ''}${x.d * PX / 60 < 38 ? ' low' : ''}" data-b="${esc(x.id)}" role="button" tabindex="0" aria-label="${esc(x.text)}, ${hm(x.s)} bis ${hm(x.s + x.d)}" aria-pressed="${x.id === sel}"
    style="top:${(x.s - range[0]) * PX / 60}px;height:${Math.max(22, x.d * PX / 60 - 2)}px;left:${x.lane / x.of * 100}%;width:${100 / x.of}%${x.color ? `;--c:${x.color}` : ''}"><b>${esc(x.text)}</b><span>${hm(x.s)}–${hm(x.s + x.d)}</span>${x.id === sel && x.kind === 'item' ? '<i class="rs" aria-hidden="true"></i>' : ''}</div>`;

  function panel(list) {
    const x = list.find(i => i.id === sel);
    if (!x) return `<form class="zf" data-zf><input id="zIn" autocomplete="off" enterkeyhint="done" placeholder="${slot == null ? 'Eigener Eintrag' : 'Was um ' + hm(slot) + '?'}" aria-label="Eigener Eintrag"><button aria-label="Einplanen">+</button></form>`;
    const note = x.kind === 'cal' ? 'Kommt aus deinem Kalender und lässt sich nur dort ändern.' : x.fixed ? 'Absolviertes Training aus intervals.icu.' : '';
    return `<div class="zp"><p><b>${esc(x.text)}</b> <span>${hm(x.s)}–${hm(x.s + x.d)}, ${len(x.d)}</span></p>${note ? `<p class="mute">${note}</p>` : `<div class="acts">
      <button data-z="-15" aria-label="15 Minuten früher">Früher</button><button data-z="15" aria-label="15 Minuten später">Später</button>${x.kind === 'item' ? `<button data-len="-15" aria-label="15 Minuten kürzer"${x.d > STEP ? '' : ' disabled'}>Kürzer</button><button data-len="15" aria-label="15 Minuten länger">Länger</button><button data-a="tog" data-id="${esc(x.id)}">${x.done ? 'Wieder offen' : 'Erledigt'}</button><button data-keep>Als Baustein merken</button><button data-z="off">Ohne Uhrzeit</button><button data-a="del" data-id="${esc(x.id)}">Löschen</button>` : '<button data-z="off">Ohne Uhrzeit</button>'}</div>`}</div>`;
  }

  function html() {
    const k = S.view, { timed, open, allDay } = split(k);
    if (k !== shownDay) { sel = ''; slot = null; }
    if (sel && !timed.some(x => x.id === sel)) sel = '';
    const list = lanes(timed), todo = [...open.filter(x => !x.done).map(x => ({ id: x.id, t: x.text, kind: x.kind })), ...S.items.filter(i => !i.date && !i.done).map(i => ({ id: i.id, t: i.text, kind: 'item' }))];
    const hours = [];
    for (let m = range[0]; m <= range[1]; m += 60) hours.push(`<span style="top:${(m - range[0]) * PX / 60}px">${m === 1440 ? '24:00' : hm(m)}</span>`);
    return (allDay.length ? `<div class="zd">${allDay.map(x => `<span style="--c:${x.color}">${esc(x.text)}</span>`).join('')}</div>` : '')
      + `<div class="zt" role="group" aria-label="Zum Einplanen antippen">${edit ? '' : todo.map(x => `<button class="offen ${x.kind}" data-put="${esc(x.id)}" aria-label="${esc(x.t)}, noch ohne Uhrzeit">${esc(x.t)}</button>`).join('')}${blocks().map(([t, d], i) => edit ? `<button data-drop="${i}" aria-label="Baustein ${esc(t)} entfernen">${esc(t)} ×</button>` : `<button data-add="${i}">${esc(t)} <small>${len(d)}</small></button>`).join('')}<button class="zed" data-edit aria-pressed="${edit}">${edit ? 'Fertig' : 'Bearbeiten'}</button></div>
      <div class="zw"><div class="zs" tabindex="-1"><div class="zg" style="height:${(range[1] - range[0]) * PX / 60}px"><div class="zh" aria-hidden="true">${hours.join('')}</div><div class="zc">${slot != null ? `<div class="ghost" style="top:${(slot - range[0]) * PX / 60}px">${hm(slot)}</div>` : ''}${list.map(block).join('')}</div><div class="zn" hidden><span></span></div><div class="zpast" hidden></div></div><button class="zdn">${near(1)}</button></div><div class="zv" aria-hidden="true" hidden></div></div>${panel(list)}`;
  }

  // Nachbartag als Text für die Ränder des Zeitstrahls
  const beside = n => { const d = pk(S.view); d.setDate(d.getDate() + n); return d; };
  const near = n => beside(n).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  // Vorschau auf den Nachbartag, die beim Ziehen aufgeht
  function preview(n) {
    const d = beside(n), l = plan(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
    const [day, date] = near(n).split(', '), show = l.length > 3 ? 2 : 3;
    return `<svg class="zk"><path/></svg><div class="zq"><i><u></u></i><s></s><s></s><s></s><s></s><div><small></small><b>${day}<br>${date}</b><ul>${l.length ? l.slice(0, show).map(x => `<li>${x.time ? `<span>${esc(x.time)}</span> ` : ''}${esc(x.text)}</li>`).join('') + (l.length > show ? `<li>und ${l.length - show} mehr</li>` : '') : '<li>Noch nichts geplant</li>'}</ul></div></div>`;
  }

  /* ---- Uhrzeit-Linie ---- */
  function tick(el) {
    const n = el.querySelector('.zn');
    if (!n) return;
    const today = S.view === todayK(), m = nowM(), y = (m - range[0]) * PX / 60;
    const past = el.querySelector('.zpast');
    n.hidden = past.hidden = !today;
    n.style.top = past.style.height = y + 'px';
    n.firstChild.textContent = hm(m);
  }
  /* ---- Wohin der Zeitstrahl von selbst schaut ---- */
  const at = m => Math.max(0, Math.round((m - range[0]) * PX / 60 - 4)); // knapp über der Uhrzeit
  function aim(s) {
    const list = split(S.view).timed.slice().sort((a, b) => a.s - b.s);
    if (S.view !== todayK()) return list.length ? at(list[0].s) : null;
    // Heute: laufender oder nächster Eintrag, die Uhrzeit-Linie bleibt möglichst mit im Bild
    const m = nowM(), next = list.find(x => !x.done && x.s + x.d > m), see = (s.clientHeight - 60) * 60 / PX;
    if (!next) return at(m - 90);
    if (next.s <= m) return at(m - next.s < see ? next.s : m - 30);
    return at(next.s - m + 30 < see ? m - 30 : next.s);
  }
  function after(el) {
    const s = el.querySelector('.zs');
    if (!s) return;
    const goal = aim(s), fresh = shownDay !== S.view;
    // Beim Öffnen des Tages, und wenn Termine nachgeladen wurden, solange niemand selbst gescrollt hat
    if (s.clientHeight && (fresh || goal != null && goal !== aimed && !sel && slot == null && !dragging && Math.abs(s.scrollTop - rest) < 2)) {
      s.scrollTop = goal ?? (land === 'top' ? 0 : land === 'bottom' ? s.scrollHeight : at(510));
      rest = s.scrollTop;
      aimed = goal;
      shownDay = S.view;
      land = '';
    }
    tick(el);
  }
  const reveal = (el, m, top) => { const s = el.querySelector('.zs'), y = (m - range[0]) * PX / 60; if (top || y < s.scrollTop || y > s.scrollTop + s.clientHeight - 70) s.scrollTop = at(m); };

  /* ---- Ändern ---- */
  const item = id => S.items.find(i => i.id === id);
  function place(id, m, d) {
    const time = hm(Math.max(0, Math.min(1440 - STEP, m)));
    const i = item(id);
    if (i) { i.date = S.view; i.time = time; if (d) i.dur = d; saveItem(i); render(); }
    else { setTrain(id, time); repaint(); }
  }
  function add(el, text, d, m) {
    const i = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text, date: S.view, time: hm(m), dur: d, done: false, created: Date.now() };
    S.items.push(i);
    saveItem(i);
    sel = i.id;
    slot = null;
    render();
    repaint();
    reveal(el, m, true);
  }
  function click(el, e) {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!b) return;
    const cur = split(S.view).timed.find(x => x.id === sel);
    if (d.edit != null) { edit = !edit; repaint(); }
    else if (d.drop != null) { const l = blocks(), [x] = l.splice(+d.drop, 1); store(BKEY, l); repaint(); toast('Baustein entfernt', () => { l.splice(+d.drop, 0, x); store(BKEY, l); repaint(); }); }
    else if (d.add != null) { const [t, n] = blocks()[+d.add]; add(el, t, n, free(S.view, n)); }
    else if (d.put != null) {
      const x = plan(S.view).find(p => p.id === d.put), n = x?.kind === 'train' ? Math.round((x.secs || 1800) / 60) : item(d.put)?.dur || DUR, m = free(S.view, n);
      sel = d.put; slot = null;
      place(d.put, m);
      repaint();
      reveal(el, m);
    }
    else if (d.keep != null && cur) { const l = blocks().filter(x => x[0] !== cur.text); store(BKEY, [...l, [cur.text, cur.d]]); repaint(); toast('Als Baustein gemerkt', () => { store(BKEY, l); repaint(); }); }
    else if (d.z === 'off' && cur) { const i = item(cur.id); sel = ''; if (i) { i.time = ''; saveItem(i); render(); } else { setTrain(cur.id, ''); } repaint(); }
    else if (d.z && cur) { place(cur.id, cur.s + +d.z); reveal(el, cur.s + +d.z); }
    else if (d.len && cur) place(cur.id, cur.s, Math.max(STEP, Math.min(1440 - cur.s, cur.d + +d.len)));
  }
  function submit(el, f) {
    const v = f.querySelector('input').value.trim();
    if (!v) return;
    const p = parse(v);
    f.querySelector('input').value = '';
    add(el, p.text, DUR, p.time ? mins(p.time) : free(S.view, DUR));
  }
  function bind(el) {
    const pick = id => { sel = sel === id ? '' : id; slot = null; repaint(); };
    el.addEventListener('keydown', e => {
      const b = e.target.closest?.('.zb');
      if (!b) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(b.dataset.b); }
      else if (/^Arrow(Up|Down)$/.test(e.key) && b.dataset.b === sel && !b.classList.contains('fix')) { e.preventDefault(); const c = split(S.view).timed.find(x => x.id === sel); place(sel, c.s + (e.key === 'ArrowUp' ? -STEP : STEP)); }
      else return;
      el.querySelector(`.zb[data-b="${CSS.escape(b.dataset.b)}"]`)?.focus();
    });
    // Nach dem Scrollen durch die Uhrzeiten rastet ein Eintrag oben ein, wenn er bis auf gut eine halbe Stunde passt
    let hand = false, finger = false, calmed = 0;
    const settle = () => {
      clearTimeout(calmed);
      calmed = setTimeout(() => {
        const s = el.querySelector('.zs');
        if (!hand || finger || dragging || sel || slot != null || !s) return;
        hand = false;
        const y = s.scrollTop, max = s.scrollHeight - s.clientHeight;
        if (y < 2 || y > max - 2) return;
        const to = split(S.view).timed.map(x => at(x.s)).filter(t => t <= max).sort((a, b) => Math.abs(a - y) - Math.abs(b - y))[0];
        if (to != null && Math.abs(to - y) > 1 && Math.abs(to - y) < 34) s.scrollTo({ top: to, behavior: calm.matches ? 'auto' : 'smooth' });
      }, 130);
    };
    el.addEventListener('scroll', settle, { capture: true, passive: true });
    el.addEventListener('wheel', () => { hand = true; }, { passive: true });
    el.addEventListener('touchstart', e => { finger = true; hand = !!e.target.closest('.zs'); }, { passive: true });
    for (const t of ['touchend', 'touchcancel']) el.addEventListener(t, () => { finger = false; settle(); }, { passive: true });
    // Freie Stelle antippen legt die Uhrzeit für den nächsten Eintrag fest
    el.addEventListener('click', e => {
      const b = e.target.closest('.zb');
      if (b) { if (!b.moved) pick(b.dataset.b); return; }
      const g = e.target.closest('.zg');
      if (!g) return;
      slot = Math.min(1440 - STEP, Math.floor(((e.clientY - g.getBoundingClientRect().top) / PX * 60 + range[0]) / 30) * 30);
      sel = '';
      repaint();
    });
    // Mit der Maus sofort ziehen, mit dem Finger erst antippen, damit Scrollen möglich bleibt
    el.addEventListener('pointerdown', e => {
      const b = e.target.closest('.zb');
      if (!b || e.button || b.classList.contains('fix') || (e.pointerType !== 'mouse' && b.dataset.b !== sel)) return;
      const box = el.querySelector('.zs'), g = el.querySelector('.zg'), cur = split(S.view).timed.find(x => x.id === b.dataset.b);
      if (!cur) return;
      const size = e.target.classList.contains('rs'), y0 = e.clientY - g.getBoundingClientRect().top;
      let y = e.clientY, m = cur.s, d = cur.d, on = false;
      const step = () => {
        const diff = (y - g.getBoundingClientRect().top - y0) / PX * 60;
        if (!on && Math.abs(diff) < 6) return;
        on = dragging = true;
        b.classList.add('drag');
        if (size) { d = Math.max(STEP, Math.min(1440 - cur.s, Math.round((cur.d + diff) / STEP) * STEP)); b.style.height = d * PX / 60 - 2 + 'px'; }
        else { m = Math.max(range[0], Math.min(range[1] - Math.min(cur.d, 60), Math.round((cur.s + diff) / STEP) * STEP)); b.style.top = (m - range[0]) * PX / 60 + 'px'; }
        b.querySelector('span').textContent = hm(m) + '–' + hm(m + d);
      };
      const move = ev => { y = ev.clientY; step(); };
      const roll = setInterval(() => { if (!on) return; const r = box.getBoundingClientRect(), v = y < r.top + 36 ? -9 : y > r.bottom - 36 ? 9 : 0; if (v) { box.scrollTop += v; step(); } }, 16);
      const end = ev => {
        clearInterval(roll);
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', end);
        removeEventListener('pointercancel', end);
        dragging = false;
        if (!on) return;
        b.moved = true;
        setTimeout(() => { b.moved = false; });
        sel = cur.id;
        if (ev.type === 'pointerup' && (m !== cur.s || d !== cur.d)) place(cur.id, m, size ? d : 0);
        b.classList.remove('drag');
        repaint(true);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    });
    // Über das Ende hinausziehen wechselt den Tag. Es zählt nur der Weg des Fingers
    // am Anschlag, Schwung aus einem Scrollen reicht nicht.
    const NEED = 120, START = 24, calm = matchMedia('(prefers-reduced-motion:reduce)');
    let pull = null, closing = false;
    // Die Blase wächst erst schnell, dann immer zäher, und bleibt kleiner als das Fenster
    const size = (v, way) => Math.min(290, v.clientWidth - 16, v.clientHeight - 24) * (1 - Math.exp(-Math.max(0, way) / 70));
    const wipe = v => { v.hidden = true; v.classList.remove('ready'); delete v.dataset.dir; };
    // Der gezeigte Weg federt dem Finger nach: w Weg, x seitlich, vw/vx Tempo
    let sp = null;
    function draw(v, dir) {
      const q = v.querySelector('.zq'), d = size(v, sp.w), r = d / 2, p = Math.max(0, Math.min(1, sp.w / NEED)), gap = p * 14 - (1 - p) * d * .4, st = calm.matches ? 0 : Math.max(-.12, Math.min(.12, sp.vw / 6000)) + .06 * (1 - p);
      q.style.width = q.style.height = d + 'px';
      q.style[dir > 0 ? 'bottom' : 'top'] = gap + 'px';
      q.style.translate = sp.x + 'px 0';
      q.style.scale = `${1 - st} ${1 + st}`;
      q.style.setProperty('--p', p.toFixed(3));
      // Zäher Hals zwischen Rand und Blase, reißt beim Ablösen
      const H = v.clientHeight, cx = v.clientWidth / 2 + sp.x, hold = Math.max(0, 1 - p / .97), y = n => dir > 0 ? H - n : n, up = Math.max(5, gap + r * .55), half = r * .89 * Math.min(1, hold * 1.7), foot = half + r * .55 * Math.min(1, hold * 2) + 4;
      v.querySelector('path').setAttribute('d', hold > 0 && d > 8 ? `M${cx - foot} ${y(-1)}Q${cx - half} ${y(0)} ${cx - half} ${y(up)}L${cx + half} ${y(up)}Q${cx + half} ${y(0)} ${cx + foot} ${y(-1)}Z` : '');
    }
    function run() {
      const me = sp;
      let last = performance.now();
      const frame = now => {
        if (sp !== me) return;
        const v = el.querySelector('.zv');
        if (!v || v.hidden) { sp = null; return; }
        let dt = Math.min(.04, Math.max(0, now - last) / 1000);
        last = now;
        for (; dt > 0; dt -= .008) {
          const h = Math.min(dt, .008);
          me.vw += ((me.to - me.w) * 300 - me.vw * 20) * h; me.w += me.vw * h;
          me.vx += ((me.tx - me.x) * 200 - me.vx * 16) * h; me.x += me.vx * h;
        }
        if (me.to === 0 && me.w < 3) { sp = null; return wipe(v); }
        draw(v, me.dir);
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }
    function show(dir, way, dx = 0) {
      const v = el.querySelector('.zv');
      if (v.dataset.dir !== String(dir)) { v.dataset.dir = dir; v.innerHTML = preview(dir); sp = null; }
      v.hidden = false;
      const ready = way >= NEED, tx = Math.max(-34, Math.min(34, dx * .35));
      v.classList.toggle('ready', ready);
      v.querySelector('small').textContent = ready ? 'Loslassen' : 'Weiterziehen';
      if (calm.matches) { sp = { dir, w: way, to: way, x: 0, tx: 0, vw: 0, vx: 0 }; return draw(v, dir); }
      if (sp) { sp.to = way; sp.tx = tx; }
      else { sp = { dir, w: 0, to: way, x: tx, tx, vw: 0, vx: 0 }; draw(v, dir); run(); }
    }
    function hide() {
      const v = el.querySelector('.zv');
      if (!v || v.hidden) return;
      v.classList.remove('ready');
      if (calm.matches || !sp) { sp = null; return wipe(v); }
      sp.to = 0;
    }
    const reset = () => { hide(); pull = null; };
    // Der Zug beginnt nur, wenn der Zeitstrahl schon ruhig am Anschlag stand. Wer erst dorthin scrollt, setzt neu an.
    let rolled = 0;
    const edge = s => s.scrollTop + s.clientHeight >= s.scrollHeight - 1 ? 1 : s.scrollTop <= 0 ? -1 : 0;
    el.addEventListener('scroll', e => { if (e.target.matches?.('.zs')) rolled = performance.now(); }, { capture: true, passive: true });
    el.addEventListener('touchstart', e => {
      const s = e.target.closest('.zs'), dir = s ? edge(s) : 0;
      pull = dir && !closing && e.touches.length === 1 && performance.now() - rolled > 300 && !el.classList.contains('zu') && !e.target.closest('.zb.sel:not(.fix)') ? { s, dir, y: e.touches[0].clientY, x: e.touches[0].clientX } : null;
    }, { passive: true });
    el.addEventListener('touchmove', e => {
      if (!pull || dragging || !pull.s.isConnected) return;
      const { s, dir } = pull, dx = e.touches[0].clientX - pull.x, way = edge(s) === dir ? (pull.y - e.touches[0].clientY) * dir : 0;
      const on = way > START && Math.abs(dx) < way;
      pull.ready = on && way - START >= NEED;
      if (on) show(dir, way - START, dx);
      else hide();
    }, { passive: true });
    el.addEventListener('touchend', () => {
      const dir = pull?.ready ? pull.dir : 0;
      if (!dir) return reset();
      pull = null;
      open(dir);
    });
    el.addEventListener('touchcancel', reset);
    const step = dir => { land = dir > 0 ? 'top' : 'bottom'; go(dir); repaint(); };
    // Der neue Tag öffnet sich in der Blase, die sich über den alten ausdehnt
    function open(dir) {
      const v = el.querySelector('.zv');
      if (calm.matches) { step(dir); return; }
      if (v.hidden) { show(dir, NEED * 1.3); sp.w = sp.to; draw(v, dir); }
      closing = true;
      const from = el.querySelector('.zs'), at = from.scrollTop, old = from.cloneNode(true), d = size(v, sp.w), W = v.clientWidth, H = v.clientHeight, x = W / 2 + sp.x, y = dir > 0 ? H - 14 - d / 2 : 14 + d / 2, R = Math.hypot(Math.max(x, W - x), Math.max(y, H - y)) + 12;
      sp = null;
      v.querySelector('path').setAttribute('d', '');
      const copy = v.innerHTML;
      step(dir);
      const box = el.querySelector('.zw'), neu = el.querySelector('.zs'), n = el.querySelector('.zv');
      if (!box) { closing = false; return; }
      old.classList.add('old');
      old.setAttribute('aria-hidden', 'true');
      old.inert = true;
      box.append(old);
      old.scrollTop = at;
      neu.classList.add('neu');
      n.innerHTML = copy;
      n.dataset.dir = dir;
      n.classList.add('ready', 'pop');
      n.hidden = false;
      const o = { duration: 520, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'both' };
      n.querySelector('.zq > div').animate([{ opacity: 1, scale: 1 }, { opacity: 0, scale: 1.25 }], { duration: 200, fill: 'both' });
      n.querySelector('i').animate([{ transform: 'none', opacity: 1 }, { opacity: .55, offset: .45 }, { transform: `scale(${(2 * R / d).toFixed(2)})`, opacity: 0 }], o);
      const a = neu.animate([{ clipPath: `circle(${d / 2 - 1}px at ${x}px ${y}px)` }, { clipPath: `circle(${R}px at ${x}px ${y}px)` }], o);
      const end = () => { closing = false; a.cancel(); old.remove(); neu.classList.remove('neu'); n.classList.remove('pop'); wipe(n); };
      a.finished.then(end, () => {});
    }
    el.addEventListener('click', e => { if (e.target.closest('.zdn')) { e.stopPropagation(); if (!closing) open(1); } });
    setInterval(() => { if (!dragging) tick(el); }, 15e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !dragging) tick(el); });
  }
  return { html, after, bind, click, submit, trainTime, tid, recenter: () => { shownDay = ''; }, busy: () => dragging };
};
