// Ein Trainingstag im Detail: Tippen auf einen Balken der Karte „Training“ oder auf eine Einheit in der Tagesliste. Lädt nach heute.js.
(() => {
  const iv = window.intervals, { key, addD, pk, loadTrain, toast } = window.planer;
  const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const box = document.createElement('dialog');
  box.id = 'einheit';
  box.setAttribute('aria-labelledby', 'einheitT');
  document.body.append(box);
  let tag = '', nur = '';
  const zahl = (n, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const montag = k => key(addD(pk(k), -((pk(k).getDay() + 6) % 7)));

  function werte(x) {
    const l = [], add = (name, v, unit = '') => l.push(`<div><dt>${name}</dt><dd>${v}${unit && ` <small>${unit}</small>`}</dd></div>`);
    const h = x.secs / 3600, lauf = /lauf|run|gehen|wandern/i.test(x.art), kurz = /schwimm|wasser/i.test(x.art);
    if (x.secs) { const m = Math.round(x.secs / 60); m < 60 ? add('Dauer', m, 'min') : add('Dauer', `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, 'h'); }
    if (x.km) kurz ? add('Strecke', zahl(x.km * 1000), 'm') : add('Strecke', zahl(x.km, 1), 'km');
    if (x.done && x.km && h && !kurz) {
      if (lauf) { const s = Math.round(x.secs / x.km); add('Ø Tempo', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`, '/km'); }
      else add('Ø Tempo', zahl(x.km / h, 1), 'km/h');
    }
    if (x.up) add('Höhenmeter', zahl(x.up), 'm');
    if (x.hr) add('Ø Puls', x.hr);
    if (x.hm) add('Max. Puls', x.hm);
    if (x.w) add('Ø Leistung', x.w, 'W');
    if (x.np) add('Normalisiert', x.np, 'W');
    if (x.load) add('Load', x.load);
    if (x.kcal) add('Energie', zahl(x.kcal), 'kcal');
    return l.length ? `<dl>${l.join('')}</dl>` : '';
  }
  function karte(x) {
    const strava = x.leer && /^\d+$/.test(x.id), vorbei = !x.done && tag < window.planer.todayK();
    const kopf = [x.hand ? 'Erledigt' : x.done ? 'Geschafft' : vorbei ? 'Nicht gemacht' : 'Geplant', x.art !== x.name && x.art, x.time && x.time + ' Uhr'].filter(Boolean).join(', ');
    const soll = x.done && x.soll ? `<p class="mute">Geplant ${x.plan ? `war „${esc(x.plan)}“ mit` : 'waren'} ${iv.dur(x.soll)}.</p>` : '';
    const frei = x.id && (!x.done || x.hand), knopf = (was, t) => `<button class="lk" data-plan="${esc(x.id)}" data-was="${was}">${t}</button>`;
    const tun = frei ? `<div class="tun">${x.hand ? knopf('', 'Wieder offen') : tag <= window.planer.todayK() ? knopf('ok', 'Als erledigt setzen') : ''}${knopf('weg', 'Ausblenden')}</div>` : '';
    return `<article><small${x.done ? ' class="ok"' : ''}>${esc(kopf)}</small><h3>${esc(x.name)}</h3>${werte(x)}${soll}${x.txt ? `<pre>${esc(x.txt)}</pre>` : ''}${x.leer ? '<p class="mute">Diese Einheit kam nur über Strava, und Strava gibt die Werte nicht weiter.</p>' : ''}${strava ? `<a class="lk" href="https://www.strava.com/activities/${x.id}" target="_blank" rel="noopener">In Strava öffnen</a>` : ''}${tun}</article>`;
  }
  function malen() {
    const mon = montag(tag), n = (pk(tag).getDay() + 6) % 7, l = iv.itemsOn(tag).filter(x => !nur || x.name === nur);
    box.innerHTML = `<div class="ek"><button data-um="-1" aria-label="Tag davor"${n ? '' : ' disabled'}>‹</button><h2 id="einheitT">${pk(tag).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</h2><button data-um="1" aria-label="Tag danach"${n < 6 ? '' : ' disabled'}>›</button></div>`
      + (l.length ? l.map(karte).join('') : `<article><p style="margin:0">${iv.weekOf(mon) ? 'Kein Training an diesem Tag.' : 'Das Training lädt noch.'}</p></article>`) + iv.ausgeblendet(tag).map(x => `<p class="aus mute">Ausgeblendet: ${esc(x.name)} <button class="lk" data-plan="${esc(x.id)}" data-was="">Wieder zeigen</button></p>`).join('') + '<button class="add" data-zu>Schließen</button>';
  }
  // Geplante Einheit abhaken oder ausblenden, aus Liste, Zeitstrahl und Details
  document.addEventListener('click', e => {
    const w = e.target.closest?.('[data-plan][data-was]');
    if (!w) return;
    const { plan, was } = w.dataset, los = x => { iv.setze(plan, x); loadTrain(); };
    los(was);
    if (box.open) { nur = ''; malen(); box.querySelector('[data-zu]').focus(); }
    else if (was === 'weg') toast('Im Planer ausgeblendet, in intervals.icu bleibt die Einheit', () => los(''));
  });
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-einheit]');
    if (!b) return;
    tag = b.dataset.einheit; nur = b.dataset.name || '';
    iv.ensureWeek(montag(tag));
    malen();
    if (!box.open) box.showModal();
    box.scrollTop = 0;
  });
  box.addEventListener('click', e => {
    const um = e.target.dataset?.um;
    if (e.target === box || e.target.closest('[data-zu]')) return box.close();
    if (!um) return;
    tag = key(addD(pk(tag), +um)); nur = '';
    malen();
    (box.querySelector(`[data-um="${um}"]:not(:disabled)`) || box.querySelector('[data-zu]')).focus();
  });
  // Frische Werte während die Ansicht offen ist
  addEventListener('intervals', () => { if (box.open) { const y = box.scrollTop, a = document.activeElement?.dataset?.um; malen(); box.scrollTop = y; if (a) box.querySelector(`[data-um="${a}"]`)?.focus(); } });
})();
