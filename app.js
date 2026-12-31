// App-Schicht: Tabs, Tageswechsel, Backup, Offline. Greift nur über IDs auf den Planer zu.
(() => {
  const $ = id => document.getElementById(id);
  let tab;
  const TABS = [
    ['heute', 'Heute', [], '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'],
    ['woche', 'Woche', ['cWeek'], '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
    ['koerper', 'Körper', ['cBereit', 'cErh', 'cForm', 'cVital', 'cTrain', 'cRoute', 'cBody', 'cCheck'], '<path d="M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.4 12 20 12 20z"/>'],
    ['ziele', 'Ziele', ['cMind', 'cGoals', 'cHab', 'cWheel'], '<path d="M5 21V4h13l-3 4 3 4H5"/>'],
    ['jahr', 'Jahr', [], '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z"/>'],
    ['einst', 'Einstellungen', ['cKacheln', 'cModus', 'cConnect', 'cData']] // ohne Platz in der Leiste, öffnet über das Menü oben rechts
  ];
  const known = Object.fromEntries(TABS.flatMap(([t, , ids]) => ids.map(id => [id, t])));
  // Diese Karten ersetzt heute.js durch Kacheln, sie laufen unsichtbar weiter
  known.cToday = known.cHead = 'aus';
  const tabOf = id => known[id] || 'jahr';

  /* ---- Backup ---- */
  const box = document.createElement('section');
  box.className = 'card w12';
  box.id = 'cData';
  box.innerHTML = `<div class="hd"><h2>Deine Daten</h2></div><div id="data">
    <button class="srow" id="exp"><span>Sichern</span><small id="expS"></small></button><button class="srow" id="imp"><span>Wiederherstellen</span></button>
    <p class="mute">Deine Einträge liegen auf diesem Gerät. Weitergegeben wird nur, was du unter „Verbindungen“ einschaltest. Sichere sie ab und zu, zum Beispiel in „Dateien“.</p>
    <input type="file" id="impF" accept=".json,application/json" hidden></div>`;
  document.querySelector('main').append(box);

  // Alles liegt nur auf diesem Gerät, darum steht hier, wie alt die letzte Sicherung ist
  const GES = 'planer:gesichert';
  const stand = () => { const z = +localStorage.getItem(GES); $('expS').textContent = z ? `Zuletzt ${new Date(z).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', year: 'numeric' })}` : 'Noch nie'; };
  const gesichert = () => { localStorage.setItem(GES, Date.now()); stand(); };
  stand();

  const PRE = 'np:';
  const dump = () => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith(PRE)).map(k => [k, localStorage.getItem(k)]));
  $('exp').onclick = async () => {
    const now = new Date();
    const name = `planer-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify({ app: 'planer', data: dump() })], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); gesichert(); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
    gesichert();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('imp').onclick = () => $('impF').click();
  $('impF').onchange = async e => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    let data;
    try {
      const j = JSON.parse(await f.text());
      data = j.app === 'planer' && Object.entries(j.data);
      if (!data) throw 0;
      data.forEach(([k, v]) => { if (!k.startsWith(PRE)) throw 0; JSON.parse(v); });
    } catch { alert('Das ist keine gültige Planer-Sicherung.'); return; }
    if (!confirm('Sicherung laden? Die jetzigen Einträge auf diesem Gerät werden ersetzt.' + (window.geraete?.an() ? ' Das gilt dann auch für deine anderen verbundenen Geräte.' : ''))) return;
    const old = dump();
    const put = o => { Object.keys(dump()).forEach(k => localStorage.removeItem(k)); Object.entries(o).forEach(([k, v]) => localStorage.setItem(k, v)); };
    try { put(Object.fromEntries(data)); } catch { put(old); alert('Zu wenig Speicher, es wurde nichts geändert.'); return; }
    location.reload();
  };

  /* ---- intervals.icu ---- */
  const iv = window.intervals;
  const con = document.createElement('section');
  con.className = 'card w12';
  con.id = 'cConnect';
  con.innerHTML = `<div class="hd"><h2>Verbindungen</h2></div><div class="conn"><div class="hd"><h3>intervals.icu</h3><small id="ivState">${iv.connected() ? 'Verbunden' : 'Nicht verbunden'}</small></div>` + (iv.connected()
    ? `<p class="mute">intervals.icu liefert dein Training und deine Form.</p><button class="pill" id="ivOff">Trennen</button>`
    : `<p class="mute">Hol dir Training und Form aus intervals.icu: dort unter Einstellungen bei „Developer Settings“ einen API-Key erstellen und hier einfügen. Er bleibt auf diesem Gerät.</p>
      <form class="in" id="ivForm"><input id="ivKey" type="password" autocomplete="off" autocapitalize="off" placeholder="API-Key" aria-label="API-Key von intervals.icu"><button class="add">Verbinden</button></form>`) + '</div>';
  box.before(window.modus.card(), con);
  window.wetter.settings(con);
  con.addEventListener('submit', async e => {
    if (e.target.id !== 'ivForm') return;
    e.preventDefault();
    const key = $('ivKey').value.trim();
    if (!key) return;
    $('ivState').textContent = 'Prüfe …';
    try { await iv.connect(key); location.reload(); }
    catch (err) { $('ivState').textContent = err.status === 401 || err.status === 403 ? 'Schlüssel stimmt nicht' : 'Keine Verbindung, bitte erneut versuchen'; }
  });
  con.addEventListener('click', e => {
    if (e.target.id === 'ivOff' && confirm('intervals.icu trennen?')) { iv.disconnect(); location.reload(); }
  });

  const note = document.createElement('small');
  note.id = 'ivNote';
  $('wNote').after(note);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const info = document.createElement('details');
  info.id = 'ivStrava';
  info.hidden = true;
  $('week').parentElement.before(info);
  info.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target, all = iv.names(), n = f.n.value.trim();
    if (n) all[f.dataset.strava] = { n, m: Math.round(+f.m.value) || 0 }; else delete all[f.dataset.strava];
    localStorage.setItem('np:strava-namen', JSON.stringify(all));
    location.reload();
  });
  if (iv.connected()) {
    addEventListener('intervals', ({ detail: { week: w, error, quiet } }) => {
      if (quiet) return;
      const sum = w?.count ? `${iv.dur(w.secs) || '0 min'} Training · Load ${Math.round(w.load)}` : '';
      note.textContent = error === 'key' ? 'API-Key ungültig, bitte neu verbinden' : error ? 'intervals.icu nicht erreichbar' + (w ? ', letzter Stand' : '') : sum;
      const l = w?.strava || [], open = l.filter(x => !x.n).length;
      info.hidden = !l.length;
      if (info.contains(document.activeElement)) return;
      info.innerHTML = `<summary>${open ? `${open} ${open > 1 ? 'Einheiten' : 'Einheit'} nur bei Strava` : 'Einheiten aus Strava'}</summary>
        <p class="mute">Strava gibt den Inhalt nicht an andere Apps weiter. Trag Name und Dauer hier selbst ein. Dauerhaft hilft es, deine Uhr direkt mit intervals.icu zu verbinden.</p>` + l.map(x => {
        const d = x.at && new Date(x.at);
        return `<form data-strava="${esc(x.id)}"><div><b>${d ? d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + x.at.slice(11, 16) : 'Ohne Datum'}</b>${/^\d+$/.test(x.id) ? `<a href="https://www.strava.com/activities/${x.id}" target="_blank" rel="noopener">In Strava öffnen</a>` : ''}</div><div class="in"><input name="n" maxlength="60" autocomplete="off" placeholder="z. B. Krafttraining" aria-label="Name der Einheit" value="${esc(x.n)}"><input name="m" type="number" inputmode="numeric" min="0" max="1440" placeholder="min" aria-label="Dauer in Minuten" value="${esc(x.m)}"><button class="add">OK</button></div></form>`;
      }).join('');
    });
    iv.form().then(f => {
      if (!f) return;
      const c = document.createElement('section');
      c.className = 'card';
      c.id = 'cForm';
      const fill = () => { const day = f.day.split('-'); c.innerHTML = `<div class="hd"><h2>Fitness und Form</h2><small>Stand ${+day[2]}.${+day[1]}.</small></div>${window.fitness.html()}`; window.fitness.settle(); };
      fill();
      addEventListener('fitness', fill);
      addEventListener('form', e => { f = e.detail; fill(); });
      $('cBody').after(c);
      window.fitness.settle();
      show(tab, true);
    });
  } else {
    note.innerHTML = '<button class="tag" style="min-height:36px">Training verbinden</button>';
    note.onclick = () => einst('intervals.icu');
  }

  /* ---- Tabs ---- */
  const nav = document.createElement('nav');
  nav.id = 'tabs';
  nav.setAttribute('aria-label', 'Bereiche');
  nav.innerHTML = TABS.filter(x => x[3]).map(([t, l, , p]) => `<button data-t="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${l}</button>`).join('');
  document.body.append(nav);
  // Beim Verlassen der Einstellungen geht die Unterseite zu
  const schliess = () => { con.classList.remove('unter'); con.querySelectorAll('.conn.auf').forEach(c => { c.classList.remove('auf'); c.querySelector('.hd')?.setAttribute('aria-expanded', false); }); };
  function show(t, stay) {
    if (t !== tab) schliess();
    tab = t;
    // Neue, noch unbekannte Karten landen unter „Jahr“, damit nichts verschwindet
    document.querySelectorAll('main .card').forEach(c => c.classList.toggle('show', tabOf(c.id) === t));
    nav.querySelectorAll('button').forEach(b => b.dataset.t === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    dispatchEvent(new CustomEvent('tab', { detail: t }));
    if (stay) return;
    scrollTo(0, 0);
    if (t === 'jahr') {
      const s = $('year')?.parentElement, n = $('year')?.querySelector('.now');
      if (s && n) s.scrollLeft = n.offsetLeft - s.clientWidth / 2;
    }
  }
  nav.onclick = e => { const b = e.target.closest('[data-t]'); if (b) show(b.dataset.t); };

  /* ---- Menü oben rechts: Suchen, Briefing und Einstellungen. In den Einstellungen wird der Knopf zum Schließen ---- */
  const set = document.createElement('button'), mehr = document.createElement('button'), menu = document.createElement('div'), leiste = document.querySelector('header .nav');
  let woher = 'heute';
  const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>', PUNKTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg>';
  set.id = 'setBtn';
  set.innerHTML = 'Einstellungen <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 3v2.6M12 18.4V21M3 12h2.6M18.4 12H21M5.6 5.6l1.9 1.9M16.5 16.5l1.9 1.9M5.6 18.4l1.9-1.9M16.5 7.5l1.9-1.9"/><circle cx="12" cy="12" r="6.6"/></svg>';
  set.onclick = () => show('einst');
  mehr.id = 'meBtn';
  mehr.className = 'ib';
  mehr.setAttribute('aria-controls', 'menu');
  menu.id = 'menu';
  menu.hidden = true;
  menu.append(set);
  leiste.append(mehr, menu);
  const oeffnen = auf => { menu.hidden = !auf; if (tab !== 'einst') mehr.setAttribute('aria-expanded', auf); };
  mehr.onclick = () => tab === 'einst' ? show(woher) : oeffnen(menu.hidden);
  // Jeder Tipp daneben und jede Auswahl schließt
  document.addEventListener('click', e => { if (!menu.hidden && !mehr.contains(e.target)) oeffnen(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { oeffnen(false); mehr.focus(); } });
  addEventListener('tab', ({ detail: t }) => {
    if (t !== 'einst') woher = t;
    oeffnen(false);
    t === 'einst' ? mehr.removeAttribute('aria-expanded') : mehr.setAttribute('aria-expanded', false);
    mehr.setAttribute('aria-label', t === 'einst' ? 'Einstellungen schließen' : 'Menü');
    mehr.innerHTML = t === 'einst' ? X : PUNKTE;
  });
  const kc = document.createElement('section');
  kc.className = 'card w12';
  kc.id = 'cKacheln';
  kc.innerHTML = '<div class="hd"><h2>Seiten anpassen</h2></div>' + [['heute', 'Heute'], ['koerper', 'Körper'], ['ziele', 'Ziele']].map(([t, n]) => `<button class="srow pf" data-kacheln="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${TABS.find(x => x[0] === t)[3]}</svg><span>${n}</span></button>`).join('');
  con.before(kc);
  const ZEICHEN = {
    'intervals.icu': '<path d="M3 13h4l3-8 4 14 3-6h4"/>',
    Wetter: '<path d="M7 18h10a4 4 0 0 0 .6-7.9A6 6 0 0 0 6.2 11 3.6 3.6 0 0 0 7 18z"/>',
    'iPhone und iPad': '<rect x="3" y="4" width="13" height="16" rx="2.5"/><rect x="13.5" y="10" width="7.5" height="11" rx="2" fill="var(--card)"/>',
    Kalender: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    Erinnerungen: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 21h4"/>',
    'Apple Erinnerungen': '<circle cx="5" cy="7" r="2"/><circle cx="5" cy="16.5" r="2"/><path d="M10.5 7H20M10.5 16.5H20"/>',
    Widget: '<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="17" height="7" rx="2"/>',
    Claude: '<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6 5.6 18.4"/>'
  };
  const kopf = c => { const h = c.querySelector(':scope>.hd'), z = ZEICHEN[h?.querySelector('h3')?.textContent]; if (z && !h.querySelector('svg')) h.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 24 24" aria-hidden="true">${z}</svg>`); if (h && h.getAttribute('aria-expanded') !== String(c.classList.contains('auf'))) { h.setAttribute('role', 'button'); h.tabIndex = 0; h.setAttribute('aria-expanded', c.classList.contains('auf')); } };
  const koepfe = () => con.querySelectorAll('.conn').forEach(kopf);
  new MutationObserver(koepfe).observe(con, { childList: true, subtree: true });
  koepfe();
  let merkY = 0;
  function klapp(c, an = !c.classList.contains('auf')) {
    if (an && !con.classList.contains('unter')) merkY = scrollY;
    con.querySelectorAll('.conn').forEach(x => { x.classList.toggle('auf', an && x === c); kopf(x); });
    con.classList.toggle('unter', an);
    scrollTo(0, an ? 0 : merkY);
  }
  con.addEventListener('click', e => { const h = e.target.closest('.conn>.hd'); if (h) klapp(h.parentElement); });
  con.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.conn>.hd')) { e.preventDefault(); klapp(e.target.parentElement); } });
  // Öffnet die Einstellungen gleich an der richtigen Stelle
  function einst(name) {
    show('einst');
    const c = [...con.querySelectorAll('.conn')].find(x => x.querySelector('h3')?.textContent === name);
    if (c) { klapp(c, true); merkY = 0; }
  }
  document.addEventListener('click', e => {
    const b = e.target.closest?.('[data-go]'), t = b?.dataset.go;
    if (t === 'einst') einst(b.dataset.auf); else if (TABS.some(x => x[0] === t)) show(t);
  });
  window.app = { TABS, tabOf, show, einst, tab: () => tab };
  show('heute');

  // Tag in der Woche antippen öffnet ihn unter „Heute“
  document.addEventListener('click', e => {
    if (tab === 'woche' && e.target.closest('[data-a]')?.dataset.a === 'go') show('heute');
  });
  // Im Wochen-Tab blättern die Pfeile wochenweise
  for (const id of ['prev', 'next']) {
    $(id)?.addEventListener('click', e => {
      if (e.isTrusted && tab === 'woche') for (let i = 0; i < 6; i++) $(id).click();
    });
  }

  /* ---- Nach Mitternacht wieder auf heute springen ---- */
  let last = new Date().toDateString(), left = 0;
  document.addEventListener('visibilitychange', () => {
    const d = new Date().toDateString();
    if (document.visibilityState !== 'visible') { left = Date.now(); return; }
    // Nach einer Pause oder über Nacht startet der Plan wieder bei heute
    if (d !== last || Date.now() - left > 10 * 60e3) { last = d; $('todayBtn')?.click(); dispatchEvent(new Event('zurueck')); }
  });

  // Bleibt die App um Mitternacht offen, wandert die Ansicht mit, wenn gerade heute zu sehen war
  setInterval(() => {
    const d = new Date().toDateString();
    if (document.visibilityState !== 'visible' || d === last || document.activeElement?.matches('input,textarea')) return;
    const { S, key } = window.planer, war = S.view === key(new Date(last));
    last = d;
    war ? $('todayBtn')?.click() : window.planer.render();
    dispatchEvent(new Event('zurueck'));
    dispatchEvent(new Event('auffrischen'));
  }, 20e3);
  // Form, Schlaf und Strecke neu holen, wenn die App länger im Hintergrund war
  let geholt = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - geholt < 20 * 60e3) return;
    geholt = Date.now();
    dispatchEvent(new Event('auffrischen'));
  });

  navigator.storage?.persist?.().catch(() => {});

  /* ---- Neue Versionen: iOS holt die App oft fertig aus dem Speicher, ohne sie neu zu laden. Darum beim Öffnen nachsehen und in einem ruhigen Moment neu starten ---- */
  if ('serviceWorker' in navigator) {
    const sw = navigator.serviceWorker, war = !!sw.controller;
    let neu = false, auf = Date.now(), getippt = 0;
    const start = () => {
      if (!neu || Date.now() - getippt < 2 * 60e3 || document.activeElement?.matches('input,textarea,select,[contenteditable]')) return;
      if ([...document.querySelectorAll('dialog[open],[role=dialog]')].some(d => d.getClientRects().length)) return;
      if (!document.hidden && Date.now() - auf > 10e3) return; // mitten in der Benutzung nicht stören
      neu = false;
      location.reload();
    };
    addEventListener('input', () => { getippt = Date.now(); }, true);
    sw.addEventListener('controllerchange', () => { neu = war; start(); });
    const reg = sw.register('./sw.js').catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) { auf = Date.now(); reg.then(r => r?.update()).catch(() => {}); }
      start();
    });
  }
})();
