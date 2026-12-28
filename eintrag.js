// Alles rund um einen einzelnen Eintrag: ändern, wiederholen, suchen. Dazu Gewohnheiten und Ziele bearbeiten.
// Lädt nach kalender.js und vor zeitstrahl.js, neu.js, heute.js und woche.js, die es benutzen.
window.eintrag = (() => {
  const { S, key, pk, addD, todayK, saveItem, delItem, saveHabit, saveGoal, saveDay, day, render, toast } = window.planer;
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const dow = k => (pk(k).getDay() + 6) % 7, plus = (k, n) => key(addD(pk(k), n)), tage = (a, b) => Math.round((pk(b) - pk(a)) / 864e5);
  const und = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l.at(-1);
  const lang = m => m < 60 ? m + ' min' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' h';
  const wieder = id => S.items.find(x => x.id === id);

  /* ---- Ändern ---- */
  const marke = i => `${i.date} ${i.time} ${i.dur || 30}`;
  const ende = i => { const e = pk(i.date); e.setHours(+i.time.slice(0, 2), +i.time.slice(3) + (i.dur || 30)); return +e; };
  const zurueck = (i, alt) => { for (const f in i) if (!(f in alt)) delete i[f]; Object.assign(i, alt); saveItem(i); };
  // Wer Tag oder Uhrzeit ändert, plant neu: Der Haken, den die App selbst gesetzt hat, und „Weg damit“ gelten dann nicht mehr.
  // Liefert die Funktion zum Rückgängigmachen
  // Letzter Tag eines Eintrags über mehrere Tage: mit Uhrzeit folgt er aus der Dauer, ganztägig wandert er mit dem ersten mit
  function ordne(i, alt, neu = {}) {
    if (!i.date || istTodo(i)) delete i.bis;
    else if (i.time) {
      const b = pk(i.date); b.setHours(+i.time.slice(0, 2), +i.time.slice(3) + (i.dur || 30), -1);
      if (key(b) > i.date) i.bis = key(b); else delete i.bis;
    } else if (!('bis' in neu)) {
      if (alt?.time) delete i.bis;
      else if (i.bis && alt?.date && alt.date !== i.date) i.bis = plus(i.bis, tage(alt.date, i.date));
    }
    if (!i.bis || i.bis <= i.date) delete i.bis;
  }
  function setze(i, neu) {
    const alt = { ...i };
    Object.assign(i, neu);
    ordne(i, alt, neu);
    if (i.al === undefined) delete i.al;
    if (!i.ort) delete i.ort;
    if (!i.url) delete i.url;
    if (!i.dur) delete i.dur;
    if (!i.notiz) delete i.notiz;
    if (!i.kal) delete i.kal;
    if (marke(i) !== marke(alt)) {
      if (i.date !== alt.date) delete i.egal;
      if (i.done && alt.auto === marke(alt)) {
        if (i.date && i.time && ende(i) <= Date.now()) i.auto = marke(i); // auch neu geplant schon vorbei
        else { i.done = false; delete i.auto; }
      }
    }
    saveItem(i);
    return () => { zurueck(i, alt); render(); };
  }

  /* ---- Wiederholen: Die Regel liegt in np:serien, die Einträge selbst sind ganz gewöhnliche und stehen einige Wochen voraus im Plan ---- */
  const KEY = 'np:serien';
  const lade = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
  const lege = o => { try { localStorage.setItem(KEY, JSON.stringify(o)); } catch { toast('Speicher voll, die Wiederholung wurde nicht gesichert', null); } };
  const letzter = k => { const d = pk(k); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); };
  function trifft(s, k) {
    if (k < s.ab || s.bis && k > s.bis) return false;
    if (s.art === 'woche') return s.tage.includes(dow(k)) && Math.round(tage(plus(s.ab, -dow(s.ab)), plus(k, -dow(k))) / 7) % (s.n || 1) === 0;
    const t = Math.min(s.tag, letzter(k)) === +k.slice(8); // am 31. heißt in kurzen Monaten am letzten
    return s.art === 'monat' ? t : t && +k.slice(5, 7) === s.monat;
  }
  // Was ein Eintrag an seine Wiederholungen weitergibt
  const art_ = x => Object.fromEntries(['dur', 'notiz', 'kal', 'todo', 'ort', 'url', 'al'].filter(f => x[f] !== undefined && x[f] !== '').map(f => [f, x[f]]));
  const VOR = { woche: 62, monat: 200, jahr: 400 };
  function fuellen() {
    const alle = lade(), t = todayK();
    let neu = 0, anders = false;
    for (const s of Object.values(alle)) {
      const bis = plus(t, VOR[s.art] || 62);
      if (s.voll >= bis) continue;
      const da = new Set(S.items.map(i => i.id));
      let k = s.voll ? plus(s.voll, 1) : s.ab;
      if (k < t && s.voll) k = t; // lange nicht geöffnet: nichts nachtragen
      for (; k <= bis; k = plus(k, 1)) {
        const id = `${s.id}-${k.replace(/-/g, '')}`;
        if (!trifft(s, k) || da.has(id)) continue;
        const i = { id, text: s.text, date: k, time: s.time || '', ...art_(s), done: false, created: Date.now(), serie: s.id };
        if (s.lang) i.bis = plus(k, s.lang);
        ordne(i, null, { bis: i.bis });
        S.items.push(i); saveItem(i); neu++;
      }
      s.voll = bis; anders = true;
    }
    if (anders) lege(alle);
    return neu;
  }
  const regel = (wahl, k) => ({
    tag: { art: 'woche', tage: [0, 1, 2, 3, 4, 5, 6] }, werk: { art: 'woche', tage: [0, 1, 2, 3, 4] }, woche: { art: 'woche', tage: [dow(k)] }, zwei: { art: 'woche', tage: [dow(k)], n: 2 },
    monat: { art: 'monat', tag: +k.slice(8) }, jahr: { art: 'jahr', tag: +k.slice(8), monat: +k.slice(5, 7) }
  })[wahl] || null;
  const wahlVon = s => !s ? '' : s.art !== 'woche' ? s.art : s.tage.length === 7 ? 'tag' : s.tage.join() === '0,1,2,3,4' ? 'werk' : s.tage.length === 1 && (s.n || 1) < 3 ? s.n === 2 ? 'zwei' : 'woche' : 'eigen';
  function sagt(s) {
    if (s.art === 'monat') return `Jeden Monat am ${s.tag}.`;
    if (s.art === 'jahr') return `Jedes Jahr am ${s.tag}.${s.monat}.`;
    const w = wahlVon(s), t = und(s.tage.map(x => KURZ[x]));
    return w === 'tag' ? 'Jeden Tag' : w === 'werk' ? 'Montag bis Freitag' : s.n > 1 ? `Alle ${s.n} Wochen, ${t}` : `Jeden ${t}`;
  }
  const WAHL = [['', 'Nie'], ['tag', 'Jeden Tag'], ['werk', 'Montag bis Freitag'], ['woche', 'Jede Woche'], ['zwei', 'Alle zwei Wochen'], ['monat', 'Jeden Monat'], ['jahr', 'Jedes Jahr']];
  const wahl = (s, w = wahlVon(s)) => (w === 'eigen' ? [...WAHL, ['eigen', sagt(s)]] : WAHL).map(([v, n]) => `<option value="${v}"${v === w ? ' selected' : ''}>${n}</option>`).join('');
  // Der erste Tag ab k, an dem die Regel gilt
  function erster(r, k) { const s = { ...r, ab: k }; for (let n = 0, d = k; n < 800; n++, d = plus(d, 1)) if (trifft(s, d)) return d; return k; }
  const folgende = i => S.items.filter(x => x.serie === i.serie && x !== i && x.date && x.date > (i.date || '') && !x.done);
  const wegMit = l => { const s = new Set(l); S.items = S.items.filter(x => !s.has(x)); l.forEach(delItem); };
  function merke() {
    const items = S.items.map(i => [i, { ...i }]), alt = localStorage.getItem(KEY);
    return () => { // Zustand vor der Änderung wiederherstellen, nur Angefasstes neu schreiben
      const war = new Set(items.map(x => x[0]));
      wegMit(S.items.filter(i => !war.has(i)));
      const da = new Set(S.items);
      for (const [i, a] of items) { if (!da.has(i)) S.items.push(i); if (!da.has(i) || JSON.stringify(i) !== JSON.stringify(a)) zurueck(i, a); }
      alt == null ? localStorage.removeItem(KEY) : localStorage.setItem(KEY, alt);
      render();
    };
  }
  // Aus einem Eintrag wird der erste einer Serie
  function starte(i, r) {
    const alle = lade(), id = 's' + uid();
    alle[id] = { id, text: i.text, time: i.time || '', ...art_(i), ...(i.bis && !i.time ? { lang: tage(i.date, i.bis) } : {}), ...r, ab: i.date, voll: i.date };
    lege(alle);
    i.serie = id;
    saveItem(i);
    fuellen();
  }
  function beende(i) { // alles nach diesem Eintrag entfällt
    const alle = lade(), s = alle[i.serie];
    wegMit(folgende(i));
    if (s) { if (s.ab >= i.date) delete alle[s.id]; else { s.bis = plus(i.date, -1); s.voll = '9999-12-31'; } lege(alle); }
  }
  // Offene Folgen einer Serie zählen nur einmal
  const doppelt = (i, bis) => !!i.serie && S.items.some(x => x.serie === i.serie && x !== i && x.date > i.date && x.date <= bis);

  // To-do oder Termin? Ältere Einträge ohne Angabe zählen ohne Uhrzeit als To-do
  function istTodo(i) { return i.todo ?? !i.time; }
  function anlegen({ text, date, time, dur, reg, kal, notiz, todo, ort, url, al, lang }) {
    const undo = merke(), i = { id: uid(), text, date: reg ? erster(reg, date) : date, time: time || '', done: false, created: Date.now() };
    if (dur) i.dur = dur;
    i.todo = todo ?? !i.time;
    if (kal && i.date) i.kal = kal;
    if (notiz?.trim()) i.notiz = notiz.trim();
    if (ort?.trim()) i.ort = ort.trim();
    if (url) i.url = url;
    if (al !== undefined && i.date) i.al = al;
    if (lang && i.date && !i.time) i.bis = plus(i.date, lang);
    ordne(i, null, { bis: i.bis });
    S.items.push(i);
    saveItem(i);
    if (reg) starte(i, reg);
    return { i, undo };
  }

  // Was läuft zur gleichen Zeit?
  function gleichzeitig(i) {
    if (!i.date || !i.time || !window.tagesplan) return '';
    const min = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), a = min(i.time), b = a + (i.dur || 30), t0 = +pk(i.date);
    const x = window.tagesplan(i.date).find(x => {
      if (x.id === i.id || x.done || !/^\d\d:/.test(x.time || '')) return false;
      const s = min(x.time), e = x.kind === 'cal' ? Math.round((x.e - t0) / 6e4) : s + (x.kind === 'train' ? Math.max(15, (x.secs || 1800) / 60) : x.dur || 30);
      return s < b && e > a;
    });
    return x ? `Gleichzeitig: ${x.text.slice(0, 30)}, ${x.time}` : '';
  }

  /* ---- Formular, im Tagesplan und im Fenster dasselbe ---- */
  // Apple-Kalender für einen Eintrag, leer heißt wie in den Einstellungen
  function kalender(k = '') {
    const z = window.eintragen?.ziele();
    if (!z) return '';
    const l = [['', z.std ? `Standard (${z.std})` : 'Nicht übertragen'], ...z.l.map(x => [x.id, x.name]), ...(z.std ? [['-', 'Nicht übertragen']] : [])];
    if (!l.some(x => x[0] === k)) l.push(k === '-' ? ['-', 'Nicht übertragen'] : [k, 'Nicht mehr vorhanden']);
    return l.map(([v, n]) => `<option value="${esc(v)}"${v === k ? ' selected' : ''}>${esc(n)}</option>`).join('');
  }
  const DAUER = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480];
  const art = todo => `<div class="drei art" role="group" aria-label="Art"><button type="button" data-art="0" aria-pressed="${!todo}">Termin</button><button type="button" data-art="1" aria-pressed="${!!todo}">To-do</button></div>`;
  const zeile = (t, h, x = '') => `<label${x}><span>${t}</span>${h}</label>`;
  function form(id, p = 'ae') {
    const i = wieder(id);
    if (!i) return '';
    const s = lade()[i.serie], kal = kalender(i.kal), td = istTodo(i), T = window.termin, ganz = !i.time, std = ganz && !td ? '' : T.standard();
    const von = pk(i.date || S.view); if (i.time) von.setHours(+i.time.slice(0, 2), +i.time.slice(3, 5));
    const bis = i.time ? new Date(von) : pk(i.bis || i.date || S.view); if (i.time) bis.setMinutes(bis.getMinutes() + (i.dur || 30));
    return `<form class="ae${td ? ' istodo' : ''}" id="${p}F" data-af="${esc(id)}">${art(td)}<input type="hidden" name="todo" value="${td ? 1 : 0}"><div class="gr"><input id="${p}T" name="t" maxlength="300" autocomplete="off" enterkeyhint="done" aria-label="Titel" placeholder="Titel" value="${esc(i.text)}"><input name="ort" class="nurT" maxlength="200" autocomplete="off" enterkeyhint="done" aria-label="Ort" placeholder="Ort" value="${esc(i.ort || '')}"></div>
      <div class="gr">${T.zeiten(p, ganz, von, bis, td && { d: i.date || '', z: i.time || '' })}</div>
      <div class="gr">${zeile('Wiederholen', `<select id="${p}W" name="w">${wahl(s)}</select>`)}${kal ? zeile('Kalender', `<i class="kp" aria-hidden="true"></i><select id="${p}K" name="kal">${kal}</select>`, ' class="kal"') : ''}${zeile('Erinnerung', `<select id="${p}R" name="al" data-std="${esc(T.standard())}">${T.vorher(i.al === undefined && std ? 'std' : i.al, ganz && !td, std)}</select>`)}${s ? zeile('Auch alle folgenden ändern', `<input id="${p}A" name="a" type="checkbox" role="switch">`) : ''}</div>
      <div class="gr"><input name="url" inputmode="url" autocapitalize="off" autocomplete="off" maxlength="1000" aria-label="Link" placeholder="Link" value="${esc(i.url || '')}"><textarea id="${p}N" name="notiz" rows="4" maxlength="4000" aria-label="Notizen" placeholder="Notizen">${esc(i.notiz)}</textarea></div></form>`;
  }
  // Notiz zum Lesen, Adressen darin lassen sich antippen
  const notiz = t => t ? `<p class="nz" tabindex="0">${String(t).split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((x, n) => n % 2 ? `<a href="${esc(x)}" target="_blank" rel="noopener">${esc(x.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : esc(x)).join('')}</p>` : '';
  // Ort und Link zum Antippen
  const mehr = i => i?.ort || i?.url ? `<p class="nz">${[i.ort && `<a href="${esc(window.termin.karte(i.ort))}" target="_blank" rel="noopener">${esc(i.ort)}</a>`, window.termin.link(i.url) && `<a href="${esc(i.url)}" target="_blank" rel="noopener">${esc(i.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 50))}</a>`].filter(Boolean).join('<br>')}</p>` : '';
  const uhr = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  function speichern(f) {
    const i = wieder(f.dataset.af), e = f.elements, text = e.t.value.trim(), T = window.termin, z = T.lesen(f), url = T.adresse(e.url.value);
    if (!i || !text || !z) return false;
    if (url == null) { toast('Der Link ist keine gültige Adresse', null); return false; }
    const todo = !!z.todo, time = todo ? z.z : z.ganz ? '' : uhr(z.von), s = lade()[i.serie], war = wahlVon(s), w = e.w.value;
    const dur = todo ? i.dur || 30 : z.ganz ? i.dur || 30 : Math.round((z.bis - z.von) / 6e4);
    const nz = {}, wert = (n, v, a) => { if (v !== a) nz[n] = v; }; // bei Serien nur weitergeben, was sich geändert hat
    wert('notiz', e.notiz.value.trim(), i.notiz || '');
    if (e.kal) wert('kal', e.kal.value, i.kal || '');
    if (!todo) wert('ort', e.ort.value.trim(), i.ort || '');
    wert('url', url, i.url || '');
    const al = T.alWert(e.al.value, e.al.querySelector('[value=std]'));
    if (al !== i.al && !(al === undefined && i.al === null)) nz.al = al;
    const date = todo ? z.d || (time || w ? S.view : null) : key(z.von), lang = !todo && z.ganz ? tage(date, key(z.bis)) : 0;
    if (i.todo != null || todo !== istTodo(i) || todo !== !time) nz.todo = todo;
    const undo = merke();
    const neu = { text, date, time: date ? time : '', ...(i.dur || dur !== 30 ? { dur } : {}), ...(lang || i.bis ? { bis: lang ? plus(date, lang) : '' } : {}), ...nz };
    // Nur Text, Uhrzeit oder Dauer neu: die folgenden bleiben, wo sie sind, auch verschobene und gelöschte
    const gleich = !!s && !!e.a?.checked && w === war && date === i.date;
    // Anderer Tag oder andere Wiederholung: ab hier beginnt eine neue Serie
    const alle = !!s && !gleich && (e.a?.checked || w !== war);
    if (gleich) { const o = lade(), z = o[s.id]; Object.assign(z, { text, time: neu.time, ...(neu.dur ? { dur: neu.dur } : {}), ...nz, lang }); lege(o); folgende(i).forEach(x => setze(x, { text, time: neu.time, ...(neu.dur ? { dur: neu.dur } : {}), ...('bis' in neu ? { bis: lang ? plus(x.date, lang) : '' } : {}), ...nz })); }
    if (alle) beende(i);
    setze(i, neu);
    if (alle) delete i.serie;
    if (w && (alle || !s) && date) {
      const r = w === 'eigen' ? { art: s.art, tage: s.tage, ...(s.n ? { n: s.n } : {}) } : regel(w, date);
      starte(i, r);
    } else if (alle) saveItem(i);
    render();
    const g = gleichzeitig(i);
    toast(g || (w && w !== war ? `${sagt(lade()[i.serie])}: ${text.slice(0, 40)}` : (alle || gleich) && w ? 'Alle folgenden geändert' : 'Geändert: ' + text.slice(0, 40)), undo);
    return true;
  }
  function serieWeg(id) {
    const i = wieder(id);
    if (!i) return;
    const undo = merke();
    beende(i);
    wegMit([i]);
    render();
    toast('Wiederholung beendet: ' + i.text.slice(0, 40), undo);
  }

  /* ---- Fenster ---- */
  const kopf = (id, t) => `<div class="nk"><h2 id="${id}">${t}</h2><button type="button" class="zx" data-zu aria-label="Schließen">×</button></div>`;
  function fenster(id, titel) {
    const d = document.createElement('dialog');
    d.id = id;
    d.className = 'fen';
    d.setAttribute('aria-labelledby', id + 'T');
    d.addEventListener('click', e => { if (e.target === d && !d.dataset.neu || e.target.closest('[data-zu]')) d.close(); /* daneben getippt verwirft nichts Geändertes */ });
    document.body.append(d);
    return { d, zeige: h => { d.innerHTML = kopf(id + 'T', titel) + h; if (!d.open) d.showModal(); } };
  }
  // Aufgebaut wie das Bearbeiten in Apples Kalender: oben Abbrechen und Fertig, darunter Zeilen in Gruppen, Löschen ganz unten
  const blatt = fenster('eintrag', 'Eintrag');
  const punkt = () => { const k = $('beK'), c = k && (window.eintragen.farbe(k.value) || !k.value && window.eintragen.farbe(window.kalender.conf().write)); if (k) { k.previousElementSibling.hidden = !c; k.previousElementSibling.style.setProperty('--c', c || ''); } };
  function oeffne(id, notiz) {
    const i = wieder(id);
    if (!i) return;
    blatt.d.innerHTML = `<div class="bk"><button type="button" data-zu>Abbrechen</button><h2 id="eintragT">Eintrag</h2><button class="fertig" form="beF">Fertig</button></div>${form(id, 'be')}
      <div class="gr tun"><button data-er="${esc(id)}">${i.done ? 'Wieder offen' : 'Als erledigt markieren'}</button>${i.date && (i.date !== S.view || window.app.tab() !== 'heute') ? `<button data-tag="${i.date}">Diesen Tag öffnen</button>` : ''}</div>
      <div class="gr tun"><button class="weg" data-lo="${esc(id)}">Eintrag löschen</button>${lade()[i.serie] ? `<button class="weg" data-serie-weg="${esc(id)}">Diesen und alle folgenden löschen</button>` : ''}</div>`;
    delete blatt.d.dataset.neu;
    window.termin.verdrahte($('beF'), $('beR').dataset.std);
    punkt();
    if (!blatt.d.open) blatt.d.showModal();
    blatt.d.scrollTop = 0;
    (notiz ? $('beN') : blatt.d.querySelector('[data-zu]')).focus(); // sonst nicht gleich die Tastatur öffnen
  }
  blatt.d.addEventListener('click', e => {
    const b = e.target.closest('[data-art]');
    if (!b) return;
    const f = $('beF'), an = b.dataset.art === '1';
    f.elements.todo.value = b.dataset.art;
    f.classList.toggle('istodo', an);
    window.termin.wechsel(f, f.elements.al.dataset.std);
    f.querySelectorAll('[data-art]').forEach(x => x.setAttribute('aria-pressed', x === b));
    blatt.d.dataset.neu = 1;
  });
  blatt.d.addEventListener('input', () => { blatt.d.dataset.neu = 1; punkt(); });
  const zumTag = k => { S.view = k; render(); window.planer.loadTrain(); window.app.show('heute'); };
  blatt.d.addEventListener('submit', e => { e.preventDefault(); if (speichern(e.target)) blatt.d.close(); });
  blatt.d.addEventListener('click', e => {
    const b = e.target.closest('button')?.dataset;
    if (!b) return;
    if (b.er) { const i = wieder(b.er), alt = { ...i }; i.done = !i.done; saveItem(i); render(); toast(i.done ? 'Erledigt: ' + i.text.slice(0, 40) : 'Wieder offen', () => { zurueck(i, alt); render(); }); }
    else if (b.tag) zumTag(b.tag);
    else if (b.lo) { const i = wieder(b.lo), undo = merke(); wegMit([i]); render(); toast('Gelöscht: ' + i.text.slice(0, 40), undo); }
    else if (b.serieWeg) serieWeg(b.serieWeg);
    else return;
    blatt.d.close();
  });

  /* ---- Suche über alle Tage, die Liste und die geladenen Termine ---- */
  const suche = fenster('suche', 'Suchen');
  let termine = [];
  const glatt = t => String(t).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const wann = (k, t) => `${pk(k).toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long', ...(k.slice(0, 4) === todayK().slice(0, 4) ? {} : { year: 'numeric' }) })}${t ? ', ' + t : ''}`;
  function finde(q) {
    const w = glatt(q).split(/\s+/).filter(Boolean), t = todayK(), passt = x => { const g = glatt(x); return w.every(y => g.includes(y)); };
    if (!w.length) return [];
    const gesehen = new Set(), l = S.items.filter(i => passt(i.text + ' ' + (i.notiz || ''))).map(i => ({ id: i.id, t: i.text, k: i.date || '', z: i.time, done: i.done, serie: i.serie }));
    const alle = [...l, ...termine.filter(x => passt(x.t))];
    const kommt = alle.filter(x => x.k >= t).sort((a, b) => (a.k + (a.z || '99')).localeCompare(b.k + (b.z || '99'))).filter(x => !x.serie || !gesehen.has(x.serie) && gesehen.add(x.serie)); // Serien nur einmal
    const war = alle.filter(x => x.k && x.k < t).sort((a, b) => b.k.localeCompare(a.k));
    return [['Kommt noch', kommt], ['Liste ohne Datum', alle.filter(x => !x.k)], ['Vorbei', war]].filter(x => x[1].length);
  }
  function treffer() {
    const q = $('suIn').value.trim(), r = finde(q);
    $('suE').innerHTML = !q ? '<p class="mute">Findet Einträge an allen Tagen und Termine der nächsten Wochen.</p>' : !r.length ? `<p class="mute">Nichts gefunden zu „${esc(q)}“.</p>` : r.map(([n, l]) => `<h3>${n}</h3><ul>${l.slice(0, 20).map(x => `<li><button ${x.id ? `data-i="${esc(x.id)}"` : `data-k="${x.k}" data-term="${esc(x.ak)}"`}${x.done ? ' class="done"' : ''}><b>${esc(x.t)}</b><small>${x.k ? wann(x.k, x.z) : 'Ohne Datum'}${x.id ? '' : ', Kalender'}${x.serie ? ', wiederholt sich' : ''}</small></button></li>`).join('')}</ul>${l.length > 20 ? `<p class="mute">und ${l.length - 20} weitere, such genauer</p>` : ''}`).join('');
  }
  function suchen() {
    termine = [];
    if (window.kalender.calendars().length) for (let n = -31, t = todayK(); n <= 62; n++) { const k = plus(t, n); for (const e of window.kalender.onDay(k)) if (!e.time.startsWith('bis') && (!e.a || k === e.s || !n)) termine.push({ t: e.t, k, z: e.time, ak: e.ak }); }
    suche.zeige('<input id="suIn" type="search" autocomplete="off" enterkeyhint="search" placeholder="z. B. Zahnarzt" aria-label="Suchen"><div id="suE" aria-live="polite"></div>');
    treffer();
    $('suIn').focus();
  }
  suche.d.addEventListener('input', treffer);
  suche.d.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'suIn') { e.preventDefault(); e.target.blur(); } });
  suche.d.addEventListener('click', e => {
    const b = e.target.closest('[data-i],[data-k]');
    if (!b) return;
    suche.d.close();
    b.dataset.i ? oeffne(b.dataset.i) : b.dataset.term ? window.termin.oeffne(b.dataset.k, b.dataset.term) : zumTag(b.dataset.k);
  });
  const LUPE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>';
  const knopf = document.createElement('button');
  knopf.id = 'suBtn';
  knopf.className = 'ib';
  knopf.setAttribute('aria-label', 'Suchen');
  knopf.innerHTML = LUPE;
  knopf.onclick = suchen;
  $('setBtn').before(knopf);

  /* ---- Gewohnheiten und Ziele bearbeiten, statt sie löschen und neu anlegen zu müssen ---- */
  const bearb = fenster('bearb', 'Bearbeiten');
  let was = null;
  const pausen = h => Object.keys(S.days).filter(k => k >= todayK() && S.days[k].pause?.[h.id]).sort();
  function gewohnheit(h) {
    was = { h };
    const p = pausen(h);
    bearb.zeige(`<form><input name="t" maxlength="80" autocomplete="off" aria-label="Name der Gewohnheit" value="${esc(h.name)}"><p class="mute">An diesen Tagen</p><div class="chips" role="group" aria-label="Wochentage">${KURZ.map((w, i) => `<button type="button" class="chip${h.days.includes(i) ? ' on' : ''}" data-wt="${i}" aria-pressed="${h.days.includes(i)}">${w}</button>`).join('')}</div>
      <p class="mute">${p.length ? `Setzt aus bis ${wann(p.at(-1))}. Deine Serie bleibt so lange stehen.` : 'Krank oder im Urlaub? Aussetzen hält deine Serie an, statt sie zu beenden.'}</p><div class="acts">${p.length ? '<button type="button" data-pause="0">Wieder aufnehmen</button>' : '<button type="button" data-pause="1">Heute aussetzen</button><button type="button" data-pause="7">7 Tage</button><button type="button" data-pause="14">14 Tage</button>'}</div>
      <button class="add">Speichern</button><button type="button" class="serweg" data-hweg>Gewohnheit löschen</button></form>`);
    bearb.d.querySelector('[data-zu]').focus();
  }
  function ziel(g) {
    was = { g };
    bearb.zeige(`<form><input name="t" maxlength="120" autocomplete="off" aria-label="Name des Ziels" value="${esc(g.title)}"><button class="add">Speichern</button><button type="button" class="serweg" data-hweg>Ziel löschen</button></form>`);
    bearb.d.querySelector('[data-zu]').focus();
  }
  bearb.d.addEventListener('submit', e => {
    e.preventDefault();
    const t = e.target.elements.t.value.trim(), { h, g } = was, l = [...bearb.d.querySelectorAll('.chip.on')].map(b => +b.dataset.wt);
    if (!t) return;
    if (h) {
      if (!l.length) return toast('Wähle mindestens einen Tag', null);
      const alt = { name: h.name, days: h.days };
      h.name = t; h.days = l; saveHabit(h);
      toast('Gewohnheit geändert', () => { Object.assign(h, alt); saveHabit(h); render(); });
    } else { const alt = g.title; g.title = t; saveGoal(g); toast('Ziel geändert', () => { g.title = alt; saveGoal(g); render(); }); }
    bearb.d.close();
    render();
  });
  bearb.d.addEventListener('click', e => {
    const b = e.target.closest('button'), { h, g } = was || {};
    if (!b) return;
    if (b.dataset.wt) { const an = b.classList.toggle('on'); b.setAttribute('aria-pressed', an); }
    else if (b.dataset.pause) {
      const n = +b.dataset.pause, t = todayK(), l = n ? Array.from({ length: n }, (_, i) => plus(t, i)) : pausen(h);
      for (const k of l) { const d = day(k); d.pause = { ...d.pause }; n ? d.pause[h.id] = 1 : delete d.pause[h.id]; saveDay(k); }
      bearb.d.close();
      render();
      toast(n ? `${h.name} setzt aus${n > 1 ? ` für ${n} Tage` : ', nur heute'}` : `${h.name} läuft wieder`, null);
    } else if (b.dataset.hweg != null) {
      bearb.d.close();
      // Den vorhandenen Weg zum Löschen nutzen, samt Rückgängig
      const x = document.createElement('button');
      x.dataset.a = h ? 'hdel' : 'gdel'; x.dataset.id = (h || g).id; x.hidden = true;
      document.body.append(x); x.click(); x.remove();
    }
  });
  // Der Planer zeichnet beide Karten neu, dann wird aus dem Löschen-Kreuz ein Stift
  const STIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4L16 5l3 3L8 19zM14 7l3 3"/></svg>';
  function stifte() {
    document.querySelectorAll('#habits [data-a=hdel],#goals [data-a=gdel]').forEach(b => { b.dataset.be = b.dataset.a; delete b.dataset.a; b.innerHTML = STIFT; b.classList.add('stift'); b.setAttribute('aria-label', b.dataset.be === 'hdel' ? 'Gewohnheit bearbeiten' : 'Ziel bearbeiten'); });
    document.querySelectorAll('#habits [data-a=hab]').forEach(b => { const p = !!S.days[b.dataset.k]?.pause?.[b.dataset.id]; b.classList.toggle('pau', p); if (p) b.setAttribute('aria-label', b.getAttribute('aria-label') + ', setzt aus'); });
  }
  const mo = new MutationObserver(stifte);
  for (const id of ['habits', 'goals']) mo.observe($(id), { childList: true });
  stifte();
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-be]');
    if (b) b.dataset.be === 'hdel' ? gewohnheit(S.habits.find(h => h.id === b.dataset.id)) : ziel(S.goals.find(g => g.id === b.dataset.id));
  });
  // Tage, die noch kommen, lassen sich nicht schon abhaken
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-a=hab]');
    if (b && b.dataset.k > todayK() && !S.days[b.dataset.k]?.hab?.[b.dataset.id]) { e.stopPropagation(); e.preventDefault(); toast('Dieser Tag kommt erst noch', null); }
  }, true);

  if (fuellen()) render();
  addEventListener('zurueck', () => { if (fuellen()) render(); });
  return { mehr, fenster, weg: wegMit, istTodo, art, DAUER, lang, notiz, kalender, setze, form, speichern, serieWeg, oeffne, suchen, anlegen, regel, wahlVon, sagt, wahl, doppelt, gleichzeitig, marke, merke, fuellen, serie: i => lade()[i.serie] || null, lupe: LUPE };
})();
