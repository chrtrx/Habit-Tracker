// Woche als Zeitraster (Telefon drei Tage, Tablet sieben) und Jahr mit zwölf Monaten. Lädt nach woche.js.
(() => {
  const { S, pk, key, addD, todayK, render, toast, loadTrain } = window.planer, Z = window.strahl, E = window.eintrag, iv = window.intervals;
  const $ = id => document.getElementById(id), esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const PX = 48, RAND = 46, STEP = 15, WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const hm = m => String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
  const mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), plus = (k, n) => key(addD(pk(k), n)), tage = (a, b) => Math.round((pk(b) - pk(a)) / 864e5);
  const montag = k => plus(k, -((pk(k).getDay() + 6) % 7));

  /* ---- Woche ---- */
  const ART = 'np:wochenansicht', karte = $('cWeek');
  const seg = document.createElement('div'), box = document.createElement('div');
  seg.className = 'seg'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Ansicht der Woche');
  seg.innerHTML = '<button data-an="liste">Tage</button><button data-an="raster">Zeitraster</button>';
  box.className = 'wras'; box.tabIndex = -1;
  const blatt = document.createElement('div');
  blatt.className = 'wn';
  blatt.innerHTML = '<button data-tage="-7" aria-label="Vorherige Woche">‹</button><button data-tage="7" aria-label="Nächste Woche">›</button>';
  blatt.firstChild.after(seg);
  karte.querySelector('.hd').after(blatt, box);
  const raster = () => localStorage.getItem(ART) === 'raster'; // die Tageskarten sind der Standard
  function art() {
    karte.classList.toggle('raster', raster());
    seg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', (b.dataset.an === 'raster') === raster()));
  }
  let anker = '', von = '', n = 3, w = 0, sicht = '', html = '', zug = false, oben = null, faden = 0;
  const breit = () => innerWidth >= 700;

  // Ganztägiges über mehrere Tage wird ein durchgehender Balken
  function balken(alle) {
    const l = [], reihen = [];
    alle.forEach((tag, i) => tag.forEach(x => {
      const id = x.kind === 'cal' ? 'c|' + x.ev.ak : x.id, alt = l.find(b => b.id === id && b.i + b.n === i);
      if (alt) alt.n++; else l.push({ id, x, i, n: 1 });
    }));
    l.sort((a, b) => a.i - b.i || b.n - a.n);
    for (const b of l) { let r = 0; while (reihen[r] > b.i) r++; reihen[r] = b.i + b.n; b.r = r; }
    return l;
  }
  const farbe = x => x.kind === 'train' ? 'var(--train)' : x.color || x.farbe || '#8f6cf0';
  const ring = x => `<button class="rr" data-a="tog" data-id="${esc(x.id)}" aria-label="${esc(x.text)} erledigt" aria-pressed="${!!x.done}"></button>`;
  const was = (x, k) => `class="${x.kind}${x.todo ? ' todo' : ''}${x.done ? ' done' : ''}${x.fixed ? ' fix' : ''}" data-x="${esc(x.kind === 'cal' ? x.ev.ak : x.id)}" data-kind="${x.kind}" data-k="${k}"${x.kind === 'train' ? ` data-name="${esc(x.text)}"` : ''} role="button" tabindex="0"`;
  function tag(k) {
    const t = Z.split(k), lang = [];
    // Der Rest einer Nacht steht als Block am Morgen
    for (const x of t.allDay) x.folgt && x.sub.startsWith('bis ') ? t.timed.push({ ...x, s: 0, d: Math.max(STEP, mins(x.sub.slice(4))), fixed: true }) : lang.push(x);
    return { k, timed: Z.lanes(t.timed), lang: [...lang, ...t.open.filter(x => x.todo || x.kind === 'train')] };
  }
  const block = (x, k) => `<div ${was(x, k)} aria-label="${esc(x.text)}, ${hm(x.s)} bis ${hm(x.s + x.d)}" style="--c:${farbe(x)};top:${x.s * PX / 60}px;height:${Math.max(20, x.d * PX / 60 - 2)}px;left:${x.lane / x.of * 100}%;width:calc(${100 / x.of}% - 2px)">${x.todo ? ring(x) : ''}<b>${esc(x.text)}</b>${x.d >= 60 ? `<small>${x.folgt ? x.sub : hm(x.s)}</small>` : ''}</div>`;

  function malen(neu) {
    if (!raster() || window.app.tab() !== 'woche' || zug || !box.clientWidth) return;
    n = breit() ? 7 : 3;
    w = Math.floor((box.clientWidth - RAND) / n);
    // Der gewählte Tag wurde woanders gewechselt: dorthin springen
    if (sicht !== S.view || !anker) { if (!anker || S.view < anker || S.view > plus(anker, n - 1) || tage(sicht, S.view) % 7 === 0) anker = S.view; sicht = S.view; }
    if (n === 7) anker = montag(anker);
    const start = plus(montag(anker), -7), ende = plus(start, 21), t0 = todayK();
    window.kalender?.ensureMonth(start, ende);
    iv.ensureMonth(start, plus(start, 20));
    const alle = Array.from({ length: 21 }, (_, i) => tag(plus(start, i))), l = balken(alle.map(t => t.lang)), MAX = 3;
    const viel = alle.map((_, i) => l.filter(b => b.i <= i && i < b.i + b.n && b.r >= MAX).length), reihen = Math.min(MAX, Math.max(0, ...l.map(b => b.r + 1))) + (viel.some(Boolean) ? .8 : 0);
    const neuHtml = `<div class="ri" style="width:${RAND + 21 * w}px;--w:${w}px">
      <div class="rh"><i class="re"></i>${alle.map((t, i) => `<button class="rtag${t.k === t0 ? ' now' : ''}${n === 3 || i % 7 === 0 ? ' an' : ''}" data-tag="${t.k}" aria-label="${pk(t.k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })} öffnen">${WD[pk(t.k).getDay()]}<b>${pk(t.k).getDate()}</b></button>`).join('')}
        <div class="rg" style="height:${reihen ? reihen * 24 + 4 : 0}px"><i class="re"></i>${l.filter(b => b.r < MAX).map(b => `<div ${was(b.x, alle[b.i].k)} style="--c:${farbe(b.x)};left:${RAND + b.i * w}px;width:${b.n * w - 3}px;top:${b.r * 24}px">${b.x.todo ? ring(b.x) : ''}<b>${esc(b.x.text)}</b></div>`).join('')}${viel.map((v, i) => v ? `<button class="rv" data-tag="${alle[i].k}" style="left:${RAND + i * w}px" aria-label="${v} weitere, Tag öffnen">+${v}</button>` : '').join('')}</div></div>
      <div class="rb" style="height:${24 * PX}px"><div class="rz" aria-hidden="true">${Array.from({ length: 23 }, (_, i) => `<span style="top:${(i + 1) * PX}px">${hm((i + 1) * 60)}</span>`).join('')}<em hidden></em></div>${alle.map(t => `<div class="rc${t.k === t0 ? ' now' : ''}" data-k="${t.k}">${t.timed.map(x => block(x, t.k)).join('')}${t.k === t0 ? '<u></u>' : ''}</div>`).join('')}</div></div>`;
    if (neuHtml !== html || !box.firstElementChild) { box.innerHTML = html = neuHtml; }
    von = start;
    const ziel = tage(von, anker) * w;
    if (Math.abs(box.scrollLeft - ziel) > 1 && (neu !== 'daten' || !rollt)) box.scrollLeft = ziel;
    jetzt();
    if (oben == null) { // beim ersten Öffnen: heute auf die Uhrzeit, sonst auf den ersten Eintrag
      const da = alle.filter(t => t.k >= anker && t.k < plus(anker, n)), d = new Date(), erst = Math.min(...da.flatMap(t => t.timed.filter(x => x.s > 0).map(x => x.s)));
      oben = Math.max(0, ((da.some(t => t.k === t0) ? d.getHours() * 60 - 60 : isFinite(erst) ? erst - 30 : 450)) * PX / 60);
      box.scrollTop = oben;
    }
  }
  function jetzt() {
    const d = new Date(), y = (d.getHours() * 60 + d.getMinutes()) * PX / 60, u = box.querySelector('.rc u'), e = box.querySelector('.rz em');
    if (!e) return;
    e.hidden = !u;
    if (!u) return;
    u.style.top = e.style.top = y + 'px';
    e.textContent = hm(d.getHours() * 60 + d.getMinutes());
    box.querySelectorAll('.rz span').forEach((s, i) => { s.style.visibility = Math.abs((i + 1) * PX - y) < 14 ? 'hidden' : ''; });
  }
  const bald = () => { cancelAnimationFrame(faden); faden = requestAnimationFrame(() => malen('daten')); };

  // Nach dem Wischen: neuer erster Tag, und die Nachbarwochen liegen wieder links und rechts bereit
  let rollt = false, ruhe = 0, finger = false;
  const fertig = () => {
    clearTimeout(ruhe);
    ruhe = setTimeout(() => {
      if (finger || zug || !box.clientWidth) return; // versteckt springt das Raster auf Anfang
      rollt = false;
      if (!w || !von) return;
      const k = plus(von, Math.max(0, Math.min(21 - n, Math.round(box.scrollLeft / w))));
      if (k === anker) return;
      const andere = montag(k) !== montag(anker);
      anker = k;
      if (S.view < k || S.view > plus(k, n - 1)) { S.view = sicht = k; render(); loadTrain(); }
      if (andere) malen();
    }, 140);
  };
  box.addEventListener('scroll', () => { rollt = true; fertig(); }, { passive: true });
  box.addEventListener('touchstart', () => { finger = true; }, { passive: true });
  for (const t of ['touchend', 'touchcancel']) box.addEventListener(t, () => { finger = false; fertig(); }, { passive: true });

  function oeffnen(el) {
    const { x, kind, k, name } = el.dataset;
    if (kind === 'item') E.oeffne(x);
    else if (kind === 'cal') window.termin.oeffne(k, x);
    else { const b = document.createElement('button'); b.hidden = true; b.dataset.einheit = k; b.dataset.name = name; karte.append(b); b.click(); b.remove(); }
  }
  box.addEventListener('click', e => {
    if (e.target.closest('.rr')) return;
    const t = e.target.closest('[data-tag]'), b = e.target.closest('[data-x]');
    if (t) { S.view = t.dataset.tag; render(); loadTrain(); window.app.show('heute'); }
    else if (b) { e.stopPropagation(); oeffnen(b); }
  });
  box.addEventListener('keydown', e => { const b = e.target.closest('[data-x]'); if (b && !e.target.closest('.rr') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); oeffnen(b); } });

  /* ---- Gedrückt halten: Eintrag verschieben oder auf freier Fläche einen neuen anlegen ---- */
  function ablegen(x, k, nach, m) {
    const wann = `${window.neu.tagName(nach)}, ${hm(m)} Uhr`, sagt = `Verschoben auf ${wann}: ${x.text.slice(0, 40)}`;
    if (x.kind === 'item') { const i = S.items.find(i => i.id === x.id), undo = E.setze(i, { date: nach, time: hm(m), ...(i.todo == null && x.todo ? { todo: true } : {}) }); render(); return toast(sagt, undo); }
    if (x.kind === 'cal') { const s = pk(nach); s.setHours(0, m); return window.termin.aendere(x.ev, { s: +s, e: +s + x.e - x.s0 }, { sagt }); }
    Z.setTrain(Z.tid(nach, x.text), hm(m));
    if (nach !== k) return window.woche.setzen({ k, text: x.text, x: { id: x.pid, time: hm(m) } }, nach);
    toast(sagt, () => { Z.setTrain(x.id, x.time); bald(); });
    bald();
  }
  box.addEventListener('touchmove', e => { if (zug) e.preventDefault(); }, { passive: false });
  box.addEventListener('contextmenu', e => { if (e.target.closest('.rc')) e.preventDefault(); });
  box.addEventListener('pointerdown', e => {
    const el = e.target.closest('.rc [data-x]'), c = e.target.closest('.rc');
    if (!c || e.button || zug || e.target.closest('.rr')) return;
    const k = c.dataset.k, d = el && tag(k).timed.find(x => (x.kind === 'cal' ? x.ev.ak : x.id) === el.dataset.x && !x.fixed), maus = e.pointerType === 'mouse';
    if (el && (!d || d.kind === 'train' && !d.pid)) return;
    const x0 = e.clientX, y0 = e.clientY, len = d ? d.d : 60, g = box.querySelector('.rb');
    const min = y => (y - g.getBoundingClientRect().top) / PX * 60, griff = d ? min(y0) - d.s : 30;
    let x = x0, y = y0, m = 0, l = len, nach = k, bild = null, roll = 0, seite = 0, anf = null;
    const zeigen = () => {
      if (anf != null) { const z = Math.round(min(y) / STEP) * STEP; m = Math.max(0, Math.min(anf, z)); l = Math.max(STEP, Math.min(1440, Math.max(anf, z)) - m); }
      else {
        const i = Math.max(0, Math.min(20, Math.floor((x - g.getBoundingClientRect().left - RAND) / w)));
        nach = plus(von, i);
        m = Math.max(0, Math.min(1440 - (d ? STEP : l), Math.round((min(y) - griff) / STEP) * STEP));
      }
      const ziel = box.querySelector(`.rc[data-k="${nach}"]`);
      if (bild.parentElement !== ziel) ziel.append(bild);
      bild.style.top = m * PX / 60 + 'px'; bild.style.height = Math.max(20, l * PX / 60 - 2) + 'px';
      bild.lastChild.textContent = `${hm(m)}–${hm(m + l)}`;
    };
    const start = () => {
      zug = true;
      box.classList.add('zieht');
      bild = document.createElement('div');
      bild.className = `${d ? d.kind : 'item'} neu`;
      bild.style.setProperty('--c', d ? farbe(d) : '#8f6cf0');
      bild.innerHTML = `<b>${d ? esc(d.text) : 'Neu'}</b><small></small>`;
      el?.classList.add('weg');
      navigator.vibrate?.(10);
      roll = setInterval(() => {
        const r = box.getBoundingClientRect(), kopf = box.querySelector('.rh').offsetHeight, v = Math.abs(y - y0) < 12 ? 0 : y < r.top + kopf + 24 ? -7 : y > Math.min(r.bottom, innerHeight - 90) - 28 ? 7 : 0;
        // Am linken oder rechten Rand geht es nach einem Moment einen Tag weiter
        const s = anf != null || Math.abs(x - x0) < 12 ? 0 : x < r.left + RAND + 14 ? -1 : x > r.right - 16 ? 1 : 0;
        seite = s ? seite + 1 : 0;
        if (seite === 32) { seite = 0; box.scrollLeft = (Math.round(box.scrollLeft / w) + s) * w; }
        if (v) box.scrollTop += v;
        if (v || s) zeigen();
      }, 16);
      zeigen();
    };
    const warten = setTimeout(start, 340);
    const move = a => {
      if (a.pointerId !== e.pointerId) return;
      x = a.clientX; y = a.clientY;
      if (bild) return zeigen();
      if (Math.hypot(x - x0, y - y0) <= 8) return;
      clearTimeout(warten);
      if (maus) { if (!d) anf = Math.max(0, Math.min(1440 - STEP, Math.round(min(y0) / STEP) * STEP)); start(); } else end({ pointerId: e.pointerId, type: 'pointercancel' });
    };
    const end = a => {
      if (a.pointerId !== e.pointerId) return;
      clearTimeout(warten); clearInterval(roll);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      if (!bild) return;
      bild.remove(); el?.classList.remove('weg'); box.classList.remove('zieht');
      zug = finger = false;
      const stop = c => { c.stopPropagation(); c.preventDefault(); }; // der Klick danach soll nichts öffnen
      addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', stop, { capture: true }), 60);
      if (a.type === 'pointerup') { if (!d) window.neu.open(nach, { vz: hm(m), vl: l }); else if (nach !== k || m !== d.s) ablegen(d, k, nach, m); }
      fertig(); bald();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });

  seg.addEventListener('click', e => { const b = e.target.closest('[data-an]'); if (!b) return; localStorage.setItem(ART, b.dataset.an); art(); malen(); });
  new MutationObserver(bald).observe($('week'), { childList: true });
  for (const t of ['kalender', 'bloecke', 'intervals', 'zurueck']) addEventListener(t, bald);
  addEventListener('tab', e => { if (e.detail === 'woche') { oben = null; malen(); } });
  new ResizeObserver(bald).observe(box);
  setInterval(() => { if (!zug) jetzt(); }, 15e3);
  art();

  /* ---- Jahr: zwölf Monate, antippen öffnet den Monat ---- */
  const jahr = document.createElement('section');
  jahr.className = 'card w12'; jahr.id = 'cKal';
  $('cYear').before(jahr);
  let j = +S.view.slice(0, 4);
  function jahrMalen() {
    const t0 = todayK();
    jahr.innerHTML = `<div class="hd"><h2>${j}</h2><div class="nav"><button class="ib" data-j="-1" aria-label="Vorheriges Jahr">‹</button><button class="ib" data-j="1" aria-label="Nächstes Jahr">›</button></div></div>
      <div class="jm">${MON.map((name, m) => {
        const vor = (new Date(j, m, 1).getDay() + 6) % 7, da = t0.startsWith(`${j}-${String(m + 1).padStart(2, '0')}`);
        return `<button data-monat="${j}-${String(m + 1).padStart(2, '0')}" class="${da ? 'now' : ''}" aria-label="${name} ${j}"><b>${name}</b><span aria-hidden="true">${'<i></i>'.repeat(vor)}${Array.from({ length: new Date(j, m + 1, 0).getDate() }, (_, i) => `<i${da && i + 1 === +t0.slice(8) ? ' class="t"' : (i + vor) % 7 > 4 ? ' class="we"' : ''}>${i + 1}</i>`).join('')}</span></button>`;
      }).join('')}</div>`;
  }
  const blaettern = d => { j = Math.max(1970, Math.min(2100, j + d)); jahrMalen(); };
  jahr.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (b?.dataset.j) { blaettern(+b.dataset.j); jahr.querySelector(`[data-j="${b.dataset.j}"]`).focus(); }
    else if (b?.dataset.monat) window.zumMonat(b.dataset.monat);
  });
  let wx = null;
  jahr.addEventListener('touchstart', e => { wx = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  jahr.addEventListener('touchend', e => { if (!wx) return; const dx = e.changedTouches[0].clientX - wx[0], dy = e.changedTouches[0].clientY - wx[1]; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) blaettern(dx < 0 ? 1 : -1); }, { passive: true });
  window.zumJahr = y => { j = y; jahrMalen(); window.app.show('jahr'); };
  addEventListener('tab', e => { if (e.detail === 'jahr') jahrMalen(); });
  jahrMalen();
  window.app.show(window.app.tab(), true); // die neue Karte gehört nur in ihren Bereich
})();
