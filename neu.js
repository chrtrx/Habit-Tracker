// Eintragen von überall: Vorschläge für Tag und Uhrzeit unter der Eingabe, dazu das + neben der Leiste.
// Lädt vor heute.js, das die Eingabe auf „Heute“ damit bestückt.
window.neu = (() => {
  const E = window.eintrag;
  const { S, key, pk, addD, todayK, render, toast } = window.planer;
  const nah = k => ({ 0: 'heute', 1: 'morgen', '-1': 'gestern' })[Math.round((pk(k) - pk(todayK())) / 864e5)];
  const tagName = k => nah(k) || pk(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const kurz = k => pk(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  const chips = () => `<div class="nc" hidden role="group" aria-label="Wann?"><button type="button" data-w="heute">Heute</button><button type="button" data-w="morgen">Morgen</button><label><span>Anderer Tag</span><input type="date" aria-label="Anderer Tag"></label><button type="button" data-w="ohne">Ohne Datum</button><label class="zeit"><span>Uhrzeit</span><input type="time" aria-label="Uhrzeit"></label><label class="wdh"><span>Wiederholen</span><select aria-label="Wiederholen">${E.wahl(null)}</select></label><label class="kal"><span>Kalender</span><select aria-label="Kalender"></select></label></div>`;

  // Verbindet eine Eingabe mit ihren Vorschlägen. Von Hand gewählt schlägt getippt, getippt schlägt den Vorschlag
  function wire(box, start) {
    const $ = s => box.querySelector(s), input = $('input'), c = $('.nc'), [tag, zeit] = c.querySelectorAll('input'), [wdh, kal] = c.querySelectorAll('select');
    let w = {};
    const jetzt = () => {
      const p = window.lies(input.value || ' '), date = 'd' in w ? w.d : p.date || start();
      // Ein selbst gewählter Tag verschiebt auch „jeden Montag“
      let reg = !date ? null : 'r' in w ? E.regel(w.r, date) : p.reg;
      if (reg && !('r' in w) && w.d && reg.art === 'woche' && reg.tage.length === 1) reg = { ...reg, tage: [(pk(date).getDay() + 6) % 7] };
      return { text: p.text, dur: p.dur, date, time: date ? 'z' in w ? w.z : p.time : '', reg, kal: date && w.k || '' };
    };
    const malen = () => {
      const n = jetzt(), t = todayK(), m = key(addD(pk(t), 1)), on = (b, v) => { b.classList.toggle('on', v); if (b.matches('button')) b.setAttribute('aria-pressed', v); };
      on($('[data-w=heute]'), n.date === t); on($('[data-w=morgen]'), n.date === m); on($('[data-w=ohne]'), !n.date);
      const and = !!n.date && n.date !== t && n.date !== m;
      on(tag.parentElement, and); tag.previousElementSibling.textContent = and ? kurz(n.date) : 'Anderer Tag';
      on(zeit.parentElement, !!n.time); zeit.previousElementSibling.textContent = n.time ? n.time + ' Uhr' : 'Uhrzeit';
      zeit.parentElement.hidden = wdh.parentElement.hidden = !n.date;
      const rw = E.wahlVon(n.reg), rt = n.reg ? E.sagt(n.reg) : 'Wiederholen';
      on(wdh.parentElement, !!n.reg);
      if (wdh.previousElementSibling.textContent !== rt) { wdh.previousElementSibling.textContent = rt; wdh.innerHTML = E.wahl(n.reg); }
      wdh.value = rw;
      const kl = E.kalender(n.kal);
      kal.parentElement.hidden = !n.date || !kl;
      if (kal.last !== kl) { kal.innerHTML = kal.last = kl; kal.previousElementSibling.textContent = n.kal ? kal.selectedOptions[0]?.textContent : 'Kalender'; }
      on(kal.parentElement, !!n.kal);
      if (document.activeElement !== tag) tag.value = n.date || '';
      if (document.activeElement !== zeit) zeit.value = n.time;
    };
    const auf = an => { if (c.hidden === an) { c.hidden = !an; box.classList.toggle('auf', an); } if (an) malen(); };
    const leer = () => { w = {}; input.value = ''; malen(); };
    input.addEventListener('input', malen);
    box.addEventListener('focusin', () => auf(true));
    box.addEventListener('focusout', () => setTimeout(() => { if (!input.value.trim() && !box.contains(document.activeElement)) { w = {}; auf(false); } }, 150));
    c.addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); }); // Tastatur bleibt offen
    c.addEventListener('click', e => {
      const b = e.target.closest('[data-w]');
      if (!b) return;
      w.d = { heute: todayK(), morgen: key(addD(pk(todayK()), 1)), ohne: null }[b.dataset.w];
      malen();
    });
    tag.addEventListener('change', () => { if (tag.value) w.d = tag.value; else delete w.d; malen(); });
    zeit.addEventListener('change', () => { w.z = zeit.value.slice(0, 5); malen(); });
    wdh.addEventListener('change', () => { if (wdh.value !== 'eigen') w.r = wdh.value; malen(); });
    kal.addEventListener('change', () => { w.k = kal.value; malen(); });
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
  box.innerHTML = `<div class="nk"><h2 id="neuT">Neuer Eintrag</h2><button type="button" class="zx" data-zu aria-label="Schließen">×</button></div><form><input id="neuIn" autocomplete="off" enterkeyhint="done" placeholder="Was steht an?" aria-label="Was steht an?">${chips()}<button class="add">Eintragen</button></form>`;
  document.body.append(box);
  let vor = null;
  const start = () => vor || (window.app.tab() === 'heute' && S.view > todayK() ? S.view : todayK()), e1 = wire(box, start);
  function open(k) {
    vor = k || null;
    e1.leer();
    e1.auf(true);
    box.showModal();
    box.querySelector('#neuIn').focus();
  }
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('[data-zu]')) box.close(); });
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
