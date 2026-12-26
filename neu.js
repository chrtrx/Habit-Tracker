// Eintragen von überall: Vorschläge für Tag und Uhrzeit unter der Eingabe, dazu das + neben der Leiste.
// Lädt vor heute.js, das die Eingabe auf „Heute“ damit bestückt.
window.neu = (() => {
  const { S, key, pk, addD, todayK, saveItem, delItem, render, toast } = window.planer;
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const nah = k => ({ 0: 'heute', 1: 'morgen', '-1': 'gestern' })[Math.round((pk(k) - pk(todayK())) / 864e5)];
  const tagName = k => nah(k) || pk(k).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  const kurz = k => pk(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'numeric' });
  const chips = () => `<div class="nc" hidden role="group" aria-label="Wann?"><button type="button" data-w="heute">Heute</button><button type="button" data-w="morgen">Morgen</button><label><span>Anderer Tag</span><input type="date" aria-label="Anderer Tag"></label><button type="button" data-w="ohne">Ohne Datum</button><label class="zeit"><span>Uhrzeit</span><input type="time" aria-label="Uhrzeit"></label></div>`;

  // Verbindet eine Eingabe mit ihren Vorschlägen. Von Hand gewählt schlägt getippt, getippt schlägt den Vorschlag
  function wire(box, start) {
    const $ = s => box.querySelector(s), input = $('input'), c = $('.nc'), [tag, zeit] = c.querySelectorAll('input');
    let w = {};
    const jetzt = () => {
      const p = window.lies(input.value || ' '), date = 'd' in w ? w.d : p.date || start();
      return { text: p.text, dur: p.dur, date, time: date ? 'z' in w ? w.z : p.time : '' };
    };
    const malen = () => {
      const n = jetzt(), t = todayK(), m = key(addD(pk(t), 1)), on = (b, v) => { b.classList.toggle('on', v); if (b.matches('button')) b.setAttribute('aria-pressed', v); };
      on($('[data-w=heute]'), n.date === t); on($('[data-w=morgen]'), n.date === m); on($('[data-w=ohne]'), !n.date);
      const and = !!n.date && n.date !== t && n.date !== m;
      on(tag.parentElement, and); tag.previousElementSibling.textContent = and ? kurz(n.date) : 'Anderer Tag';
      on(zeit.parentElement, !!n.time); zeit.previousElementSibling.textContent = n.time ? n.time + ' Uhr' : 'Uhrzeit';
      zeit.parentElement.hidden = !n.date;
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
    // iPad und Rechner öffnen die Auswahl nur auf Zuruf
    for (const i of [tag, zeit]) i.addEventListener('click', () => { try { i.showPicker?.(); } catch { /* geht dann von selbst */ } });
    return {
      auf, leer, malen,
      // Legt den Eintrag an und sagt, wo er gelandet ist
      rein() {
        if (!input.value.trim()) return null;
        const n = jetzt(), i = { id: uid(), text: n.text, date: n.date, time: n.time, done: false, created: Date.now() };
        if (n.dur) i.dur = n.dur;
        S.items.push(i);
        saveItem(i);
        render();
        leer();
        return { i, wo: i.date ? `Eingetragen für ${tagName(i.date)}${i.time ? ' um ' + i.time : ''}` : 'Auf deiner Liste, ohne Datum' };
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
    toast(`${r.wo}: ${r.i.text.slice(0, 40)}`, () => { S.items = S.items.filter(x => x !== r.i); delItem(r.i); render(); });
  });
  const plus = document.createElement('button');
  plus.id = 'plus';
  plus.setAttribute('aria-label', 'Neuer Eintrag');
  plus.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  plus.onclick = () => open();
  document.getElementById('tabs').append(plus);
  return { chips, wire, open, tagName, kurz };
})();
