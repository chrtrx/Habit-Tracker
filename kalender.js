// Kalender (Apple und Abo-Links): zeigt Termine unter „Heute“ und „Woche“. Lädt nach app.js.
(() => {
  const URL_ = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-kalender';
  // Öffentlicher Schlüssel, darf im Code stehen
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnd3FldnVhZXl2eWFnaWRqaGx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2ODYzMDgsImV4cCI6MjA5NzI2MjMwOH0.LOaB-AB1qo4snEDr22VVEfdcg4XnPuESD9oY8QcQL70';
  const CONF = 'planer:kalender', CACHE = 'planer:kalender-cache'; // beides nicht „np:“, bleibt damit aus dem Backup
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const pk = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const shift = (k, n) => { const d = pk(k); d.setDate(d.getDate() + n); return iso(d); };
  const conf = () => ({ links: [], hide: [], colors: {}, ...read(CONF) });
  const forget = () => ['planer:kalender-cache', 'planer:kalender-monate', 'planer:kalender-voraus'].forEach(k => localStorage.removeItem(k));
  const active = c => c.links.length > 0 || !!c.user;
  const TEXT = { login: 'Apple lehnt die Anmeldung ab: Apple-ID oder App-Passwort stimmt nicht', link: 'Unter diesem Link liegt kein lesbarer Kalender', net: 'Keine Verbindung' };

  const whole = w => Array.isArray(w?.calendars) && Array.isArray(w.events);
  // Antwortet eine Quelle gerade nicht, bleiben ihre letzten Termine stehen, statt zu verschwinden
  function keep(neu, alt) {
    if (!whole(alt)) return neu;
    const aus = (neu.errors || []).map(x => x.source), da = new Set(neu.calendars.filter(c => !c.failed).map(c => c.id));
    const alte = alt.calendars.filter(c => !da.has(c.id) && (neu.calendars.some(n => n.id === c.id) || aus.includes(c.link ?? 'apple')));
    if (!alte.length) return neu;
    const ids = new Set(alte.map(c => c.id));
    return { ...neu, calendars: [...neu.calendars, ...alte.filter(c => !neu.calendars.some(n => n.id === c.id))], events: [...neu.events, ...alt.events.filter(e => ids.has(e.c))] };
  }
  async function load(from, c = conf(), to = shift(from, 7)) {
    const w = await post({ from, to, start: +pk(from), end: +pk(to), links: c.links, user: c.user, pass: c.pass });
    if (!whole(w)) throw Object.assign(new Error(), { code: 'net' }); // abgerissene Antwort nie als Stand übernehmen
    return w;
  }
  async function post(body) {
    let r;
    try {
      r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON }, body: JSON.stringify(body) });
    } catch { throw Object.assign(new Error(), { code: 'net' }); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(), { code: j.error });
    return j;
  }

  /* ---- Anzeige ---- */
  const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  // Reihenfolge: selbst gewählt, dann Farbe aus dem Kalender, dann Standard
  const isIv = c => /(^|\.)intervals\.icu$/.test(c?.host || '');
  const own = c => /^#[0-9a-f]{6}/i.test(c?.color || '') ? c.color.slice(0, 7).toLowerCase() : '';
  // In diese Apple-Kalender darf der Planer schreiben
  const schreibbar = () => calendars().filter(x => !x.host && !x.failed && !x.ro && x.link == null);
  const colorOf = c => conf().colors[c?.id] || own(c) || '#2c76c9';
  const calendars = () => [...new Map([...Object.values(read(CACHE)), ...months, ...Object.values(weeks)].flatMap(w => w?.calendars || []).map(x => [x.id, x])).values()];
  // Training übernimmt die Farbe deines intervals.icu-Kalenders, falls du einen abonniert hast
  // Sonst zählt der Kalender, in dem dieselben Einheiten stehen wie in intervals.icu
  let twin = null;
  function findTwin() {
    const hits = {}, norm = t => String(t).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    for (const w of [...Object.values(read(CACHE)), ...months, ...Object.values(weeks)]) for (const e of w?.events || []) {
      if (e.u) continue;
      const t = norm(e.t), d = typeof e.s === 'number' ? iso(new Date(e.s)) : e.s.slice(0, 10);
      if (t.length > 3 && window.intervals.titel(d).some(i => { const n = norm(i); return n.length > 3 && (n === t || t.includes(n) || n.includes(t)); })) hits[e.c] = (hits[e.c] || 0) + 1;
    }
    const id = Object.entries(hits).sort((a, b) => b[1] - a[1])[0]?.[0];
    twin = id ? calendars().find(c => c.id === id) : null;
  }
  const trainCal = () => calendars().find(c => isIv(c) && own(c)) || (own(twin) || conf().colors[twin?.id] ? twin : null);
  const trainColor = () => { const c = trainCal(); return conf().colors.training || (c && colorOf(c)) || '#ff6a2b'; };
  // Dunkle oder helle Schrift, je nachdem was auf der Farbe besser lesbar ist
  function inkOn(hex) {
    const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
    return .2126 * r + .7152 * g + .0722 * b > .2 ? '#1d1108' : '#ffffff';
  }
  function tint() {
    findTwin();
    const c = trainColor(), st = document.documentElement.style;
    st.setProperty('--train', c);
    st.setProperty('--train-ink', inkOn(c));
  }
  // Ein ganzer Monat für das Kalenderraster
  const MONTHS = 'planer:kalender-monate';
  let months = (() => { const m = read(MONTHS); return Array.isArray(m) ? m : []; })();
  const askedM = {};
  let lastM = []; // was gerade gezeigt wird
  // Die nächsten Tage für die Erinnerungen, auch über die gezeigte Woche hinaus
  const VORAUS = 'planer:kalender-voraus';
  let next = read(VORAUS), askedV = 0;
  async function voraus(days, force) {
    if (!active(conf()) || !force && Date.now() - askedV < 5 * 60e3) return;
    const at = askedV = Date.now(), from = iso(new Date()), to = shift(from, days);
    try {
      const w = await load(from, conf(), to);
      if (at !== askedV) return;
      window.eintragen?.abgleich(w, at, from, to);
      next = { ...keep(w, next), from, to, at };
      write(VORAUS, next);
      paint();
    } catch { if (at === askedV) askedV = 0; }
  }
  async function ensureMonth(from, to, force) {
    lastM = [[from, to], ...lastM.filter(x => x[0] !== from)].slice(0, 2); // Monat und Wochenraster
    if (!active(conf()) || !force && Date.now() - (askedM[from] || 0) < 2 * 60e3) return;
    const at = askedM[from] = Date.now();
    try {
      const m = await load(from, conf(), to);
      // Eine langsame ältere Antwort darf eine neuere nicht überschreiben
      if ((months.find(x => x.from === from)?.at || 0) > at) return;
      window.eintragen?.abgleich(m, at, from, to);
      months = [{ ...keep(m, months.find(x => x.from === from)), from, to, at }, ...months.filter(x => x.from !== from)].slice(0, 8);
      write(MONTHS, months);
      paint();
    } catch { if (askedM[from] === at) askedM[from] = Date.now() - 60e3; return false; }
  }
  function onDay(k) {
    const w = [weeks[monday(k)], ...[next, ...months].filter(m => m.from <= k && k < m.to)].filter(whole).sort((a, b) => (b.at || 0) - (a.at || 0))[0], c = conf(), seen = new Set();
    if (!w) return [];
    const by = Object.fromEntries(w.calendars.map(x => [x.id, x])), api = window.intervals?.connected();
    // Steht dieselbe Einheit schon über den API-Key im Plan, nicht doppelt zeigen
    const known = new Set(window.intervals?.titel(k) || []);
    return (window.termin?.anwenden(w.events, w.at) || w.events).filter(e => !c.hide.includes(e.c) && !known.has(e.t) && !(e.u && window.eintragen?.mine(e.u)) && !(api && isIv(by[e.c]))).filter(e => {
      const id = JSON.stringify([e.t, e.s, e.e]); // derselbe Termin aus zwei Kalendern
      return !seen.has(id) && seen.add(id);
    }).flatMap(e => {
      if (e.a) return e.s <= k && (k < e.e || k === e.s) ? [{ ...e, time: '', o: 0 }] : [];
      const s = new Date(e.s), n = new Date(e.e), a = pk(k), b = pk(shift(k, 1));
      if (!(s < b && (n > a || (+s === +n && s >= a)))) return [];
      return [{ ...e, roh: [e.s, e.e], s: +s, e: +n, time: s < a ? 'bis ' + (n >= b ? '24:00' : hm(n)) : hm(s), o: s < a ? 1 : +s }];
    }).sort((x, y) => x.o - y.o).map(e => ({ ...e, ak: window.termin?.kennung(e) || `${e.c}|${e.t}|${e.s}`, color: colorOf(by[e.c]) }));
  }
  const weeks = {}, asked = {};
  const monday = k => shift(k, -((pk(k).getDay() + 6) % 7));
  const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  function shownDay() {
    const m = $('tDate').textContent.match(/(\d+)\. (\S+) (\d{4})/);
    return m && iso(new Date(+m[3], MON.indexOf(m[2]), +m[1]));
  }
  function paint() {
    watch.disconnect();
    tint();
    document.querySelectorAll('#week .cal,#tList .cal').forEach(n => n.remove());
    document.querySelectorAll('#week .wd').forEach(w => w.querySelector('h3').insertAdjacentHTML('afterend',
      onDay(w.dataset.k).map(e => `<div class="ev cal" data-ak="${esc(e.ak)}" data-k="${w.dataset.k}" role="button" tabindex="0" style="--c:${e.color}">${e.time ? `<time>${e.time}</time>` : ''}${esc(e.t)}</div>`).join('')));
    const day = shownDay(), list = day ? onDay(day) : [];
    const empty = $('tList').querySelector('.empty');
    if (empty) empty.hidden = list.length > 0;
    $('tList').insertAdjacentHTML('afterbegin', list.map(e => `<li class="row cal" style="--c:${e.color}"><i></i><span class="tx"><span class="tag">${e.time || 'Ganztägig'}</span> ${esc(e.t)}${e.l ? `<br><small class="mute">${esc(e.l)}</small>` : ''}</span></li>`).join(''));
    observe();
    dispatchEvent(new Event('kalender'));
  }
  async function refresh(force) {
    const k = document.querySelector('#week .wd')?.dataset.k;
    if (!k || !active(conf())) return;
    weeks[k] ||= read(CACHE)[k];
    paint();
    if (!force && Date.now() - (asked[k] || 0) < 2 * 60e3) return;
    const at = asked[k] = Date.now();
    let ok = true;
    try {
      const w = await load(k);
      if ((weeks[k]?.at || 0) > at) return;
      window.eintragen?.abgleich(w, at, k, shift(k, 7));
      weeks[k] = { ...keep(w, weeks[k]), at };
      const c = read(CACHE);
      c[k] = weeks[k];
      Object.keys(c).sort().slice(0, -8).forEach(x => delete c[x]);
      write(CACHE, c);
      const sig = JSON.stringify([weeks[k].calendars.map(x => [x.id, x.link, x.color, x.failed, x.ro]), weeks[k].errors]);
      if (sig !== shown && !el.contains(document.activeElement)) { shown = sig; card(); }
      state(weeks[k].errors?.length ? (weeks[k].errors.some(x => x.source === 'apple') ? 'Apple: ' + (TEXT[weeks[k].errors.find(x => x.source === 'apple').code] || 'antwortet nicht') : 'Ein Kalender ist nicht erreichbar') : 'Verbunden');
    } catch (e) { asked[k] = 0; ok = false; state((TEXT[e.code] || 'Apple antwortet gerade nicht') + (weeks[k] ? ', letzter Stand' : '')); }
    paint();
    return ok;
  }
  // Der Planer zeichnet Heute und Woche bei jeder Änderung neu, danach ergänzen wir die Termine
  const watch = new MutationObserver(() => refresh());
  const observe = () => ['week', 'tList'].forEach(id => watch.observe($(id), { childList: true }));

  /* ---- Einstellungen ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  $('cConnect').append(el);
  let shown = '';
  const state = t => { $('calState').textContent = t; };
  // Beim Verbinden steht die Meldung direkt unter dem Knopf, den man gerade gedrückt hat
  let asking = null;
  const tell = t => { const m = asking?.isConnected && asking.querySelector('.msg'); if (!m) return state(t); m.textContent = t; m.scrollIntoView({ block: 'nearest' }); };
  const host = l => { try { return new URL(l.replace(/^webcals?:/i, 'https:')).hostname; } catch { return 'Link'; } };
  const rm = (i, n) => `<button class="x" data-rm="${+i}" aria-label="${esc(n)} entfernen">×</button>`;
  function card() {
    const c = conf(), on = active(c);
    const cals = calendars(), api = window.intervals?.connected();
    const pick = (id, name, v) => `<input type="color" data-color="${esc(id)}" value="${v}" style="--c:${v}" aria-label="Farbe für ${esc(name)}">`;
    el.innerHTML = `<div class="hd"><h3>Kalender</h3><small id="calState">${on ? 'Verbunden' : 'Nicht verbunden'}</small></div>
      <div id="calList">${api ? `<div><label><span>Training${!c.colors.training && trainCal() ? `<small class="mute"> Farbe von „${esc(trainCal().name)}“</small>` : ''}</span></label>${pick('training', 'Training', trainColor())}</div>` : ''}${on ? cals.map(x => `<div><label><input type="checkbox" data-cal="${esc(x.id)}"${c.hide.includes(x.id) ? '' : ' checked'}> <span>${esc(x.name)}${x.failed ? '<small class="mute"> nicht erreichbar</small>' : api && isIv(x) ? '<small class="mute"> kommt über den API-Key</small>' : ''}</span></label>${pick(x.id, x.name, colorOf(x))}${x.link >= 0 ? rm(x.link, x.name) : ''}</div>`).join('')
        + c.links.map((l, i) => cals.some(x => x.link === i) ? '' : `<div><label class="mute">${esc(host(l))}</label>${rm(i, host(l))}</div>`).join('') : ''}</div>
      <details${on ? '' : ' open'}><summary>${on ? 'Weiteren Kalender per Link' : 'Per Link (ohne Passwort)'}</summary>
        <p class="mute">Geht mit jedem Kalender-Abo, zum Beispiel intervals.icu, Google oder Outlook. Bei Apple: Kalender-App → Kalender → ⓘ → „Öffentlicher Kalender“ einschalten und den Link kopieren.</p>
        <form class="in" id="calLink"><input name="l" autocomplete="off" autocapitalize="off" placeholder="webcal:// oder https://" aria-label="Kalender-Link"><button class="add">Hinzufügen</button><p class="msg" role="alert"></p></form></details>
      ${on ? '<button class="pill" id="calSync">Jetzt aktualisieren</button>' : ''}
      ${c.links.includes(FEIER) || cals.some(x => /feiertag/i.test(x.name)) ? '' : '<button class="pill" id="calFeier">Deutsche Feiertage hinzufügen</button>'}
      ${c.user ? '' : `<details><summary>Apple privat mit App-Passwort (alle Kalender)</summary>
        <p class="mute">Auf account.apple.com unter „Anmelden und Sicherheit“ ein App-spezifisches Passwort erstellen. Nicht dein normales Apple-Passwort verwenden. Es bleibt auf diesem Gerät.</p>
        <form id="calAcc" novalidate><div class="in"><input name="u" type="text" inputmode="email" autocapitalize="off" autocorrect="off" spellcheck="false" autocomplete="off" placeholder="Apple-ID (E-Mail)" aria-label="Apple-ID"></div>
        <div class="in"><input name="p" type="password" autocomplete="off" placeholder="xxxx-xxxx-xxxx-xxxx" aria-label="App-Passwort"><button class="add">Verbinden</button></div><p class="msg" role="alert"></p></form></details>`}
      ${c.user && window.geraete?.neben() ? '<p class="mute">Eigene Einträge überträgt dein Hauptgerät nach Apple.</p>' : c.user ? `<div class="wr"><label for="wrSel">Eigene Einträge übertragen nach</label><select id="wrSel"><option value="">Nicht übertragen</option>${[...(cals.some(x => x.id === 'planer') ? [] : [{ id: 'planer', name: 'Neuer Kalender „Planer“' }]), ...schreibbar()].map(x => `<option value="${esc(x.id)}"${c.write === x.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select><p class="mute" id="wrState" role="status">${esc(window.eintragen?.status() || (c.write ? '' : 'Termine und To-dos ab heute erscheinen dann auch in Apple, ohne Uhrzeit ganztägig. To-dos erkennst du dort am Kreis ○ vor dem Titel.'))}</p></div>` : on ? '<p class="mute">Um eigene Einträge nach Apple zu übertragen, verbinde Apple mit einem App-Passwort.</p>' : ''}
      ${on ? '<button class="pill" id="calOff">Trennen</button>' : ''}`;
  }
  const FEIER = 'https://calendars.icloud.com/holidays/de_de.ics'; // Apples eigener Kalender „Deutsche Feiertage“
  const thisMonday = () => document.querySelector('#week .wd')?.dataset.k || monday(iso(new Date()));
  async function connect(extra, c) {
    tell('Prüfe …');
    // Nur die neue Quelle prüfen, damit eine alte Störung nicht verwirrt
    try { await load(thisMonday(), { links: [], ...extra }); } catch (e) { tell(TEXT[e.code] || (extra.links ? 'Link nicht lesbar, bitte prüfen' : 'Apple antwortet gerade nicht')); return; }
    write(CONF, c);
    forget();
    location.reload();
  }
  el.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements, c = conf();
    asking = e.target;
    if (e.target.id === 'calLink') {
      const l = f.l.value.match(/(webcals?|https?):\/\/\S+/i)?.[0];
      if (!l) tell('Bitte einen Link einfügen, der mit webcal:// oder https:// beginnt');
      else if (c.links.includes(l)) tell('Dieser Kalender ist schon verbunden');
      else connect({ links: [l] }, { ...c, links: [...c.links, l] });
    } else {
      // Leerzeichen und jede Art von Strich aus dem Kopieren stören nicht
      const user = f.u.value.replace(/\s/g, ''), raw = f.p.value.replace(/[^\p{L}\p{N}]/gu, '').toLowerCase(), pass = raw.replace(/(.{4})(?=.)/g, '$1-');
      if (!/^[^@]+@[^@]+\.[^@]+$/.test(user)) { tell('Trag bitte oben deine Apple-ID ein, das ist eine E-Mail-Adresse.'); return; }
      if (!raw) { tell('Trag bitte das App-Passwort ein.'); return; }
      if (!/^[a-z]{16}$/.test(raw)) { tell(`Das ist kein App-Passwort. Es besteht aus genau 16 Buchstaben ohne Ziffern, eingegeben sind ${raw.length} Zeichen. Dein normales Apple-Passwort geht hier nicht.`); return; }
      connect({ user, pass }, { ...c, user, pass });
    }
  });
  el.addEventListener('change', e => {
    if (e.target.id === 'wrSel') { window.eintragen.choose(e.target.value); return; }
    if (e.target.dataset.color) {
      e.target.style.setProperty('--c', e.target.value);
      const c = conf();
      c.colors = { ...c.colors, [e.target.dataset.color]: e.target.value };
      write(CONF, c);
      paint();
      return;
    }
    const id = e.target.dataset.cal;
    if (!id) return;
    const c = conf();
    c.hide = e.target.checked ? c.hide.filter(x => x !== id) : [...c.hide, id];
    write(CONF, c);
    paint();
  });
  el.addEventListener('click', e => {
    if (e.target.id === 'calSync') { state('Prüfe …'); reload().then(ok => { if (ok) state('Aktualisiert'); }); return; }
    if (e.target.id === 'calFeier') { const c = conf(); connect({ links: [FEIER] }, { ...c, links: [...c.links, FEIER] }); return; }
    const i = e.target.dataset.rm;
    if (i != null) {
      if (!confirm('Diesen Kalender aus dem Planer entfernen?')) return;
      const c = conf();
      c.links.splice(+i, 1);
      write(CONF, c);
      forget();
      location.reload();
      return;
    }
    if (e.target.id !== 'calOff' || !confirm('Alle Kalender trennen?' + (conf().write ? ' Bereits übertragene Einträge bleiben in Apple stehen.' : ''))) return;
    localStorage.removeItem(CONF);
    window.eintragen?.forget();
    forget();
    location.reload();
  });

  window.kalender = { paint, anon: ANON, calendars, schreibbar, colorOf, isIv, conf, setConf: c => write(CONF, c), post, iso, onDay, ensureMonth, voraus, inkOn, trainColor };
  tint();
  card();
  observe();
  refresh();
  // Neu abholen, was gerade zu sehen ist
  const reload = () => active(conf()) ? Promise.all([refresh(true), ...lastM.map(x => ensureMonth(...x, true)), next.from && voraus(Math.round((pk(next.to) - pk(next.from)) / 864e5), true)]).then(r => !r.includes(false)) : Promise.resolve(true);
  window.kalender.reload = reload;
  // Zurück aus einer anderen App: sofort holen und noch einmal etwas später,
  // weil das iPhone eine Änderung erst nach einigen Sekunden an iCloud gibt
  let again = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(again);
    if (document.visibilityState !== 'visible') return;
    reload();
    again = setTimeout(reload, 20e3);
  });
  // Bleibt die App offen, regelmäßig nachsehen, ob jemand im geteilten Kalender etwas geändert hat
  setInterval(() => { if (document.visibilityState === 'visible' && navigator.onLine) reload(); }, 90e3);
  addEventListener('online', reload);

  /* ---- Ganz oben nach unten ziehen holt alles neu ---- */
  const zieh = document.createElement('div');
  zieh.id = 'zieh';
  zieh.hidden = true;
  zieh.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v4.5h-4.5"/></svg>';
  document.body.append(zieh);
  const WEIT = 90;
  let z0 = null, laeuft = false;
  const zeig = d => { zieh.hidden = d <= 0; zieh.style.setProperty('--z', Math.min(1, d / WEIT)); zieh.classList.toggle('reif', d >= WEIT); };
  const innen = n => { for (; n && n !== document.body; n = n.parentElement) if (n.scrollTop > 0) return true; return false; };
  document.addEventListener('touchstart', e => {
    z0 = null;
    if (laeuft || e.touches.length > 1 || scrollY > 0 || document.querySelector('dialog[open]') || e.target.closest('#mmAll,canvas,input,textarea,select,.zb.sel') || innen(e.target)) return;
    z0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, d: 0 };
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!z0) return;
    const t = e.touches[0], d = t.clientY - z0.y;
    if (e.touches.length > 1 || scrollY > 0 || d < -8 || Math.abs(t.clientX - z0.x) > Math.max(30, d) || document.querySelector('.wz,.zb.neu,.zb.drag')) { z0 = null; return zeig(0); }
    z0.d = d;
    zeig(d - 24);
  }, { passive: true });
  const los = async e => {
    const reif = e.type === 'touchend' && z0 && z0.d - 24 >= WEIT;
    z0 = null;
    if (!reif) { if (!laeuft) zeig(0); return; }
    laeuft = true;
    zieh.classList.add('dreht');
    dispatchEvent(new Event('auffrischen'));
    const ok = await reload();
    laeuft = false;
    zieh.classList.remove('dreht');
    zeig(0);
    window.planer.toast(ok ? 'Alles auf dem neuesten Stand' : 'Aktualisieren hat nicht geklappt, du siehst den letzten Stand', null);
  };
  document.addEventListener('touchend', los, { passive: true });
  document.addEventListener('touchcancel', los, { passive: true });
})();
