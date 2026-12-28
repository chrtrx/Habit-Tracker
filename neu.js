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
    <div class="gr"><label class="gtg nurT"><span>Ganztägig</span><input type="checkbox" role="switch" name="ganz" aria-label="Ganztägig"></label><div class="zz vont"><span><i class="nurT">Beginn</i><i class="nurD">Tag</i></span><input type="date" aria-label="Tag"><input type="time" class="zeit" aria-label="Uhrzeit"></div><div class="zz ende nurT"><span>Ende</span><input type="date" name="ed" aria-label="Ende, Tag"><input type="time" name="ez" aria-label="Ende, Uhrzeit"></div></div>
    <div class="gr">${zeile('wdh', 'Wiederholen', 'Nie', `<select aria-label="Wiederholen">${E.wahl(null)}</select>`)}${zeile('kal', 'Kalender', '', '<select aria-label="Kalender"></select>', '<i class="kp" aria-hidden="true"></i>')}${zeile('erin', 'Erinnerung', '', '<select aria-label="Erinnerung"></select>')}</div>
    <div class="gr"><input name="url" inputmode="url" autocapitalize="off" autocomplete="off" maxlength="1000" aria-label="Link" placeholder="Link"><textarea rows="4" maxlength="4000" aria-label="Notizen" placeholder="Notizen"></textarea></div></div>`;

  // Verbindet eine Eingabe mit ihren Vorschlägen. Von Hand gewählt schlägt getippt, getippt schlägt den Vorschlag
  function wire(box, start) {
    const $ = s => box.querySelector(s), input = $('input'), c = $('.nc,.nr'), blatt = c.matches('.nr'), tag = c.querySelector('input[type=date]'), zeit = c.querySelector('input[type=time]'), wdh = c.querySelector('.wdh select'), kal = c.querySelector('.kal select'), dau = c.querySelector('.dau select'), nz = c.querySelector('textarea');
    const [gz, ed, ez, url, ort] = ['ganz', 'ed', 'ez', 'url', 'ort'].map(n => $(`[name=${n}]`)), erin = c.querySelector('.erin select'), T = window.termin;
    const leerText = (e, t) => e.previousElementSibling.dataset.leer ?? t;
    let w = {};
    const jetzt = () => {
      const p = window.lies(input.value || ' '), date = 'd' in w ? w.d : p.date || start();
      // Ein selbst gewählter Tag verschiebt auch „jeden Montag“
      let reg = !date ? null : 'r' in w ? E.regel(w.r, date) : p.reg;
      if (reg && !('r' in w) && w.d && reg.art === 'woche' && reg.tage.length === 1) reg = { ...reg, tage: [(pk(date).getDay() + 6) % 7] };
      const time = date ? 'z' in w ? w.z : p.time || w.vz || '' : '', todo = blatt ? !!w.todo : undefined;
      return { text: p.text, dur: todo ? p.dur : w.l || p.dur || w.vl, notiz: nz?.value, date, todo, time, reg, kal: date && w.k || '', ...(blatt ? { ort: todo ? '' : ort.value, url: T.adresse(url.value) || '', al: time || !todo ? w.al : undefined, lang: !todo && !time ? w.bt || 0 : 0 } : {}) };
    };
    const malen = () => {
      const n = jetzt(), t = todayK(), m = key(addD(pk(t), 1)), on = (b, v) => { b.classList.toggle('on', v); if (b.matches('button')) b.setAttribute('aria-pressed', v); };
      on($('[data-w=heute]'), n.date === t); on($('[data-w=morgen]'), n.date === m); on($('[data-w=ohne]'), !n.date);
      const and = !!n.date && n.date !== t && n.date !== m;
      if (!blatt) {
        on(tag.parentElement, and); tag.previousElementSibling.textContent = and ? kurz(n.date) : 'Anderer Tag';
        on(zeit.parentElement, !!n.time); zeit.previousElementSibling.textContent = n.time ? n.time + ' Uhr' : 'Uhrzeit';
        zeit.parentElement.hidden = !n.date;
      }
      wdh.parentElement.hidden = !n.date;
      const rw = E.wahlVon(n.reg), rt = n.reg ? E.sagt(n.reg) : leerText(wdh, 'Wiederholen');
      on(wdh.parentElement, !!n.reg);
      if (wdh.previousElementSibling.textContent !== rt) { wdh.previousElementSibling.textContent = rt; wdh.innerHTML = E.wahl(n.reg); }
      wdh.value = rw;
      const kl = E.kalender(n.kal);
      kal.parentElement.hidden = !n.date || !kl;
      if (kal.last !== kl) { kal.innerHTML = kal.last = kl; kal.previousElementSibling.textContent = n.kal || blatt ? kal.selectedOptions[0]?.textContent : 'Kalender'; }
      on(kal.parentElement, !!n.kal);
      if (blatt) {
        const f = window.eintragen?.farbe(n.kal || window.kalender?.conf().write), kp = c.querySelector('.kp'), d = n.dur || 30;
        kp.hidden = !f || n.kal === '-'; kp.style.setProperty('--c', f || '');
        wdh.closest('.gr').hidden = !n.date;
        box.classList.toggle('istodo', n.todo);
        gz.checked = !n.time;
        zeit.hidden = !n.date || !n.todo && !n.time;
        ez.hidden = !n.time;
        if (n.date && !w.falsch) { // das Ende folgt dem Beginn, bis es selbst gewählt wird
          const bis = pk(n.date);
          n.time ? bis.setHours(+n.time.slice(0, 2), +n.time.slice(3, 5) + (n.dur || 30)) : bis.setDate(bis.getDate() + (w.bt || 0));
          if (document.activeElement !== ed) ed.value = key(bis);
          if (document.activeElement !== ez) ez.value = bis.toTimeString().slice(0, 5);
        }
        ed.parentElement.classList.toggle('falsch', !!w.falsch && !n.todo);
        box.querySelectorAll('[data-art]').forEach(b => b.setAttribute('aria-pressed', (b.dataset.art === '1') === n.todo));
        const std = n.time ? T.standard() : '', el = T.vorher(w.al === undefined && std ? 'std' : w.al, !n.time, std);
        erin.parentElement.hidden = !n.date || n.todo && !n.time;
        if (erin.last !== el) { erin.innerHTML = erin.last = el; erin.previousElementSibling.textContent = erin.selectedOptions[0]?.textContent; }
        $('.fertig').disabled = !input.value.trim() || !!w.falsch && !n.todo;
      }
      if (document.activeElement !== tag) tag.value = n.date || '';
      if (document.activeElement !== zeit) zeit.value = n.time;
    };
    const auf = an => { if (c.hidden === an) { c.hidden = !an; box.classList.toggle('auf', an); } if (an) malen(); };
    const leer = (v = {}) => { w = v; input.value = ''; if (blatt) nz.value = url.value = ort.value = ''; malen(); };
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
    if (blatt) {
      gz.addEventListener('change', () => {
        const h = Math.min(22, new Date().getHours() + 1);
        w.z = gz.checked ? '' : `${String(h).padStart(2, '0')}:00`;
        if (gz.checked) delete w.l; else w.l = w.l || 60;
        delete w.falsch; delete w.al; malen();
      });
      const ende = () => {
        const n = jetzt();
        if (!ed.value || n.time && !ez.value) return;
        const v = pk(n.date), b = pk(ed.value);
        if (n.time) { v.setHours(+n.time.slice(0, 2), +n.time.slice(3, 5)); b.setHours(+ez.value.slice(0, 2), +ez.value.slice(3, 5)); }
        const d = Math.round((b - v) / (n.time ? 6e4 : 864e5));
        w.falsch = n.time ? d <= 0 : d < 0;
        if (!w.falsch) n.time ? w.l = d : w.bt = d;
        malen();
      };
      ed.addEventListener('change', ende); ez.addEventListener('change', ende);
      erin.addEventListener('change', () => { w.al = T.alWert(erin.value, erin.querySelector('[value=std]')); malen(); });
    }
    // iPad und Rechner öffnen die Auswahl nur auf Zuruf
    for (const i of [tag, zeit, ed, ez]) i?.addEventListener('click', () => { try { i.showPicker?.(); } catch { /* geht dann von selbst */ } });
    return {
      auf, leer, malen,
      // Legt den Eintrag an und sagt, wo er gelandet ist
      rein() {
        if (!input.value.trim() || w.falsch && !w.todo) return null;
        if (blatt && T.adresse(url.value) == null) { toast('Der Link ist keine gültige Adresse', null); return null; }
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
  box.innerHTML = `<div class="bk"><button type="button" data-zu>Abbrechen</button><h2 id="neuT">Neu</h2><button class="fertig" form="neuF">Hinzufügen</button></div><form id="neuF" class="ae">${E.art(false)}<div class="gr"><input id="neuIn" name="t" maxlength="300" autocomplete="off" enterkeyhint="done" placeholder="Titel, z. B. Friseur morgen 16 Uhr" aria-label="Was steht an?"><input name="ort" class="nurT" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="Ort" aria-label="Ort"></div>${zeilen()}</form>`;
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
