// Woche zum Planen: Einträge gedrückt halten und auf einen anderen Tag ziehen, + legt an diesem Tag etwas an. Lädt nach heute.js.
(() => {
  const { S, pk, render, toast, loadTrain } = window.planer, iv = window.intervals, week = document.getElementById('week');
  const hint = document.createElement('p');
  hint.className = 'mute wtip';
  hint.textContent = 'Zum Ändern antippen, zum Verschieben gedrückt halten und ziehen.';
  const GELERNT = 'planer:woche-gezogen';
  hint.hidden = !!localStorage.getItem(GELERNT); // wer es einmal gemacht hat, braucht den Hinweis nicht mehr
  week.parentElement.before(hint);

  // Der Planer zeichnet die Woche nach jeder Änderung neu, dann kommen die Knöpfe wieder dazu
  function plus() {
    week.querySelectorAll('.wd').forEach(w => {
      if (w.querySelector('.wp')) return;
      const g = w.querySelector('h3 small');
      if (g?.textContent === '0/0') g.textContent = ''; // keine Gewohnheiten, keine Zahl
      w.querySelectorAll('.ev[data-id]').forEach(ev => { const i = S.items.find(x => x.id === ev.dataset.id); ev.classList.toggle('todo', !!i && window.eintrag.istTodo(i)); const t = document.createElement('span'); t.className = 'wk'; t.setAttribute('role', 'checkbox'); t.setAttribute('aria-checked', ev.classList.contains('done')); t.setAttribute('aria-label', 'Erledigt'); ev.append(t); });
      const b = document.createElement('button');
      b.className = 'wp';
      b.textContent = '+';
      b.setAttribute('aria-label', 'Neuer Eintrag am ' + pk(w.dataset.k).toLocaleDateString('de-DE', { weekday: 'long' }));
      w.querySelector('h3').append(b);
    });
  }
  new MutationObserver(plus).observe(week, { childList: true });
  plus();
  week.addEventListener('click', e => {
    const b = e.target.closest('.wp'), ev = e.target.closest('.ev[data-id]');
    if (b) { e.stopPropagation(); window.neu.open(b.closest('.wd').dataset.k); }
    // Der Kreis hakt ab, der Eintrag selbst öffnet sich zum Ändern
    else if (ev && !e.target.closest('.wk')) { e.stopPropagation(); window.eintrag.oeffne(ev.dataset.id); }
  });

  // Was lässt sich verschieben? Eigene Einträge, Termine aus eigenen Apple-Kalendern und geplantes Training
  function was(ev) {
    const k = ev.closest('.wd').dataset.k;
    if (ev.dataset.id) { const i = S.items.find(x => x.id === ev.dataset.id); return i && { k, text: i.text, i }; }
    if (ev.dataset.ak) { const t = window.kalender.onDay(k).find(x => x.ak === ev.dataset.ak); return t && !window.termin.grund(t) && { k, text: t.t, t }; }
    if (!ev.matches('.tr:not(.done)')) return null;
    const n = [...ev.parentElement.querySelectorAll('.tr')].indexOf(ev), t = S.train.filter(x => x.d === k)[n], x = t && iv.itemsOn(k).find(y => !y.done && y.name === t.n && y.id);
    return x && { k, text: x.name, x };
  }
  const am = k => window.neu.tagName(k);
  function setzen(w, k) {
    const alt = w.k;
    localStorage.setItem(GELERNT, '1');
    hint.hidden = true;
    if (w.i) {
      const undo = window.eintrag.setze(w.i, { date: window.planer.key(window.planer.addD(pk(w.i.date), Math.round((pk(k) - pk(alt)) / 864e5))) }); // auch vom zweiten Tag aus
      render();
      return toast(`Auf ${am(k)} verschoben: ${w.text.slice(0, 40)}`, undo);
    }
    if (w.t) { // Termin aus Apple: Uhrzeit und Länge bleiben
      const n = Math.round((pk(k) - pk(alt)) / 864e5), um = ms => { const d = new Date(ms); d.setDate(d.getDate() + n); return +d; }, tag = s => { const d = pk(s); d.setDate(d.getDate() + n); return window.planer.key(d); };
      const bis = w.t.a && pk(w.t.e);
      if (bis) bis.setDate(bis.getDate() - 1);
      return window.termin.aendere(w.t, w.t.a ? { a: tag(w.t.s), b: tag(window.planer.key(bis)) } : { s: um(w.t.s), e: um(w.t.e) }, { sagt: `Auf ${am(k)} verschoben: ${w.text.slice(0, 40)}` });
    }
    const los = (von, nach) => iv.move(w.x.id, von, nach, w.x.time).then(() => { loadTrain(); return true; }, () => false);
    toast('Verschiebe in intervals.icu …', null);
    los(alt, k).then(ok => ok ? toast(`Auf ${am(k)} verschoben, auch in intervals.icu`, () => los(k, alt).then(z => { if (!z) toast('Zurück ging nicht, bitte in intervals.icu prüfen', null); }))
      : toast('intervals.icu hat das nicht angenommen, nichts geändert', null));
  }

  window.woche = { setzen };

  let zug = null;
  // Solange gezogen wird, darf die Seite nicht mitscrollen
  week.addEventListener('touchmove', e => { if (zug?.an) e.preventDefault(); }, { passive: false });
  week.addEventListener('contextmenu', e => { if (e.target.closest('.ev')) e.preventDefault(); });
  week.addEventListener('pointerdown', e => {
    const ev = e.target.closest('.ev');
    if (!ev || e.button || zug) return;
    const w = was(ev);
    if (!w) return;
    const z = zug = { an: false }, x0 = e.clientX, y0 = e.clientY, r = ev.getBoundingClientRect();
    let y = y0, x = x0, bild = null, ziel = null, roll = 0;
    const start = () => {
      z.an = true;
      bild = ev.cloneNode(true);
      bild.className += ' wz';
      Object.assign(bild.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' });
      document.body.append(bild);
      ev.classList.add('weg');
      navigator.vibrate?.(10);
      roll = setInterval(() => { const v = y < 90 ? -8 : y > innerHeight - 130 ? 8 : 0; if (v) { scrollBy(0, v); zeigen(); } }, 16);
      zeigen();
    };
    const zeigen = () => {
      bild.style.transform = `translate(${x - x0}px,${y - y0}px)`;
      const t = document.elementFromPoint(x, y)?.closest('#week .wd') || null;
      if (t !== ziel) { ziel?.classList.remove('ziel'); t?.classList.add('ziel'); ziel = t; }
    };
    const warten = setTimeout(start, 320);
    const move = m => {
      if (m.pointerId !== e.pointerId) return;
      x = m.clientX; y = m.clientY;
      if (z.an) return zeigen();
      const weit = Math.hypot(x - x0, y - y0);
      if (weit > 8) { if (e.pointerType === 'mouse') { clearTimeout(warten); start(); } else end({ pointerId: e.pointerId, type: 'pointercancel' }); }
    };
    const end = m => {
      if (m.pointerId !== e.pointerId) return;
      clearTimeout(warten); clearInterval(roll);
      removeEventListener('pointermove', move); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      zug = null;
      if (!z.an) return;
      const k = ziel?.dataset.k;
      bild.remove(); ziel?.classList.remove('ziel'); ev.classList.remove('weg');
      // Der Klick nach dem Ziehen soll nichts abhaken und keinen Tag öffnen
      const stop = c => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', stop, { capture: true }), 60);
      if (m.type === 'pointerup' && k && k !== w.k) setzen(w, k);
    };
    addEventListener('pointermove', move); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  });
})();
