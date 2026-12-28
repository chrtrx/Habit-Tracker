// Zeitstrahl im Tagesplan: Tag planen mit Terminen, Aufgaben und Bausteinen.
// Lädt vor heute.js und bekommt von dort Zugriff auf Plan und Planer-Funktionen.
window.makeZeit = ({ S, plan, saveItem, render, repaint, todayK, pk, esc, toast }) => {
  const GELERNT = 'planer:strahl-gehalten', PX = 56, STEP = 15, DUR = 30;
  const BKEY = 'np:bausteine', TKEY = 'np:trainingszeit'; // „np:“, damit beides ins Backup kommt
  const START = [['Fokuszeit', 90], ['Pause', 15], ['Essen', 45], ['Spaziergang', 30], ['Haushalt', 30]];
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const store = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const blocks = () => { const b = load(BKEY, START); return Array.isArray(b) ? b.filter(x => Array.isArray(x) && x[0]) : START; };
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const len = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' h';
  const nowM = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  let sel = '', slot = null, lang = 30, edit = false, shownDay = '', dragging = false, rest = -9, aimed = null;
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
    const day0 = pk(k), day1 = new Date(day0.getFullYear(), day0.getMonth(), day0.getDate() + 1), timed = [], open = [], allDay = [];
    for (const x of plan(k)) {
      if (x.kind === 'cal') {
        if (!x.time) { allDay.push(x); continue; }
        // Nach der Wanduhr rechnen, am Tag der Zeitumstellung hat der Tag keine 24 Stunden
        const at = v => { const d = new Date(v); return d < day0 ? 0 : d >= day1 ? 1440 : d.getHours() * 60 + d.getMinutes(); }, s = at(x.s), e = at(x.e);
        timed.push({ ...x, id: 'c|' + x.ev.ak, s0: x.s, s, d: Math.max(STEP, e - s), fixed: x.s < day0 || x.e > day1 || !!window.termin.grund(x.ev) });
      } else if (!x.time) (x.kind === 'item' && !x.todo ? allDay : open).push(x);
      else timed.push({ ...x, s: mins(x.time), d: x.kind === 'train' ? Math.max(STEP, Math.round((x.secs || 1800) / 60)) : x.todo ? DUR : Math.max(STEP, Math.min(1440 - mins(x.time), x.dur || DUR)), fixed: x.kind === 'train' && x.done && !x.hand });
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

  const ring = x => `<button class="tr" data-a="tog" data-id="${esc(x.id)}" aria-label="${esc(x.text)} erledigt" aria-pressed="${!!x.done}"></button>`;
  const block = x => `<div class="zb ${x.kind}${x.todo ? ' todo' : x.farbe ? ' farb' : ''}${x.done ? ' done' : ''}${x.fixed ? ' fix' : ''}${x.id === sel ? ' sel' : ''}${x.d * PX / 60 < 38 ? ' low' : ''}" data-b="${esc(x.id)}" role="button" tabindex="0" aria-label="${esc(x.text)}, ${hm(x.s)} bis ${hm(x.s + x.d)}" aria-pressed="${x.id === sel}"
    style="top:${(x.s - range[0]) * PX / 60}px;height:${Math.max(22, x.d * PX / 60 - 2)}px;left:${x.lane / x.of * 100}%;width:calc(${100 / x.of}% - 2px)${x.color || x.farbe ? `;--c:${x.color || x.farbe}` : ''}">${x.todo ? ring(x) : ''}<b>${esc(x.text)}</b><span>${hm(x.s)}${x.todo ? '' : '–' + hm(x.s + x.d)}${x.notiz ? ico.notiz : ''}</span>${x.notiz && x.d >= 90 ? `<em>${esc(x.notiz)}</em>` : ''}${x.id === sel && x.kind === 'item' && !x.todo ? (x.d * PX / 60 >= 52 ? '<i class="ro" aria-hidden="true"></i>' : '') + '<i class="rs" aria-hidden="true"></i>' : ''}</div>`;

  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ico = {
    ok: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'), stift: svg('<path d="m4 20 1-4L16 5l3 3L8 19zM14 7l3 3"/>'), merk: svg('<path d="M7 4h10v16l-5-4-5 4z"/>'),
    wann: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'), notiz: svg('<path d="M5 5h14v10l-4 4H5zM8.5 9.5h7M8.5 13h4"/>'), aus: svg('<path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6zM4 4l16 16"/>'), uhr: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M4 4l16 16"/>'), weg: svg('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>'), info: svg('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>')
  };
  function panel(list) {
    const x = list.find(i => i.id === sel);
    if (!x) return localStorage.getItem(GELERNT) ? '' : '<p class="mute zhint">Gedrückt halten, um etwas einzutragen</p>';
    const cal = x.kind === 'cal', auf = cal ? `<button data-ak="${esc(x.ev.ak)}">${x.fixed && window.termin.grund(x.ev) ? ico.info + 'Ansehen' : ico.stift + 'Ändern'}</button>` : '';
    const note = cal ? x.fixed && (window.termin.grund(x.ev) || 'Geht über mehrere Tage.') : x.fixed ? 'Absolviertes Training aus intervals.icu.' : '';
    const own = x.kind === 'item', zu = '<button class="zx" data-zu aria-label="Auswahl schließen">×</button>';
    const info = x.kind === 'train' ? `<button data-einheit="${S.view}" data-name="${esc(x.text)}">${ico.info}Details</button>${x.pid && S.view <= todayK() ? `<button data-plan="${esc(x.pid)}" data-was="${x.done ? '' : 'ok'}">${ico.ok}${x.done ? 'Offen' : 'Erledigt'}</button>` : ''}${x.pid ? `<button data-plan="${esc(x.pid)}" data-was="weg">${ico.aus}Ausblenden</button>` : ''}` : '';
    if (note) return `<div class="zp"><p class="zl"><b>${esc(x.text)}</b>${zu}</p><p class="mute">${hm(x.s)}–${hm(x.s + x.d)}, ${len(x.d)}. ${note}</p>${info || auf ? `<div class="zk">${info || auf}</div>` : ''}</div>`;
    // Alles auf einen Blick statt in einer Zeile zum Wischen: zwei Regler, darunter gleich breite Knöpfe
    const regler = (name, wert, art, ab, auf, weniger, mehr) => `<div role="group" aria-label="${name}"><button id="z${art}m" data-${art}="-15" aria-label="15 Minuten ${weniger}"${ab ? '' : ' disabled'}>−</button><p><small>${name}</small><b aria-live="polite">${wert}</b></p><button id="z${art}p" data-${art}="15" aria-label="15 Minuten ${mehr}"${auf ? '' : ' disabled'}>+</button></div>`;
    return `<div class="zp"><p class="zl"><b>${esc(x.text)}</b>${own && !x.notiz ? `<button class="nzp" data-ae="${esc(x.id)}" data-nz aria-label="Notiz hinzufügen">${ico.notiz}Notiz</button>` : ''}${zu}</p>${own ? window.eintrag.notiz(x.notiz) + window.eintrag.mehr(item(x.id)) : ''}
      <div class="zr">${regler('Beginn', hm(x.s), 'z', x.s > 0, x.s < 1440 - STEP, 'früher', 'später')}${(own && !x.todo) || cal ? regler('Dauer', len(x.d), 'len', x.d > STEP, x.s + x.d < 1440, 'kürzer', 'länger') : ''}</div>
      <div class="zk">${cal ? `${auf}<button class="weg" data-tl>${ico.weg}Löschen</button></div></div>` : `${own ? `<button data-a="tog" data-id="${esc(x.id)}">${ico.ok}${x.done ? 'Offen' : 'Erledigt'}</button><button data-ae="${esc(x.id)}">${ico.stift}Ändern</button>${x.todo ? '' : `<button data-keep aria-label="Als Baustein merken">${ico.merk}Merken</button>`}` : info}<button data-z="off" aria-label="${own && !x.todo ? 'Ganztägig' : 'Ohne Uhrzeit'}">${ico.uhr}${own && !x.todo ? 'Ganztägig' : 'Ohne Zeit'}</button>${own ? `<button class="weg" data-a="del" data-id="${esc(x.id)}">${ico.weg}Löschen</button>` : ''}</div></div>`}`;
  }

  function html() {
    const k = S.view, { timed, open, allDay } = split(k);
    if (k !== shownDay) { sel = ''; slot = null; }
    if (sel && !timed.some(x => x.id === sel)) sel = '';
    const list = lanes(timed), dos = open.filter(x => x.todo).sort((a, b) => !!a.done - !!b.done), todo = [...open.filter(x => !x.done && !x.todo).map(x => ({ id: x.id, t: x.text, kind: x.kind })), ...S.items.filter(i => !i.date && !i.done).map(i => ({ id: i.id, t: i.text, kind: 'item' }))];
    const hours = [];
    for (let m = range[0]; m <= range[1]; m += 60) hours.push(`<span style="top:${(m - range[0]) * PX / 60}px">${hm(m)}</span>`);
    return (allDay.length ? `<div class="zd">${allDay.map(x => x.kind === 'item' ? `<button data-ae="${esc(x.id)}" class="${x.done ? 'done' : ''}" style="--c:${x.farbe || '#a98be8'}">${esc(x.text)}${x.folgt && x.sub.startsWith('bis') ? ` ${x.sub}` : ''}</button>` : `<button data-ak="${esc(x.ev.ak)}" style="--c:${x.color}">${esc(x.text)}</button>`).join('')}</div>` : '')
      + (dos.length ? `<ul class="ztd" aria-label="To-dos">${dos.map(x => `<li class="${x.done ? 'done' : ''}">${ring(x)}<button class="tt" data-ae="${esc(x.id)}">${esc(x.text)}${x.notiz ? ico.notiz : ''}</button>${x.done ? '' : `<button class="tp" data-put="${esc(x.id)}" aria-label="${esc(x.text)} in den Zeitstrahl legen">${ico.wann}</button>`}</li>`).join('')}</ul>` : '')
      + `<div class="zt" role="group" aria-label="Zum Einplanen antippen">${edit ? '' : '<button class="plusdo" data-todo><i aria-hidden="true"></i>To-do</button>' + todo.map(x => `<button class="offen ${x.kind}" data-put="${esc(x.id)}" aria-label="${esc(x.t)}, noch ohne Uhrzeit">${esc(x.t)}</button>`).join('')}${blocks().map(([t, d], i) => edit ? `<button data-drop="${i}" aria-label="Baustein ${esc(t)} entfernen">${esc(t)} ×</button>` : `<button data-add="${i}">${esc(t)} <small>${len(d)}</small></button>`).join('')}<button class="zed" data-edit aria-pressed="${edit}">${edit ? 'Fertig' : 'Bearbeiten'}</button></div>
      <div class="zw"><div class="zs" tabindex="-1"><div class="zg" style="height:${(range[1] - range[0]) * PX / 60}px"><div class="zh" aria-hidden="true">${hours.join('')}</div><div class="zc">${slot != null ? `<button class="ghost" data-neu style="top:${(slot - range[0]) * PX / 60}px;height:${Math.max(30, Math.min(lang, 1440 - slot) * PX / 60 - 2)}px">+ ${hm(slot)} eintragen</button>` : ''}${list.map(block).join('')}</div><div class="zn" hidden><span></span></div><div class="zpast" hidden></div></div></div></div>${panel(list)}`;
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
    // Die Stundenzahl weicht der roten Uhrzeit, sonst liegen sie übereinander
    el.querySelectorAll('.zh span').forEach((h, i) => { h.style.visibility = today && Math.abs(range[0] + i * 60 - m) < 18 ? 'hidden' : ''; });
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
      s.scrollTop = goal ?? at(510);
      rest = s.scrollTop;
      aimed = goal;
      shownDay = S.view;
    }
    tick(el);
  }
  const reveal = (el, m, top) => { const s = el.querySelector('.zs'), y = (m - range[0]) * PX / 60; if (top || y < s.scrollTop || y > s.scrollTop + s.clientHeight - 70) s.scrollTop = at(m); };

  /* ---- Ändern ---- */
  const item = id => S.items.find(i => i.id === id), addTag = k => { const d = pk(k); return +new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); };
  function place(id, m, d) {
    const time = hm(Math.max(0, Math.min(1440 - STEP, m)));
    const i = item(id), t = id.startsWith('c|') && split(S.view).timed.find(x => x.id === id);
    if (t) { // Termin aus Apple: nach der Wanduhr, die Dauer bleibt auf die Minute gleich
      const s = pk(S.view);
      s.setHours(0, mins(time));
      const e = d ? new Date(s) : new Date(+s + t.e - t.s0);
      if (d) e.setMinutes(e.getMinutes() + d);
      const ende = addTag(S.view);
      return window.termin.aendere(t.ev, { s: +s, e: Math.min(+e, ende) }, { warte: 900 });
    }
    if (i) { window.eintrag.setze(i, { date: S.view, time, ...(d ? { dur: d } : {}) }); render(); }
    else { setTrain(id, time); repaint(); }
  }
  function add(el, text, d, m, k = S.view, reg = null) {
    const { i, undo } = window.eintrag.anlegen({ text, date: k, time: hm(m), dur: d, reg, todo: false });
    k = i.date;
    slot = null;
    if (k !== S.view) { // Datum in der Eingabe: dort eintragen und es sagen
      sel = '';
      render();
      repaint();
      return toast(`Eingetragen am ${pk(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}, ${i.time} Uhr`, undo);
    }
    sel = i.id;
    render();
    repaint();
    reveal(el, m, true);
  }
  function click(el, e) {
    const b = e.target.closest('button'), d = b?.dataset;
    if (!b) return;
    const cur = split(S.view).timed.find(x => x.id === sel);
    if (d.neu != null) window.neu.open(S.view, { vz: hm(slot), vl: lang });
    else if (d.todo != null) window.neu.open(S.view, { todo: true });
    else if (d.zu != null) { sel = ''; repaint(); }
    else if (d.edit != null) { edit = !edit; repaint(); }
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
    else if (d.tl != null && cur) { if (!b.dataset.sicher) { b.dataset.sicher = 1; b.lastChild.textContent = 'Sicher?'; } else { sel = ''; window.termin.aendere(cur.ev, null); } }
    else if (d.z === 'off' && cur) { const i = item(cur.id); sel = ''; if (i) { window.eintrag.setze(i, { time: '', todo: window.eintrag.istTodo(i) }); render(); } else { setTrain(cur.id, ''); } repaint(); }
    else if (d.z && cur) { place(cur.id, cur.s + +d.z); reveal(el, cur.s + +d.z); }
    else if (d.len && cur) place(cur.id, cur.s, Math.max(STEP, Math.min(1440 - cur.s, cur.d + +d.len)));
  }
  function bind(el) {
    const pick = id => {
      sel = sel === id ? '' : id; slot = null; repaint();
      // Die Bedienung unten nimmt Platz weg: den gewählten Block wieder ganz ins Bild holen
      const s = el.querySelector('.zs'), c = sel && split(S.view).timed.find(x => x.id === sel);
      if (!c || !s) return;
      const top = c.s * PX / 60, over = top + c.d * PX / 60 + 24 - s.scrollTop - s.clientHeight;
      if (over > 0) s.scrollTop += Math.min(over, Math.max(0, top - 8 - s.scrollTop));
    };
    el.addEventListener('keydown', e => {
      const b = e.target.closest?.('.zb');
      if (!b) return;
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(b.dataset.b); }
      else if (/^Arrow(Up|Down)$/.test(e.key) && b.dataset.b === sel && !b.classList.contains('fix')) { e.preventDefault(); const c = split(S.view).timed.find(x => x.id === sel); place(sel, c.s + (e.key === 'ArrowUp' ? -STEP : STEP)); }
      else return;
      el.querySelector(`.zb[data-b="${CSS.escape(b.dataset.b)}"]`)?.focus();
    });
    // Nach dem Scrollen durch die Uhrzeiten rastet ein Eintrag oben ein, wenn er bis auf gut eine halbe Stunde passt
    const calm = matchMedia('(prefers-reduced-motion:reduce)');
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
      if (e.target.closest('.tr,.ghost')) return;
      if (b) { if (!b.moved) pick(b.dataset.b); return; }
      const g = e.target.closest('.zg');
      if (!g) return;
      slot = Math.min(1440 - STEP, Math.floor(((e.clientY - g.getBoundingClientRect().top) / PX * 60 + range[0]) / 30) * 30);
      lang = 60;
      sel = '';
      repaint();
    });
    // Gedrückt halten legt einen Block unter den Finger, Loslassen öffnet das Blatt. Mit der Maus lässt er sich auch aufziehen
    let neuer = false;
    function halten(e) {
      const box = el.querySelector('.zs'), g = el.querySelector('.zg'), maus = e.pointerType === 'mouse', x0 = e.clientX, y0 = e.clientY;
      const min = y => (y - g.getBoundingClientRect().top) / PX * 60, rund = m => Math.round(m / STEP) * STEP;
      let y = y0, m = 0, d = 60, b = null, roll = 0, anker = 0, zieht = false;
      const zeigen = () => {
        if (zieht) { const z = rund(min(y)); m = Math.max(0, Math.min(anker, z)); d = Math.max(STEP, Math.min(1440, Math.max(anker, z)) - m); }
        else m = Math.max(0, Math.min(1440 - d, rund(min(y) - 30))); // der Finger hält den Block in der Mitte
        b.style.top = m * PX / 60 + 'px'; b.style.height = d * PX / 60 - 2 + 'px';
        b.firstChild.textContent = hm(m); b.lastChild.textContent = `${hm(m)}–${hm(m + d)}`;
      };
      const start = () => {
        neuer = dragging = true;
        sel = ''; slot = null;
        el.querySelector('.ghost')?.remove();
        b = document.createElement('div');
        b.className = 'zb item neu';
        b.innerHTML = '<time></time><b>Neuer Eintrag</b><span></span>';
        g.querySelector('.zc').append(b);
        navigator.vibrate?.(10);
        roll = setInterval(() => { const r = box.getBoundingClientRect(), v = Math.abs(y - y0) < 12 ? 0 : y < r.top + 30 ? -7 : y > r.bottom - 30 ? 7 : 0; if (v) { box.scrollTop += v; zeigen(); } }, 16);
        zeigen();
      };
      const warten = setTimeout(start, 380);
      const move = ev => {
        if (ev.pointerId !== e.pointerId) return;
        y = ev.clientY;
        if (b) return zeigen();
        if (Math.hypot(ev.clientX - x0, y - y0) <= 8) return;
        clearTimeout(warten);
        if (maus) { zieht = true; anker = Math.max(0, Math.min(1440 - STEP, rund(min(y0)))); start(); } else end({ pointerId: e.pointerId, type: 'pointercancel' });
      };
      const end = ev => {
        if (ev.pointerId !== e.pointerId) return;
        clearTimeout(warten); clearInterval(roll);
        removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
        if (!b) return;
        neuer = dragging = false;
        b.remove();
        const stop = c => { c.stopPropagation(); c.preventDefault(); }; // der Klick danach soll nichts auslösen
        addEventListener('click', stop, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', stop, { capture: true }), 60);
        if (ev.type === 'pointerup') { slot = m; lang = d; localStorage.setItem(GELERNT, '1'); }
        repaint(true);
        if (ev.type === 'pointerup') window.neu.open(S.view, { vz: hm(m), vl: d });
      };
      addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
    }
    el.addEventListener('touchmove', e => { if (neuer) { e.preventDefault(); e.stopPropagation(); } }, { passive: false });
    el.addEventListener('contextmenu', e => { if (e.target.closest('.zg')) e.preventDefault(); });
    document.getElementById('neu')?.addEventListener('close', () => { if (slot != null) { slot = null; repaint(); } });
    // Mit der Maus sofort ziehen, mit dem Finger erst antippen, damit Scrollen möglich bleibt
    el.addEventListener('pointerdown', e => {
      const b = e.target.closest('.zb');
      if (!b && !e.button && e.target.closest('.zg') && !e.target.closest('.ghost')) return halten(e);
      if (!b || e.button || e.target.closest('.tr') || b.classList.contains('fix') || (e.pointerType !== 'mouse' && b.dataset.b !== sel)) return;
      const box = el.querySelector('.zs'), g = el.querySelector('.zg'), cur = split(S.view).timed.find(x => x.id === b.dataset.b);
      if (!cur) return;
      const size = e.target.classList.contains('rs'), kopf = e.target.classList.contains('ro'), y0 = e.clientY - g.getBoundingClientRect().top;
      let y = e.clientY, m = cur.s, d = cur.d, on = false;
      const step = () => {
        const diff = (y - g.getBoundingClientRect().top - y0) / PX * 60;
        if (!on && Math.abs(diff) < 6) return;
        on = dragging = true;
        b.classList.add('drag');
        if (size) { d = Math.max(STEP, Math.min(1440 - cur.s, Math.round((cur.d + diff) / STEP) * STEP)); b.style.height = d * PX / 60 - 2 + 'px'; }
        else if (kopf) { const bis = cur.s + cur.d; m = Math.max(0, Math.min(bis - STEP, Math.round((cur.s + diff) / STEP) * STEP)); d = bis - m; b.style.top = m * PX / 60 + 'px'; b.style.height = d * PX / 60 - 2 + 'px'; }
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
        if (ev.type === 'pointerup' && (m !== cur.s || d !== cur.d)) place(cur.id, m, size || kopf ? d : 0);
        b.classList.remove('drag');
        repaint(true);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', end);
      addEventListener('pointercancel', end);
    });
    setInterval(() => { if (!dragging) tick(el); }, 15e3);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !dragging) tick(el); });
  }
  // Verplante Minuten eines Tages, Gleichzeitiges zählt einmal
  function voll(k) { let n = 0, bis = 0; for (const x of split(k).timed.sort((a, b) => a.s - b.s)) { const e = Math.min(1440, x.s + x.d); n += Math.max(0, e - Math.max(bis, x.s)); bis = Math.max(bis, e); } return n; }
  return { split, lanes, setTrain, voll, len, html, after, bind, click, trainTime, tid, recenter: () => { shownDay = ''; }, busy: () => dragging };
};
