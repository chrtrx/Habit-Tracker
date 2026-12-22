// Apple-Kalender: zeigt Termine unter „Heute“ und „Woche“. Lädt nach app.js.
(() => {
  const URL_ = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-kalender';
  // Öffentlicher Schlüssel, darf im Code stehen
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImVnd3FldnVhZXl2eWFnaWRqaGx6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE2ODYzMDgsImV4cCI6MjA5NzI2MjMwOH0.LOaB-AB1qo4snEDr22VVEfdcg4XnPuESD9oY8QcQL70';
  const CONF = 'planer:kalender', CACHE = 'planer:kalender-cache'; // nicht „np:“, bleibt damit aus dem Backup
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const pk = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const shift = (k, n) => { const d = pk(k); d.setDate(d.getDate() + n); return iso(d); };
  const conf = () => ({ links: [], hide: [], ...read(CONF) });
  const active = c => c.links.length > 0 || !!c.user;
  const TEXT = { login: 'Apple-ID oder App-Passwort stimmt nicht', link: 'Link nicht gefunden oder nicht freigegeben', net: 'Keine Verbindung' };

  async function load(from, c = conf()) {
    const to = shift(from, 7);
    let r;
    try {
      r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout(30000), headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: 'Bearer ' + ANON },
        body: JSON.stringify({ from, to, start: +pk(from), end: +pk(to), links: c.links, user: c.user, pass: c.pass }) });
    } catch { throw Object.assign(new Error(), { code: 'net' }); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(), { code: j.error });
    return j;
  }

  /* ---- Anzeige ---- */
  const hm = d => String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  function onDay(k) {
    const w = weeks[monday(k)], hide = conf().hide;
    if (!w) return [];
    const color = Object.fromEntries(w.calendars.map(c => [c.id, /^#[0-9a-f]{6}/i.test(c.color) ? c.color.slice(0, 7) : '#ffb08a']));
    return w.events.filter(e => !hide.includes(e.c)).flatMap(e => {
      if (e.a) return e.s <= k && (k < e.e || k === e.s) ? [{ ...e, time: '', o: 0 }] : [];
      const s = new Date(e.s), n = new Date(e.e), a = pk(k), b = pk(shift(k, 1));
      if (!(s < b && (n > a || (+s === +n && s >= a)))) return [];
      return [{ ...e, time: s < a ? 'bis ' + (n >= b ? '24:00' : hm(n)) : hm(s), o: s < a ? 1 : +s }];
    }).sort((x, y) => x.o - y.o).map(e => ({ ...e, color: color[e.c] }));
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
    document.querySelectorAll('.cal').forEach(n => n.remove());
    document.querySelectorAll('#week .wd').forEach(w => w.querySelector('h3').insertAdjacentHTML('afterend',
      onDay(w.dataset.k).map(e => `<div class="ev cal" style="--c:${e.color}">${e.time ? `<time>${e.time}</time>` : ''}${esc(e.t)}</div>`).join('')));
    const day = shownDay(), list = day ? onDay(day) : [];
    const empty = $('tList').querySelector('.empty');
    if (empty) empty.hidden = list.length > 0;
    $('tList').insertAdjacentHTML('afterbegin', list.map(e => `<li class="row cal" style="--c:${e.color}"><i></i><span class="tx"><span class="tag">${e.time || 'Ganztägig'}</span> ${esc(e.t)}${e.l ? `<br><small class="mute">${esc(e.l)}</small>` : ''}</span></li>`).join(''));
    observe();
  }
  async function refresh(force) {
    const k = document.querySelector('#week .wd')?.dataset.k;
    if (!k || !active(conf())) return;
    weeks[k] ||= read(CACHE)[k];
    paint();
    if (!force && Date.now() - (asked[k] || 0) < 5 * 60e3) return;
    asked[k] = Date.now();
    try {
      weeks[k] = await load(k);
      const c = read(CACHE);
      c[k] = weeks[k];
      Object.keys(c).sort().slice(0, -8).forEach(x => delete c[x]);
      write(CACHE, c);
      state('Verbunden');
      if (!$('calList').children.length) card();
    } catch (e) { asked[k] = 0; state((TEXT[e.code] || 'Apple antwortet gerade nicht') + (weeks[k] ? ', letzter Stand' : '')); }
    paint();
  }
  // Der Planer zeichnet Heute und Woche bei jeder Änderung neu, danach ergänzen wir die Termine
  const watch = new MutationObserver(() => refresh());
  const observe = () => ['week', 'tList'].forEach(id => watch.observe($(id), { childList: true }));

  /* ---- Einstellungen ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  $('cConnect').append(el);
  const state = t => { $('calState').textContent = t; };
  function card() {
    const c = conf(), on = active(c);
    const cals = [...new Map(Object.values({ ...read(CACHE), ...weeks }).flatMap(w => w?.calendars || []).map(x => [x.id, x])).values()];
    el.innerHTML = `<div class="hd"><h3>Apple-Kalender</h3><small id="calState">${on ? 'Verbunden' : 'Nicht verbunden'}</small></div>
      <div id="calList">${on ? cals.map(x => `<label><input type="checkbox" data-cal="${esc(x.id)}"${c.hide.includes(x.id) ? '' : ' checked'}> ${esc(x.name)}</label>`).join('') : ''}</div>
      <details${on ? '' : ' open'}><summary>${on ? 'Weiteren Kalender per Link' : 'Mit Freigabe-Link (ohne Passwort)'}</summary>
        <p class="mute">Kalender-App → Kalender → ⓘ → „Öffentlicher Kalender“ einschalten → Link teilen und kopieren. Jeder mit dem Link kann die Termine lesen.</p>
        <form class="in" id="calLink"><input name="l" autocomplete="off" autocapitalize="off" placeholder="webcal://…" aria-label="Freigabe-Link"><button class="add">Hinzufügen</button></form></details>
      ${c.user ? '' : `<details><summary>Privat mit App-Passwort (alle Kalender)</summary>
        <p class="mute">Auf account.apple.com unter „Anmelden und Sicherheit“ ein App-spezifisches Passwort erstellen. Nicht dein normales Apple-Passwort verwenden. Es bleibt auf diesem Gerät.</p>
        <form id="calAcc"><div class="in"><input name="u" type="email" autocomplete="off" placeholder="Apple-ID (E-Mail)" aria-label="Apple-ID"></div>
        <div class="in"><input name="p" type="password" autocomplete="off" placeholder="xxxx-xxxx-xxxx-xxxx" aria-label="App-Passwort"><button class="add">Verbinden</button></div></form></details>`}
      ${on ? '<button class="pill" id="calOff">Trennen</button>' : ''}`;
  }
  const thisMonday = () => document.querySelector('#week .wd')?.dataset.k || monday(iso(new Date()));
  async function connect(extra, c) {
    state('Prüfe …');
    // Nur die neue Quelle prüfen, damit eine alte Störung nicht verwirrt
    try { await load(thisMonday(), { links: [], ...extra }); } catch (e) { state(TEXT[e.code] || (extra.links ? 'Link nicht lesbar, bitte prüfen' : 'Apple antwortet gerade nicht')); return; }
    write(CONF, c);
    localStorage.removeItem(CACHE);
    location.reload();
  }
  el.addEventListener('submit', e => {
    e.preventDefault();
    const f = e.target.elements, c = conf();
    if (e.target.id === 'calLink') {
      const l = f.l.value.trim();
      if (l && !c.links.includes(l)) connect({ links: [l] }, { ...c, links: [...c.links, l] });
    } else {
      const user = f.u.value.trim(), pass = f.p.value.trim();
      if (!user || !pass) return;
      if (!/^[a-z]{4}(-?[a-z]{4}){3}$/i.test(pass)) { state('Das ist kein App-spezifisches Passwort'); return; }
      connect({ user, pass }, { ...c, user, pass });
    }
  });
  el.addEventListener('change', e => {
    const id = e.target.dataset.cal;
    if (!id) return;
    const c = conf();
    c.hide = e.target.checked ? c.hide.filter(x => x !== id) : [...c.hide, id];
    write(CONF, c);
    paint();
  });
  el.addEventListener('click', e => {
    if (e.target.id !== 'calOff' || !confirm('Apple-Kalender trennen?')) return;
    localStorage.removeItem(CONF);
    localStorage.removeItem(CACHE);
    location.reload();
  });

  card();
  observe();
  refresh();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refresh(); });
})();
