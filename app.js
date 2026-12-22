// App-Schicht: Tabs, Tageswechsel, Backup, Offline. Greift nur über IDs auf den Planer zu.
(() => {
  const $ = id => document.getElementById(id);
  let tab;
  const TABS = [
    ['heute', 'Heute', ['cToday', 'cHead', 'cHab'], '<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'],
    ['woche', 'Woche', ['cWeek'], '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'],
    ['koerper', 'Körper', ['cBody', 'cForm', 'cCheck'], '<path d="M12 20s-8-4.6-8-10.4A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.6C20 15.4 12 20 12 20z"/>'],
    ['ziele', 'Ziele', ['cGoals', 'cWheel'], '<path d="M5 21V4h13l-3 4 3 4H5"/>'],
    ['jahr', 'Jahr', [], '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4z"/>']
  ];
  const known = Object.fromEntries(TABS.flatMap(([t, , ids]) => ids.map(id => [id, t])));

  /* ---- Backup ---- */
  const box = document.createElement('section');
  box.className = 'card w12';
  box.id = 'cData';
  box.innerHTML = `<div class="hd"><h2>Deine Daten</h2></div><div id="data">
    <p class="mute">Alles liegt nur auf diesem Gerät. Sichere es ab und zu, zum Beispiel in „Dateien“.</p>
    <button class="add" id="exp">Sichern</button><button class="pill" id="imp">Wiederherstellen</button>
    <input type="file" id="impF" accept=".json,application/json" hidden></div>`;
  document.querySelector('main').append(box);

  const PRE = 'np:';
  const dump = () => Object.fromEntries(Object.keys(localStorage).filter(k => k.startsWith(PRE)).map(k => [k, localStorage.getItem(k)]));
  $('exp').onclick = async () => {
    const now = new Date();
    const name = `planer-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}.json`;
    const file = new File([JSON.stringify({ app: 'planer', data: dump() })], name, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = name;
    a.click();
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
    if (!confirm('Sicherung laden? Die jetzigen Einträge auf diesem Gerät werden ersetzt.')) return;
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
  box.before(con);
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
  if (iv.connected()) {
    addEventListener('intervals', ({ detail: { week: w, error } }) => {
      const sum = w?.count ? `${iv.dur(w.secs) || '0 min'} Training · Load ${Math.round(w.load)}` : '';
      note.textContent = error === 'key' ? 'API-Key ungültig, bitte neu verbinden'
        : error ? 'intervals.icu nicht erreichbar' + (w ? ', letzter Stand' : '')
        : w.hidden ? `${w.hidden} Strava-${w.hidden > 1 ? 'Einheiten' : 'Einheit'} nicht lesbar` : sum;
    });
    iv.form().then(f => {
      if (!f || !Object.values(f).some(Boolean)) return;
      const c = document.createElement('section');
      c.className = 'card';
      c.id = 'cForm';
      const day = Object.values(f).filter(Boolean).map(x => x.d).sort().pop().split('-');
      const cell = (l, v) => v == null ? '' : `<div><b>${v}</b><span>${l}</span></div>`;
      const r = x => x && Math.round(x.v);
      c.innerHTML = `<div class="hd"><h2>Form</h2><small>Stand ${+day[2]}.${+day[1]}.</small></div><div class="stat">${
        cell('Fitness', r(f.ctl)) + cell('Ermüdung', r(f.atl)) + cell('Form', f.ctl && f.atl ? Math.round(f.ctl.v - f.atl.v) : null)
        + cell('Ruhepuls', r(f.restingHR)) + cell('HRV', r(f.hrv)) + cell('Schlaf', f.sleepSecs ? iv.dur(f.sleepSecs.v) : null)}</div>`;
      $('cBody').after(c);
      show(tab, true);
    });
  } else {
    note.innerHTML = '<button class="tag" style="min-height:36px">Training verbinden</button>';
    note.onclick = () => { show('jahr'); con.scrollIntoView({ block: 'center' }); };
  }

  /* ---- Tabs ---- */
  const nav = document.createElement('nav');
  nav.id = 'tabs';
  nav.setAttribute('aria-label', 'Bereiche');
  nav.innerHTML = TABS.map(([t, l, , p]) => `<button data-t="${t}"><svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>${l}</button>`).join('');
  document.body.append(nav);
  function show(t, stay) {
    tab = t;
    // Neue, noch unbekannte Karten landen unter „Jahr“, damit nichts verschwindet
    document.querySelectorAll('main .card').forEach(c => c.classList.toggle('show', (known[c.id] || 'jahr') === t));
    nav.querySelectorAll('button').forEach(b => b.dataset.t === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
    if (stay) return;
    scrollTo(0, 0);
    if (t === 'jahr') {
      const s = $('year')?.parentElement, n = $('year')?.querySelector('.now');
      if (s && n) s.scrollLeft = n.offsetLeft - s.clientWidth / 2;
    }
  }
  nav.onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  show('heute');

  const phone = matchMedia('(max-width:680px)');
  // Tag in der Woche antippen öffnet ihn unter „Heute“
  document.addEventListener('click', e => {
    if (phone.matches && tab === 'woche' && e.target.closest('[data-a]')?.dataset.a === 'go') show('heute');
  });
  // Im Wochen-Tab blättern die Pfeile wochenweise
  for (const id of ['prev', 'next']) {
    $(id)?.addEventListener('click', e => {
      if (e.isTrusted && phone.matches && tab === 'woche') for (let i = 0; i < 6; i++) $(id).click();
    });
  }

  /* ---- Nach Mitternacht wieder auf heute springen ---- */
  let last = new Date().toDateString();
  document.addEventListener('visibilitychange', () => {
    const d = new Date().toDateString();
    if (document.visibilityState === 'visible' && d !== last) { last = d; $('todayBtn')?.click(); }
  });

  /* ---- Diktieren über den Browser. In der Homescreen-App auf iOS unzuverlässig,
     dort bleibt der Knopf weg und das Mikrofon der Tastatur übernimmt. ---- */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const mic = $('mic');
  if (SR && mic && !navigator.standalone) {
    let rec = null;
    mic.hidden = false;
    mic.onclick = () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = 'de-DE';
      rec.onresult = e => { const i = $('qIn'); i.value = (i.value + ' ' + e.results[0][0].transcript).trim(); };
      rec.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') mic.hidden = true; };
      rec.onend = () => { rec = null; mic.classList.remove('on'); };
      mic.classList.add('on');
      try { rec.start(); } catch { rec.onend(); }
    };
  }

  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
})();
