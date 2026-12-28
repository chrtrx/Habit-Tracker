// To-dos als echte Erinnerungen auf dem iPhone: Der Planer gleicht sie mit einer eigenen Liste auf dem Server ab,
// das iPhone bindet dieselbe Liste als CalDAV-Account ein. Erst nach dem Einschalten. Lädt nach eintragen.js.
(() => {
  const STATE = 'planer:aufgaben'; // { token, map: {u: {i: Eintrag, r: Stand, f: Felder beim letzten Abgleich}} }, bleibt aus dem Backup
  const OHNE = 'planer:todo-kalender'; // 'aus': To-dos stehen nicht mehr mit ○ im Kalender
  const SERVER = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-erinnerungen/';
  const { S, key, pk, addD, todayK, saveItem, render, toast } = window.planer, { anon, conf } = window.kalender, E = window.eintrag;
  const read = () => { try { const s = JSON.parse(localStorage.getItem(STATE)); return s?.token ? { map: {}, ...s } : null; } catch { return null; } };
  const write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const kurz = t => String(t).slice(0, 40), eben = t => String(t || '').replace(/\r\n?/g, '\n').trim();
  const eigen = u => u.startsWith('planer-');

  /* ---- Ein To-do in der gemeinsamen Form ---- */
  function hier(i, u) {
    const f = { t: eben(i.text).replace(/\s*\n\s*/g, ' ').slice(0, 200).trim() || 'Erinnerung', n: eben(i.notiz).slice(0, 4000).trim(), url: /^https?:\/\//i.test(i.url || '') ? i.url.slice(0, 500) : '', d: i.date || '', z: i.date && i.time || '', f: !!i.done };
    // Klingelt schon der Planer, bekommt Apple keinen eigenen Hinweis. An Einträge aus Apple rührt der Planer dabei nie
    if (eigen(u)) f.al = !f.z || window.erinnern?.an() || i.al === null ? null : i.al ?? 0;
    return f;
  }
  function dort(x) {
    const f = { t: x.t || 'Erinnerung', n: eben(x.n), url: x.url || '', d: x.d || '', z: x.z || '', f: !!x.f };
    if (x.s != null) { const d = new Date(x.s); f.d = key(d); f.z = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
    return f;
  }
  const FELDER = ['t', 'n', 'url', 'd', 'z', 'f'];
  const anders = (a, b, l = FELDER) => l.filter(k => (a[k] ?? null) !== (b[k] ?? null));
  function paket(f, l) { // nur Geändertes, Tag und Uhrzeit immer zusammen
    const o = {};
    for (const k of l) {
      if (k === 'd' || k === 'z') { o.d = f.d; if (f.z) { const t = pk(f.d); t.setHours(+f.z.slice(0, 2), +f.z.slice(3)); o.s = +t; } }
      else o[k] = f[k];
    }
    if ('al' in f && ('d' in o || 'al' in o)) o.al = f.al;
    return o;
  }
  const NEU = { t: 'text', n: 'notiz', url: 'url', d: 'date', z: 'time', f: 'done' };
  // Serien stehen Wochen voraus im Plan, in Apple reichen die nächsten zwei Wochen
  const passt = i => E.istTodo(i) && !i.done && (!i.date || i.date >= key(addD(pk(todayK()), -30)) && !(i.serie && i.date > key(addD(pk(todayK()), 14))));

  /* ---- Vergleicht Server und Planer: übernimmt Änderungen von dort, liefert die von hier ---- */
  function vergleiche(s, items) {
    const ops = [], je = new Map(S.items.map(i => [i.id, i])), rows = new Map(items.map(x => [x.u, x])), tot = [], namen = [];
    let neu = 0;
    for (const [u, m] of Object.entries(s.map)) {
      if (m.x) continue;
      const i = je.get(m.i), x = rows.get(u);
      if (!i || !E.istTodo(i)) { // hier gelöscht oder jetzt ein Termin. Ein ganz leerer Planer löscht nichts
        if (!x || x.x) delete s.map[u];
        else if (S.items.length) ops.push({ u, r: x.r, del: 1 });
        continue;
      }
      const f = hier(i, u), ich = anders(f, m.f, eigen(u) ? [...FELDER, 'al'] : FELDER);
      if (!x) { delete s.map[u]; continue; }
      if (x.x) { if (ich.some(k => k !== 'al')) delete s.map[u]; else tot.push([u, i]); continue; }
      const da = dort(x), sie = anders(da, m.f).filter(k => !ich.includes(k)); // haben beide geändert, gilt hier das eigene
      m.r = x.r;
      if (sie.length) {
        const alt = i.text, n = Object.fromEntries(sie.map(k => [NEU[k], da[k]]));
        if ('date' in n || 'time' in n) { n.todo = true; if (!da.d) { n.date = null; n.time = ''; } }
        E.setze(i, n);
        for (const k of sie) m.f[k] = da[k];
        if (eigen(u) && !ich.includes('al') && (sie.includes('d') || sie.includes('z'))) m.f.al = hier(i, u).al; // Apple hat seinen Hinweis selbst mitgezogen
        namen.push([alt, sie.includes('f') && da.f]);
      }
      if (ich.length) ops.push({ u, r: x.r, f: paket(f, ich), voll: f });
    }
    const verbunden = new Set(Object.values(s.map).map(m => m.i));
    for (const x of items) {
      if (x.x || x.f || s.map[x.u]) continue;
      const f = dort(x), mein = eigen(x.u) && S.items.find(i => window.eintragen.kennung(i) === x.u && !verbunden.has(i.id));
      if (mein) { s.map[x.u] = { i: mein.id, r: x.r, f }; verbunden.add(mein.id); continue; }
      const i = { id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: f.t, date: f.d || null, time: f.z, todo: true, done: false, created: Date.now() };
      if (f.n) i.notiz = f.n;
      if (window.termin.link(f.url)) i.url = f.url;
      if (f.z && x.w) i.al = null; // Apple klingelt schon
      S.items.push(i); saveItem(i); verbunden.add(i.id);
      s.map[x.u] = { i: i.id, r: x.r, f };
      neu++; namen.push([f.t, false, true]);
    }
    for (const i of S.items) {
      if (verbunden.has(i.id) || !passt(i)) continue;
      const u = window.eintragen.kennung(i), x = rows.get(u);
      if (s.map[u] || x && !x.x) continue;
      const f = hier(i, u);
      ops.push({ u, r: 0, f: paket(f, [...FELDER, 'al']), voll: f, i: i.id });
    }
    return { ops, tot, namen, neu };
  }
  function loesche(s, tot) {
    if (tot.length > 3 && !confirm(`${tot.length} Erinnerungen wurden auf dem iPhone gelöscht. Auch hier löschen?`)) { for (const [u] of tot) s.map[u].x = 1; return; }
    const undo = E.merke();
    for (const [u] of tot) delete s.map[u];
    E.weg(tot.map(x => x[1]));
    toast(tot.length === 1 ? 'In Erinnerungen gelöscht: ' + kurz(tot[0][1].text) : `${tot.length} Erinnerungen gelöscht`, undo);
  }

  /* ---- Abgleichen ---- */
  async function post(body) {
    const r = await fetch(SERVER, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + anon }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error('server'), { code: j.error });
    return j;
  }
  let busy = false, again = false, timer = 0, note = '';
  const stoert = () => document.querySelector('.wz,.zb.drag,.zb.neu,.swiping,dialog[open]:not(#einst)');
  async function sync() {
    clearTimeout(timer); timer = 0;
    if (!read() || !S.da || !navigator.onLine || window.geraete?.neben()) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      const token = read().token;
      let ops = [];
      for (let runde = 0; runde < 30; runde++) {
        const los = ops.slice(0, 50);
        let r;
        try { r = await post({ op: 'stand', token, ops: los.map(({ voll, i, ...o }) => o) }); } catch (e) {
          if (e.code !== 'none') throw e;
          r = await post({ op: 'an', token }); // Liste gibt es nicht mehr: neu anlegen und alles wieder eintragen
          const s = read(); if (s?.token === token) { s.map = {}; write(s); }
        }
        const s = read();
        if (s?.token !== token) break; // inzwischen ausgeschaltet
        const rows = new Map(r.items.map(x => [x.u, x])), ok = new Set(r.ok);
        for (const o of los) if (ok.has(o.u)) { if (o.del) delete s.map[o.u]; else s.map[o.u] = { i: o.i ?? s.map[o.u]?.i, r: rows.get(o.u)?.r, f: o.voll }; }
        s.iphone = r.iphone; s.haken = r.haken; s.at = Date.now();
        if (stoert()) { write(s); soon(6e3); break; } // gerade in Arbeit: gleich noch einmal
        const v = vergleiche(s, r.items);
        if (v.tot.length) loesche(s, v.tot);
        write(s);
        if (v.tot.length || v.namen.length) render();
        if (v.namen.length) { const [t, f, neu] = v.namen[0]; toast(v.namen.length > 1 ? `${v.namen.length} Änderungen aus Erinnerungen` : (f ? 'Erledigt: ' : neu ? 'Neu aus Erinnerungen: ' : 'In Erinnerungen geändert: ') + kurz(t), null); }
        if (!v.ops.length) break;
        ops = v.ops;
      }
      note = '';
    } catch { note = 'Keine Verbindung, wird nachgeholt'; }
    busy = false;
    stand();
    if (again) { again = false; soon(); }
  }
  const soon = (ms = 2000) => { if (read()) { clearTimeout(timer); timer = setTimeout(sync, ms); } };

  /* ---- Karte unter „Verbindungen“ ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  el.id = 'ag';
  (document.getElementById('calList')?.closest('.conn') || document.getElementById('cConnect').lastElementChild).after(el);
  const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
  const passwort = () => { let t = ''; while (t.length < 24) for (const b of crypto.getRandomValues(new Uint8Array(32))) if (b < 248 && t.length < 24) t += ABC[b % 31]; return t; };
  const schoen = t => t.replace(/(.{6})(?=.)/g, '$1-');
  const kreise = () => conf().user && conf().write && localStorage.getItem(OHNE) !== 'aus';
  let gezeigt = '';
  function stand() {
    const s = read(), e = document.getElementById('agState');
    if (window.geraete?.neben()) { if (gezeigt !== 'neben') karte(); return; }
    const wie = !s ? 'aus' : [!!s.iphone, !!s.haken, !!kreise()].join();
    if (wie !== gezeigt) return karte();
    if (e) e.textContent = !s ? 'Aus' : note || (s.haken ? 'Verbunden' : s.iphone ? 'iPhone verbunden' : 'Wartet');
  }
  function karte() {
    const s = read();
    if (window.geraete?.neben()) { gezeigt = 'neben'; el.innerHTML = '<div class="hd"><h3>Apple Erinnerungen</h3><small id="agState">Über Hauptgerät</small></div><p class="mute">Das richtest du auf deinem Hauptgerät ein. Es gleicht auch die To-dos von hier mit ab.</p>'; return; }
    gezeigt = !s ? 'aus' : [!!s.iphone, !!s.haken, !!kreise()].join();
    const zugang = s && `<ol class="steps"><li>Öffne am iPhone <b>Einstellungen → Apps → Erinnerungen → Accounts</b>.</li><li>Tippe auf <b>Account hinzufügen → Andere → CalDAV-Account hinzufügen</b>.</li><li>Trag diese drei Angaben ein und tippe auf „Weiter“, dann auf „Sichern“.</li></ol>
      <dl class="zug"><div><dt>Server</dt><dd>${SERVER}</dd><button class="pill" data-kop="server" aria-label="Server kopieren">Kopieren</button></div><div><dt>Benutzername</dt><dd>planer</dd><button class="pill" data-kop="name" aria-label="Benutzername kopieren">Kopieren</button></div><div><dt>Passwort</dt><dd>${schoen(s.token)}</dd><button class="pill" data-kop="pass" aria-label="Passwort kopieren">Kopieren</button></div></dl>`;
    el.innerHTML = `<div class="hd"><h3>Apple Erinnerungen</h3><small id="agState"></small></div>` + (!s
      ? `<p class="mute">Deine To-dos stehen dann in der App „Erinnerungen“ und lassen sich dort abhaken. Haken, Änderungen und neue Einträge gelten auf beiden Seiten. Titel, Tag und Notiz liegen dafür lesbar auf deinem Server, geschützt durch ein eigenes Passwort. Auch To-dos ohne Tag sind dabei.</p><button class="add" id="agOn">Einrichten</button>`
      : (s.iphone ? (s.haken ? '' : '<p class="mute">Fast fertig: Hake in „Erinnerungen“ in der Liste „Planer“ etwas ab und öffne danach wieder den Planer.</p>') + `<details><summary>Zugangsdaten</summary>${zugang}</details>` : zugang)
        + (s.haken && kreise() ? '<p class="mute">Abhaken funktioniert. Die alten Einträge mit ○ im Kalender brauchst du jetzt nicht mehr.</p><button class="add" id="agKal">○ aus dem Kalender entfernen</button>' : '')
        + '<p class="mute">Das iPhone holt Neues, wenn du „Erinnerungen“ öffnest, sonst nach deinem Datenabgleich in den Einstellungen.</p><button class="pill" id="agOff">Ausschalten</button>') + '<p class="msg" role="status"></p>';
    stand();
  }
  const say = t => { el.querySelector('.msg').textContent = t; };
  el.addEventListener('click', async e => {
    const id = e.target.id, was = e.target.dataset.kop;
    if (was) {
      const t = { server: SERVER, name: 'planer', pass: schoen(read()?.token || '') }[was];
      try { await navigator.clipboard.writeText(t); e.target.textContent = 'Kopiert'; setTimeout(() => { e.target.textContent = 'Kopieren'; }, 2000); } catch { say('Kopieren ging nicht. Halte den Text gedrückt, um ihn zu kopieren.'); }
    }
    if (id === 'agOn') {
      e.target.disabled = true; say('Richte ein …');
      const token = passwort();
      try { await post({ op: 'an', token }); } catch (x) { e.target.disabled = false; say(x.code === 'full' ? 'Auf dem Server ist kein Platz mehr.' : 'Keine Verbindung. Versuch es gleich noch einmal.'); return; }
      write({ token, map: {} });
      karte(); sync();
    }
    if (id === 'agKal') { localStorage.setItem(OHNE, 'aus'); dispatchEvent(new Event('bloecke')); karte(); say('Die Einträge mit ○ werden jetzt entfernt.'); }
    if (id === 'agOff') {
      if (!confirm('Apple Erinnerungen ausschalten? Die Liste „Planer“ wird auf dem Server gelöscht. Deine To-dos bleiben im Planer. Den Account entfernst du danach in den iPhone-Einstellungen.')) return;
      e.target.disabled = true;
      try { await post({ op: 'aus', token: read().token }); } catch { e.target.disabled = false; say('Keine Verbindung, die Liste ist noch nicht gelöscht. Versuch es gleich noch einmal.'); return; }
      clearTimeout(timer);
      localStorage.removeItem(STATE);
      karte();
    }
  });
  karte();

  window.aufgaben = {
    an: () => !!read(), sync, zeig: karte,
    // To-dos, die nicht (mehr) als Termin mit ○ in den Kalender gehören
    ohne: i => localStorage.getItem(OHNE) === 'aus' || !!i && Object.entries(read()?.map || {}).some(([u, m]) => m.i === i.id && !eigen(u))
  };
  const mo = new MutationObserver(() => soon());
  for (const id of ['tList', 'week', 'inbox']) { const n = document.getElementById(id); if (n) mo.observe(n, { childList: true }); }
  for (const t of ['bloecke', 'online']) addEventListener(t, () => soon());
  addEventListener('auffrischen', () => sync());
  let nach = 0;
  document.addEventListener('visibilitychange', () => {
    clearTimeout(nach);
    if (document.visibilityState !== 'visible') { if (timer) sync(); return; }
    soon(100); nach = setTimeout(sync, 15e3); // das iPhone schickt einen Haken manchmal erst nach ein paar Sekunden
  });
  setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60e3);
  soon();
})();
