// Termine aus dem Apple-Kalender ansehen, ändern und löschen. Lädt nach eintrag.js.
// Jede Änderung ist sofort zu sehen und wird danach an Apple geschickt. Lehnt Apple ab, kommt der alte Stand zurück.
window.termin = (() => {
  const { S, key, pk, addD, toast } = window.planer, K = window.kalender, E = window.eintrag;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const two = n => String(n).padStart(2, '0'), hm = d => `${two(d.getHours())}:${two(d.getMinutes())}`, plus = (k, n) => key(addD(pk(k), n));
  const TEXT = {
    changed: 'Der Termin wurde inzwischen woanders geändert. Du siehst jetzt den neuen Stand.', guests: 'Termine mit Gästen lassen sich nur in Apple ändern.', readonly: 'In diesem Kalender darfst du nichts ändern.',
    login: 'Apple hat das App-Passwort abgelehnt, nichts geändert.', gone: 'Diesen Kalender gibt es nicht mehr.', net: 'Keine Verbindung, nichts geändert.'
  };
  const kennung = e => e?.h ? [e.c, e.h, e.rid ?? ''].join('|') : '';
  // Warum sich ein Termin nicht ändern lässt, leer heißt: geht
  function grund(e) {
    const c = K.calendars().find(x => x.id === e.c);
    if (!K.conf().user || !c || c.link != null || c.host) return 'Kommt aus einem abonnierten Kalender und lässt sich nur dort ändern.';
    if (c.ro) return 'Diesen Kalender darfst du nur ansehen.';
    if (e.g) return 'Hat Gäste. Damit Einladungen stimmen, lässt er sich nur in Apple ändern.';
    return e.h ? '' : 'Wird gerade geladen, gleich lässt er sich ändern.';
  }

  /* ---- Änderungen, die Apple noch nicht zurückgemeldet hat, liegen über den geladenen Terminen ---- */
  const offen = new Map();
  function anwenden(events, at) {
    const gilt = [...offen.entries()].filter(([, o]) => (at || 0) <= o.fertig);
    if (!gilt.length) return events;
    const weg = new Set(gilt.map(x => x[0]));
    return [...events.filter(e => !weg.has(kennung(e))), ...gilt.filter(([, o]) => o.e).map(([, o]) => o.e)];
  }
  function mit(e, n, nach) {
    const o = { ...e };
    for (const f of ['l', 'n', 'url', 'al']) if (f in n) { if (n[f] == null || n[f] === '') delete o[f]; else o[f] = n[f]; }
    o.l ??= '';
    if (n.t) o.t = n.t.slice(0, 200);
    if (n.a) Object.assign(o, { a: true, s: n.a, e: plus(n.b, 1) });
    else if (n.s != null) Object.assign(o, { a: false, s: n.s, e: n.e });
    if (nach) o.c = nach;
    return o;
  }
  const stand = e => ({ t: e.t, s: e.s, e: e.e });
  async function schicke(k) {
    const o = offen.get(k);
    if (!o || o.laeuft) return o?.laeuft;
    clearTimeout(o.uhr);
    return o.laeuft = (async () => {
      let r = true;
      while (o.neu || o.weg) {
        const c = K.conf(), neu = o.neu, nach = o.nach, art = o.weg ? 'weg' : 'setze', ziel = o.e && stand(o.e);
        o.neu = o.nach = null; o.weg = false;
        try {
          const a = await K.post({ user: c.user, pass: c.pass, termin: { calendar: o.c, file: o.h, rid: o.rid, war: o.war, art, ...(neu ? { neu } : {}), ...(nach && nach !== o.c ? { nach } : {}) } });
          o.alt.push({ ics: a.alt, c: o.c, da: nach && nach !== o.c ? nach : '' });
          if (nach) o.c = nach;
          if (ziel) o.war = ziel;
        } catch (e) {
          offen.delete(k);
          K.paint();
          toast(TEXT[e.code] || 'Apple hat die Änderung nicht angenommen, nichts geändert.', null);
          r = false;
          break;
        }
      }
      o.fertig = Date.now();
      o.laeuft = null;
      setTimeout(K.reload, 1500);
      return r;
    })();
  }
  // neu: { t, l, n, url, al, s+e oder a+b (erster und letzter Tag) }, null löscht. warte sammelt schnelle Folgen, z. B. beim Verschieben in Schritten
  function aendere(ev, neu, { nach = '', warte = 0, sagt } = {}) {
    const k = kennung(ev), roh = { ...ev, ...(ev.roh ? { s: ev.roh[0], e: ev.roh[1] } : {}) };
    for (const f of ['roh', 'time', 'o', 'color']) delete roh[f];
    let o = offen.get(k);
    if (!o || o.fertig < Infinity && !o.laeuft) offen.set(k, o = { h: ev.h, rid: ev.rid, c: roh.c, e: roh, war: stand(roh), alt: [], neu: null, fertig: Infinity });
    if (!o.neu && !o.weg) o.vor = { e: o.e, n: o.alt.length };
    const vor = o.vor;
    if (neu) { o.e = mit(o.e, neu, nach); o.neu = { ...o.neu, ...neu }; if (nach) o.nach = nach; if (neu.a) { delete o.neu.s; delete o.neu.e; } else if (neu.s != null) { delete o.neu.a; delete o.neu.b; } }
    else { o.e = null; o.neu = null; o.weg = true; }
    clearTimeout(o.uhr);
    if (warte) o.uhr = setTimeout(schicke, warte, k); else schicke(k);
    K.paint();
    toast(sagt || `${neu ? 'Geändert' : 'Gelöscht'}: ${ev.t.slice(0, 40)}`, () => zurueck(k, o, vor));
  }
  async function zurueck(k, o, vor) {
    if (offen.get(k) !== o) return toast('Rückgängig geht hier nicht mehr', null);
    clearTimeout(o.uhr);
    o.e = vor.e; // gleich wieder zeigen
    o.neu = o.nach = null; o.weg = false;
    K.paint();
    await o.laeuft;
    if (offen.get(k) !== o) return;
    const erste = o.alt[vor.n], letzte = o.alt.at(-1), c = K.conf();
    o.fertig = Infinity;
    try {
      if (erste) await K.post({ user: c.user, pass: c.pass, termin: { calendar: erste.c, file: o.h, art: 'zurueck', ics: erste.ics, ...(o.c !== erste.c ? { nach: o.c } : {}) } });
      if (letzte) o.c = vor.e.c;
      o.alt.length = vor.n;
      o.war = stand(vor.e);
    } catch { offen.delete(k); toast('Rückgängig hat nicht geklappt, du siehst den Stand aus Apple', null); }
    o.fertig = Date.now();
    K.paint();
    setTimeout(K.reload, 1500);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') for (const k of offen.keys()) schicke(k); });

  /* ---- Felder, bei Terminen aus Apple und bei eigenen Einträgen dieselben ---- */
  const VORHER = [['', 'Keine'], [0, 'Zum Beginn'], [5, '5 Minuten vorher'], [10, '10 Minuten vorher'], [15, '15 Minuten vorher'], [30, '30 Minuten vorher'], [60, '1 Stunde vorher'], [120, '2 Stunden vorher'], [1440, '1 Tag vorher'], [2880, '2 Tage vorher'], [10080, '1 Woche vorher']];
  const VORTAG = [['', 'Keine'], [900, 'Am Vortag um 9:00'], [2340, '2 Tage vorher um 9:00'], [9540, '1 Woche vorher um 9:00']];
  function vorher(al, ganz, std) {
    const l = [...(std ? [['std', std]] : []), ...(ganz ? VORTAG : VORHER)], v = String(al ?? '');
    if (!l.some(x => String(x[0]) === v)) l.push([v, `${E.lang(+v)} vorher`]);
    return l.map(([w, n]) => `<option value="${w}"${String(w) === v ? ' selected' : ''}>${n}</option>`).join('');
  }
  // von, bis: Date. Bei ganztägig zählt nur der Tag
  // td: To-do, dann zählen nur Tag und Uhrzeit, beide dürfen leer sein
  const zeiten = (p, ganz, von, bis, td) => `<label class="nurT"><span>Ganztägig</span><input id="${p}G" name="ganz" type="checkbox" role="switch"${ganz ? ' checked' : ''}></label>
    <div class="zz"><span><i class="nurT">Beginn</i><i class="nurD">Tag</i></span><input id="${p}D" name="d" type="date" aria-label="Beginn, Tag" value="${td ? td.d : key(von)}"><input id="${p}Z" name="z" type="time" aria-label="Beginn, Uhrzeit" value="${td ? td.z : hm(von)}"${ganz && !td ? ' hidden' : ''}></div>
    <div class="zz nurT"><span>Ende</span><input id="${p}E" name="ed" type="date" aria-label="Ende, Tag" value="${key(bis)}"><input id="${p}EZ" name="ez" type="time" aria-label="Ende, Uhrzeit" value="${hm(bis)}"${ganz ? ' hidden' : ''}></div>`;
  const wann = (d, z) => { const x = pk(d); if (z) x.setHours(+z.slice(0, 2), +z.slice(3, 5)); return x; };
  // Der Beginn nimmt das Ende mit, wie in Apples Kalender. Liefert null, solange das Ende vor dem Beginn liegt
  function lesen(f) {
    const e = f.elements, ganz = e.ganz.checked;
    if (e.todo?.value === '1') return { todo: true, d: e.d.value, z: e.z.value.slice(0, 5) };
    if (!e.d.value || !e.ed.value || !ganz && (!e.z.value || !e.ez.value)) return null;
    const von = wann(e.d.value, !ganz && e.z.value), bis = wann(e.ed.value, !ganz && e.ez.value);
    return (ganz ? bis >= von : bis > von) ? { ganz, von, bis } : null;
  }
  function verdrahte(f, std) {
    const e = f.elements;
    let alt = lesen(f);
    const pruefe = () => {
      const n = lesen(f), falsch = !n;
      e.ed.closest('.zz').classList.toggle('falsch', falsch);
      const knopf = f.closest('dialog')?.querySelector('.fertig');
      if (knopf) knopf.disabled = falsch || !e.t.value.trim();
      if (e.todo) e.al.closest('label').hidden = !!n?.todo && !n.z;
      if (e.todo && e.kal) e.kal.closest('label').hidden = !!n?.todo && !!window.aufgaben?.ohne();
      if (n) alt = n;
    };
    f.addEventListener('input', pruefe);
    for (const i of [e.d, e.z, e.ed, e.ez]) i.addEventListener('click', () => { try { i.showPicker?.(); } catch { /* geht dann von selbst */ } });
    f.addEventListener('change', x => {
      const n = x.target.name;
      if (n === 'ganz') {
        const g = e.ganz.checked;
        e.z.hidden = e.ez.hidden = g;
        if (!g && alt?.ganz) { const h = Math.min(22, new Date().getHours() + 1); e.z.value = `${two(h)}:00`; e.ez.value = `${two(h + 1)}:00`; }
        e.al.innerHTML = vorher(std && !g ? 'std' : null, g, g ? '' : std);
      } else if ((n === 'd' || n === 'z') && alt && !alt.todo && e.todo?.value !== '1' && e.d.value && (e.ganz.checked || e.z.value)) {
        const von = wann(e.d.value, !e.ganz.checked && e.z.value);
        if (e.ganz.checked) e.ed.value = key(addD(von, Math.round((pk(key(alt.bis)) - pk(key(alt.von))) / 864e5)));
        else { const bis = new Date(+von + (alt.bis - alt.von)); e.ed.value = key(bis); e.ez.value = hm(bis); }
      }
      pruefe();
    });
    pruefe();
  }

  // Umschalten zwischen Termin und To-do: was schon eingetragen ist, bleibt
  function wechsel(f, std) {
    const e = f.elements, td = e.todo.value === '1';
    if (td) { if (e.ganz.checked) e.z.value = ''; e.z.hidden = false; }
    else {
      if (!e.d.value) e.d.value = S.view;
      const g = e.ganz.checked = !e.z.value;
      e.z.hidden = e.ez.hidden = g;
      const von = wann(e.d.value, e.z.value), bis = g ? von : new Date(+von + 36e5);
      e.ed.value = key(bis);
      if (!g) e.ez.value = hm(bis);
      e.al.innerHTML = vorher(std && !g ? 'std' : null, g, g ? '' : std);
    }
    f.dispatchEvent(new Event('input'));
  }
  // Auswahl der Erinnerung: undefined wie eingestellt, null keine, sonst Minuten
  const alWert = (v, std) => v === 'std' ? undefined : v === '' ? std ? null : undefined : +v;
  const standard = () => { const n = window.erinnern?.an(); return n ? `Standard (${n} Min.)` : ''; };

  /* ---- Blatt ---- */
  const { d: blatt } = E.fenster('termin', 'Termin');
  let da = null;
  const kals = id => K.schreibbar().map(x => `<option value="${esc(x.id)}"${x.id === id ? ' selected' : ''}>${esc(x.name)}</option>`).join('');
  const karte = l => `https://maps.apple.com/?q=${encodeURIComponent(l)}`;
  const link = u => /^https?:\/\//i.test(u || '');
  const tag = d => d.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  function spanne(e) {
    if (e.a) { const a = pk(e.s), b = pk(plus(e.e, -1)); return +a >= +b ? `${tag(a)}, ganztägig` : `${tag(a)} bis ${tag(b)}`; }
    const a = new Date(e.s), b = new Date(e.e);
    return key(a) === key(b) ? `${tag(a)}, ${hm(a)} bis ${hm(b)}` : `${tag(a)}, ${hm(a)} bis ${tag(b)}, ${hm(b)}`;
  }
  const punkt = () => { const s = blatt.querySelector('[name=kal]'), c = s && window.eintragen.farbe(s.value); if (s) s.previousElementSibling.style.setProperty('--c', c || ''); };
  function oeffne(k, id) {
    const e = K.onDay(k).find(x => x.ak === id);
    if (!e) return;
    da = e;
    delete blatt.dataset.neu;
    const g = grund(e), c = K.calendars().find(x => x.id === e.c), von = e.a ? pk(e.s) : new Date(e.s), bis = e.a ? pk(plus(e.e, -1)) : new Date(e.e);
    const gehe = `${e.l ? `<a href="${esc(karte(e.l))}" target="_blank" rel="noopener">Ort in Karten öffnen</a>` : ''}${link(e.url) ? `<a href="${esc(e.url)}" target="_blank" rel="noopener">Link öffnen</a>` : ''}`;
    blatt.innerHTML = g ? `<div class="bk"><button type="button" data-zu>Schließen</button><h2 id="terminT">Termin</h2><span></span></div>
      <div class="gr les"><p><b>${esc(e.t)}</b><span>${esc(spanne(e))}</span></p>${e.l ? `<p><small>Ort</small>${esc(e.l)}</p>` : ''}${c ? `<p><small>Kalender</small><span class="kn"><i class="kp" style="--c:${e.color}"></i>${esc(c.name)}</span></p>` : ''}${e.n ? `<div>${E.notiz(e.n)}</div>` : ''}</div>${gehe ? `<div class="gr tun">${gehe}</div>` : ''}<p class="mute gd">${g}</p>`
      : `<div class="bk"><button type="button" data-zu>Abbrechen</button><h2 id="terminT">Termin</h2><button class="fertig" form="teF">Fertig</button></div>
      <form class="ae" id="teF"><div class="gr"><input name="t" maxlength="200" autocomplete="off" enterkeyhint="done" aria-label="Titel" placeholder="Titel" value="${esc(e.t)}"><input name="ort" maxlength="200" autocomplete="off" enterkeyhint="done" aria-label="Ort" placeholder="Ort" value="${esc(e.l)}"></div>
      <div class="gr">${zeiten('te', e.a, von, bis)}</div>
      <div class="gr">${e.rid != null ? '' : `<label class="kal"><span>Kalender</span><i class="kp" aria-hidden="true"></i><select name="kal">${kals(e.c)}</select></label>`}<label><span>Erinnerung</span><select name="al">${vorher(e.al, e.a)}</select></label></div>
      <div class="gr"><input name="url" inputmode="url" autocapitalize="off" autocomplete="off" maxlength="1000" aria-label="Link" placeholder="Link" value="${esc(e.url || '')}"><textarea name="notiz" rows="4" maxlength="4000" aria-label="Notizen" placeholder="Notizen"${e.nl ? ' readonly' : ''}>${esc(e.n || '')}</textarea></div></form>
      ${e.rid != null ? '<p class="mute gd">Gehört zu einer Serie. Änderungen gelten nur für diesen einen Termin.</p>' : ''}
      ${gehe ? `<div class="gr tun">${gehe}</div>` : ''}<div class="gr tun"><button type="button" class="weg" data-tweg>${e.rid != null ? 'Diesen Termin löschen' : 'Termin löschen'}</button></div>`;
    if (!g) { verdrahte(blatt.querySelector('form')); punkt(); }
    if (!blatt.open) blatt.showModal();
    blatt.scrollTop = 0;
    blatt.querySelector('[data-zu]').focus();
  }
  blatt.addEventListener('input', () => { blatt.dataset.neu = 1; punkt(); });
  const adresse = v => { v = v.trim(); return !v || link(v) ? v : /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(v) ? 'https://' + v : null; };
  blatt.addEventListener('submit', x => {
    x.preventDefault();
    const f = x.target, e = f.elements, z = lesen(f), t = e.t.value.trim(), neu = {}, url = adresse(e.url.value);
    if (!z || !t) return;
    if (url == null) return toast('Der Link ist keine gültige Adresse', null);
    if (t !== da.t) neu.t = t;
    if (e.ort.value.trim() !== (da.l || '')) neu.l = e.ort.value.trim();
    if (url !== (da.url || '')) neu.url = url;
    if (!da.nl && e.notiz.value.trim() !== (da.n || '').trim()) neu.n = e.notiz.value.trim();
    const al = e.al.value === '' ? null : +e.al.value;
    if (al !== (da.al ?? null)) neu.al = al;
    if (z.ganz ? !da.a || key(z.von) !== da.s || plus(key(z.bis), 1) !== da.e : da.a || !gleich(z.von, da.s) || !gleich(z.bis, da.e)) Object.assign(neu, z.ganz ? { a: key(z.von), b: key(z.bis) } : { s: +z.von, e: +z.bis });
    const nach = e.kal && e.kal.value !== da.c ? e.kal.value : '';
    blatt.close();
    if (Object.keys(neu).length || nach) aendere(da, neu, { nach });
  });
  const gleich = (d, ms) => Math.floor(d / 6e4) === Math.floor(ms / 6e4); // Sekunden zeigt das Feld nicht
  blatt.addEventListener('click', x => {
    const b = x.target.closest('[data-tweg]');
    if (!b) return;
    if (!b.dataset.sicher) { b.dataset.sicher = 1; b.textContent = 'Wirklich in Apple löschen?'; return; }
    blatt.close();
    aendere(da, null);
  });
  document.addEventListener('click', x => {
    const b = x.target.closest?.('[data-ak]');
    if (b) { x.stopPropagation(); oeffne(b.dataset.k || S.view, b.dataset.ak); }
  }, true);
  document.addEventListener('keydown', x => { if ((x.key === 'Enter' || x.key === ' ') && x.target.matches?.('div[data-ak]')) { x.preventDefault(); x.target.click(); } });

  return { kennung, grund, anwenden, aendere, oeffne, vorher, zeiten, lesen, verdrahte, wechsel, alWert, standard, adresse, karte, link };
})();
