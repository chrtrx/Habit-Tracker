// Eintragen von überall: Vorschläge für Tag und Uhrzeit unter der Eingabe, dazu das + neben der Leiste.
// Lädt vor heute.js, das die Eingabe auf „Heute“ damit bestückt.
window.neu = (() => {
  const E = window.eintrag;
  const { S, key, pk, addD, todayK, render, toast } = window.planer;
  const nah = k => ({ 0: 'heute', 1: 'morgen', '-1': 'gestern' })[Math.round((pk(k) - pk(todayK())) / 864e5)];
  const tagName = k => nah(k) || pk(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const kurz = k => pk(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  const chips = () => `<div class="nc" hidden role="group" aria-label="Wann?"><button type="button" data-w="heute">Heute</button><button type="button" data-w="morgen">Morgen</button><label><span>Anderer Tag</span><input type="date" aria-label="Anderer Tag"></label><button type="button" data-w="ohne">Ohne Datum</button><label class="zeit"><span>Uhrzeit</span><input type="time" aria-label="Uhrzeit"></label><label class="wdh"><span>Wiederholen</span><select aria-label="Wiederholen">${E.wahl(null)}</select></label><label class="kal"><span>Kalender</span><select aria-label="Kalender"></select></label></div>`;

  // Dieselbe Auswahl als Zeilen, für das Blatt „Neuer Eintrag“. Das Feld liegt unsichtbar über der ganzen Zeile
  const zeile = (k, t, leer, feld, x = '') => `<label class="${k}"><span>${t}</span>${x}<b data-leer="${leer}">${leer}</b>${feld}</label>`;
  const zeilen = () => `<div class="nr"><div class="drei" role="group" aria-label="Wann?"><button type="button" data-w="heute">Heute</button><button type="button" data-w="morgen">Morgen</button><button type="button" data-w="ohne">Ohne Datum</button></div>
    <div class="gr">${zeile('tag', 'Tag', 'Keiner', '<input type="date" aria-label="Tag">')}${zeile('zeit', 'Uhrzeit', 'Keine', '<input type="time" aria-label="Uhrzeit">')}${zeile('dau', 'Dauer', '', '<select aria-label="Dauer"></select>')}</div>
    <div class="gr">${zeile('wdh', 'Wiederholen', 'Nie', `<select aria-label="Wiederholen">${E.wahl(null)}</select>`)}${zeile('kal', 'Kalender', '', '<select aria-label="Kalender"></select>', '<i class="kp" aria-hidden="true"></i>')}</div>
    <div class="gr"><textarea rows="4" maxlength="2000" aria-label="Notizen" placeholder="Notizen"></textarea></div></div>`;

  // Verbindet eine Eingabe mit ihren Vorschlägen. Von Hand gewählt schlägt getippt, getippt schlägt den Vorschlag
  function wire(box, start) {
    const $ = s => box.querySelector(s), input = $('input'), c = $('.nc,.nr'), blatt = c.matches('.nr'), [tag, zeit] = c.querySelectorAll('input'), wdh = c.querySelector('.wdh select'), kal = c.querySelector('.kal select'), dau = c.querySelector('.dau select'), nz = c.querySelector('textarea');
    const leerText = (e, t) => e.previousElementSibling.dataset.leer ?? t;
    let w = {};
    const jetzt = () => {
      const p = window.lies(input.value || ' '), date = 'd' in w ? w.d : p.date || start();
      // Ein selbst gewählter Tag verschiebt auch „jeden Montag“
      let reg = !date ? null : 'r' in w ? E.regel(w.r, date) : p.reg;
      if (reg && !('r' in w) && w.d && reg.art === 'woche' && reg.tage.length === 1) reg = { ...reg, tage: [(pk(date).getDay() + 6) % 7] };
      return { text: p.text, dur: w.l || p.dur || w.vl, notiz: nz?.value, date, todo: blatt ? !!w.todo : undefined, time: date ? 'z' in w ? w.z : p.time || w.vz || '' : '', reg, kal: date && w.k || '' };
    };
    const malen = () => {
      if (blatt) zeit.previousElementSibling.dataset.leer = w.todo ? 'Keine' : 'Ganztägig';
      const n = jetzt(), t = todayK(), m = key(addD(pk(t), 1)), on = (b, v) => { b.classList.toggle('on', v); if (b.matches('button')) b.setAttribute('aria-pressed', v); };
      on($('[data-w=heute]'), n.date === t); on($('[data-w=morgen]'), n.date === m); on($('[data-w=ohne]'), !n.date);
      const and = !!n.date && n.date !== t && n.date !== m;
      on(tag.parentElement, and); tag.previousElementSibling.textContent = and || blatt && n.date ? (blatt && nah(n.date) ? tagName(n.date).replace(/^./, x => x.toUpperCase()) : kurz(n.date)) : leerText(tag, 'Anderer Tag');
      on(zeit.parentElement, !!n.time); zeit.previousElementSibling.textContent = n.time ? n.time + (blatt ? '' : ' Uhr') : leerText(zeit, 'Uhrzeit');
      zeit.parentElement.hidden = wdh.parentElement.hidden = !n.date;
      const rw = E.wahlVon(n.reg), rt = n.reg ? E.sagt(n.reg) : leerText(wdh, 'Wiederholen');
      on(wdh.parentElement, !!n.reg);
      if (wdh.previousElementSibling.textContent !== rt) { wdh.previousElementSibling.textContent = rt; wdh.innerHTML = E.wahl(n.reg); }
      wdh.value = rw;
      const kl = E.kalender(n.kal);
      kal.parentElement.hidden = !n.date || !kl || !!n.todo;
      if (kal.last !== kl) { kal.innerHTML = kal.last = kl; kal.previousElementSibling.textContent = n.kal || blatt ? kal.selectedOptions[0]?.textContent : 'Kalender'; }
      on(kal.parentElement, !!n.kal);
      if (blatt) {
        const f = window.eintragen?.farbe(n.kal || window.kalender?.conf().write), kp = c.querySelector('.kp'), d = n.dur || 30;
        kp.hidden = !f || n.kal === '-'; kp.style.setProperty('--c', f || '');
        wdh.closest('.gr').hidden = !n.date;
        dau.parentElement.hidden = !n.time || n.todo;
        box.querySelectorAll('[data-art]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.art === '1') === n.todo));
        if (dau.last !== d) { dau.last = d; dau.innerHTML = [...new Set([...E.DAUER, d])].sort((a, b) => a - b).map(m => `<option value="${m}"${m === d ? ' selected' : ''}>${E.lang(m)}</option>`).join(''); dau.previousElementSibling.textContent = E.lang(d); }
        $('.fertig').disabled = !input.value.trim();
      }
      if (document.activeElement !== tag) tag.value = n.date || '';
      if (document.activeElement !== zeit) zeit.value = n.time;
    };
    const auf = an => { if (c.hidden === an) { c.hidden = !an; box.classList.toggle('auf', an); } if (an) malen(); };
    const leer = (v = {}) => { w = v; input.value = ''; if (nz) nz.value = ''; malen(); };
    input.addEventListener('input', malen);
    box.addEventListener('focusin', () => auf(true));
    if (!blatt) box.addEventListener('focusout', () => setTimeout(() => { if (!input.value.trim() && !box.contains(document.activeElement)) { w = {}; auf(false); } }, 150));
    c.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); // Tastatur bleibt offen
    c.addEventListener('click', e => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      w.d = { heute: todayK(), morgen: key(addD(pk(todayK()), 1)), ohne: null }[b.dataset.w];
      if (blatt && !w.d) w.todo = true; // ein Termin braucht einen Tag
      malen();
    });
    if (blatt) box.addEventListener('click', e => {
      const b = e.target.closest('[data-art]');
      if (!b) return;
      w.todo = b.dataset.art === '1';
      if (!w.todo && w.d === null) delete w.d;
      malen();
    });
    tag.addEventListener('change', () => { if (tag.value) w.d = tag.value; else delete w.d; malen(); });
    zeit.addEventListener('change', () => { w.z = zeit.value.slice(0, 5); malen(); });
    wdh.addEventListener('change', () => { if (wdh.value !== 'eigen') w.r = wdh.value; malen(); });
    kal.addEventListener('change', () => { w.k = kal.value; malen(); });
    dau?.addEventListener('change', () => { w.l = +dau.value; malen(); });
    // iPad und Rechner öffnen die Auswahl nur auf Zuruf
    for (const i of [tag, zeit]) i.addEventListener('click', () => { try { i.showPicker?.(); } catch { /* geht dann von selbst */ } });
    return {
      auf, leer, malen,
      // Legt den Eintrag an und sagt, wo er gelandet ist
      rein() {
        if (!input.value.trim()) return null;
        const n = jetzt(), { i, undo } = E.anlegen(n), g = E.gleichzeitig(i);
        render();
        leer();
        return { i, undo, wo: (i.date ? `${n.reg ? E.sagt(n.reg) + ', ab' : 'Eingetragen für'} ${tagName(i.date)}${i.time ? ' um ' + i.time : ''}` : 'Auf deiner Liste, ohne Datum') + (g ? `. ${g}` : ''), eng: !!g };
      }
    };
  }

  /* ---- Fenster, das von jeder Seite aus aufgeht ---- */
  const box = document.createElement('dialog');
  box.id = 'neu';
  box.setAttribute('aria-labelledby', 'neuT');
  box.innerHTML = `<div class="bk"><button type="button" data-zu>Abbrechen</button><h2 id="neuT">Neu</h2><button class="fertig" form="neuF">Hinzufügen</button></div><form id="neuF" class="ae">${E.art(false)}<div class="gr"><input id="neuIn" name="t" maxlength="300" autocomplete="off" enterkeyhint="done" placeholder="Titel, z. B. Friseur morgen 16 Uhr" aria-label="Was steht an?"></div>${zeilen()}</form>`;
  document.body.append(box);
  let vor = null;
  const start = () => vor || (window.app.tab() === 'heute' && S.view > todayK() ? S.view : todayK()), e1 = wire(box, start);
  // v: Vorschlag aus dem Zeitstrahl, { vz: Uhrzeit, vl: Dauer, todo }. Getipptes geht vor
  function open(k, v) {
    vor = k || null;
    e1.leer({ ...v });
    e1.auf(true);
    box.showModal();
    box.scrollTop = 0;
    box.querySelector('#neuIn').focus();
  }
  box.addEventListener('click', e => { if (e.target === box && !box.querySelector('#neuIn').value.trim() && !box.querySelector('textarea').value.trim() || e.target.closest('[data-zu]')) box.close(); /* daneben getippt verwirft nichts */ });
  box.addEventListener('submit', e => {
    e.preventDefault();
    const r = e1.rein();
    if (!r) return;
    box.close();
    toast(r.eng ? r.wo : `${r.wo}: ${r.i.text.slice(0, 40)}`, r.undo);
  });
  const plus = document.createElement('button');
  plus.id = 'plus';
  plus.setAttribute('aria-label', 'Neuer Eintrag');
  plus.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  plus.onclick = () => open();
  document.getElementById('tabs').append(plus);
  return { chips, wire, open, tagName, kurz };
})();
