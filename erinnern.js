// Push-Mitteilungen vor jedem Eintrag mit Uhrzeit und morgens ein Briefing, ohne weitere App. Lädt nach heute.js.
// Der Text wird schon hier für das Gerät verschlüsselt (RFC 8291). Der Server kennt nur Zeitpunkt und Zustelladresse.
(() => {
  const STATE = 'planer:push', VOR = 'planer:push-vor', LOG = 'planer:push-log', FRUEH = 'planer:push-brief', NEU = 'planer:push-neu'; // bleiben aus dem Backup
  const URL_ = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-push', TAGE = 10;
  const { key, addD, pk, todayK } = window.planer, { anon } = window.kalender;
  const json = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const read = () => json(STATE, null), write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const ahead = () => +json(VOR, 15) || 15;
  const frueh = () => json(FRUEH, 7); // Uhrzeit des Briefings, 0 ist aus
  const nochmal = () => json(NEU, 0) === 1 && !!frueh(); // bei neuen Werten nochmal melden, nur auf Wunsch
  const two = n => String(n).padStart(2, '0'), uhr = d => `${two(d.getHours())}:${two(d.getMinutes())}`;
  const can = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

  /* ---- Verschlüsseln ---- */
  const utf = s => new TextEncoder().encode(s), cat = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of l) { o.set(x, i); i += x.length; } return o; };
  const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const hkdf = async (salt, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  async function seal(sub, text) {
    const ec = { name: 'ECDH', namedCurve: 'P-256' }, ua = new Uint8Array(sub.getKey('p256dh')), auth = new Uint8Array(sub.getKey('auth'));
    const pair = await crypto.subtle.generateKey(ec, true, ['deriveBits']), own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', ua, ec, false, []) }, pair.privateKey, 256));
    const ikm = await hkdf(auth, shared, cat(utf('WebPush: info\0'), ua, own), 32), salt = crypto.getRandomValues(new Uint8Array(16));
    const k = await hkdf(salt, ikm, utf('Content-Encoding: aes128gcm\0'), 16), iv = await hkdf(salt, ikm, utf('Content-Encoding: nonce\0'), 12);
    const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', k, 'AES-GCM', false, ['encrypt']), cat(utf(text), Uint8Array.of(2)));
    return b64(cat(salt, Uint8Array.of(0, 0, 16, 0, own.length), own, new Uint8Array(c)));
  }
  // „web_push: 8030“: neuere iPhones zeigen die Mitteilung damit selbst an, ältere über sw.js
  const letter = (title, body, at) => JSON.stringify({ web_push: 8030, notification: { title, body, lang: 'de', tag: 'planer-' + at, navigate: new URL(`./index.html#timer=${at}~${encodeURIComponent(title)}`, location.href).href } });

  /* ---- Was ansteht ---- */
  function plan() {
    const now = Date.now(), log = json(LOG, {}), out = [], k0 = todayK();
    const ende = now + TAGE * 864e5; // eine Woche vorher erinnern heißt: weiter vorausschauen
    for (let n = 0; n < TAGE + 8; n++) {
      const k = key(addD(pk(k0), n)), [y, m, d] = k.split('-').map(Number);
      for (const x of window.tagesplan(k)) {
        const ganz = !x.time && !x.folgt && !x.todo && Number.isInteger(x.al); // ganztägig nur, wenn am Eintrag eine Erinnerung steht
        if (x.done || x.al === null || !ganz && !/^\d\d:\d\d$/.test(x.time || '')) continue; // „bis …“ vom Vortag
        const vor = (x.al ?? ahead()) * 6e4, at = ganz ? +new Date(y, m - 1, d) : +new Date(y, m - 1, d, +x.time.slice(0, 2), +x.time.slice(3)), t = String(x.text || '').trim().slice(0, 90) || 'Termin', id = at + '|' + t;
        if (at - vor > ende || at <= now + 3e4 || out.some(o => o.id === id)) continue;
        // Zu kurzfristig für den Vorlauf: dann zum Beginn, außer es wurde schon erinnert
        const late = at - vor <= now + 3e3;
        if (late && (ganz || log[id] && log[id] <= now)) continue;
        out.push({ id, t, at, w: late ? at : at - vor, ...(ganz ? { ganz } : {}) });
      }
    }
    return out.sort((a, b) => a.w - b.w).slice(0, 70);
  }

  /* ---- Morgen-Briefing. Schlaf und Form stehen erst am Morgen fest, die ergänzt sw.js beim Eintreffen (Marke „brief“, darum ohne web_push) ---- */
  function brief(k, neu) {
    const list = window.tagesplan(k).filter(x => !x.done), cut = t => { t = String(t || '').trim(); return t.length > 42 ? t.slice(0, 41).trimEnd() + '…' : t; };
    const say = x => [x.time, cut(x.text) || 'Termin', x.kind === 'train' && x.secs ? `(${window.intervals.dur(x.secs)})` : ''].filter(Boolean).join(' ');
    const line = (name, l, n) => l.length ? [`${name}: ${l.slice(0, n).map(say).join(', ')}${l.length > n ? ` und ${l.length - n} mehr` : ''}`] : [];
    const kind = (...w) => list.filter(x => w.includes(x.kind)), rest = list.filter(x => !['train', 'cal'].includes(x.kind));
    const oben = [...line('Training', kind('train'), 2), ...line('Termine', kind('cal'), 3)], unten = line('Aufgaben', rest, 3);
    if (!oben.length && !unten.length) oben.push('Heute steht nichts im Planer.');
    return JSON.stringify({ notification: { title: (neu ? 'Neue Werte für deinen ' : 'Guten Morgen, dein ') + pk(k).toLocaleDateString('de-DE', { weekday: 'long' }), body: [...oben, ...unten].join('\n'), lang: 'de', tag: 'planer-brief', ...(neu ? { renotify: true } : {}), navigate: new URL('./index.html', location.href).href }, brief: { k, n: oben.length } });
  }
  function briefe() {
    const h = frueh(), now = Date.now(), k0 = todayK();
    return !h ? [] : Array.from({ length: TAGE }, (_, n) => { const d = addD(pk(k0), n), k = key(d); return { k, w: +new Date(d.getFullYear(), d.getMonth(), d.getDate(), h) }; }).filter(x => x.w > now + 6e4).map(x => ({ ...x, text: brief(x.k) }));
  }
  // Bis 12 Uhr schaut der Server nach neuen Werten und schickt dann dieses vorbereitete Briefing
  function wach() {
    const iv = nochmal() && localStorage.getItem('planer:intervals-key'), h = frueh(), now = Date.now(), k0 = todayK();
    if (!iv || !/^[\w-]{3,100}$/.test(iv)) return null;
    const tage = Array.from({ length: TAGE }, (_, n) => { const d = addD(pk(k0), n), k = key(d), um = h => +new Date(d.getFullYear(), d.getMonth(), d.getDate(), h); return { k, a: um(h), u: um(12) }; }).filter(x => x.u > now + 6e4).map(x => ({ ...x, text: brief(x.k, true) }));
    return { key: iv, tage };
  }
  const kurz = t => { let h = 0; for (const c of t) h = h * 31 + c.charCodeAt(0) | 0; return h; }; // nur um Änderungen zu merken
  // sw.js kommt nicht an localStorage heran, darum liegt der Schlüssel für intervals.icu auch in der Datenbank dieses Geräts
  const ablage = v => new Promise((ok, no) => {
    const r = indexedDB.open('planer-sw', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onerror = () => no(r.error);
    r.onsuccess = () => { const t = r.result.transaction('kv', 'readwrite'), s = t.objectStore('kv'); v ? s.put(v, 'intervals') : s.delete('intervals'); t.oncomplete = () => { r.result.close(); ok(); }; t.onerror = () => no(t.error); };
  });
  const merken = () => ablage(can && read() && frueh() && localStorage.getItem('planer:intervals-key')).catch(() => {});

  /* ---- Senden ---- */
  async function post(body) {
    const r = await fetch(URL_, { method: 'POST', signal: AbortSignal.timeout?.(20000), headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + anon }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error('server');
    return r.json();
  }
  async function subscribe() {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription() || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: un64((await post({ op: 'key' })).key) });
  }
  function wann(x) {
    const d = new Date(x.at), min = Math.round((x.at - x.w) / 6e4), tage = Math.round((pk(key(d)) - pk(key(new Date(x.w)))) / 864e5), tag = tage === 1 ? 'Morgen' : d.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
    if (x.ganz) return `${tag}, ganztägig`;
    return !min ? `Beginnt jetzt, um ${uhr(d)} Uhr` : min < 60 ? `In ${min} Minuten, um ${uhr(d)} Uhr` : min === 60 ? `In einer Stunde, um ${uhr(d)} Uhr` : tage ? `${tag} um ${uhr(d)} Uhr` : `In ${Math.round(min / 60)} Stunden, um ${uhr(d)} Uhr`;
  }
  let timer = 0, busy = false, again = false, note = '';
  async function send(test) { // test: 'timer' oder 'brief'
    clearTimeout(timer); timer = 0;
    const s = read();
    if (!s) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      if (Notification.permission !== 'granted') throw new Error('erlaubnis');
      const sub = await subscribe(), list = plan(), morgens = briefe(), w = wach(), sig = JSON.stringify([sub.endpoint, list.map(x => [x.id, x.w]), morgens, ...(w ? [kurz(w.key), w.tage.map(x => [x.k, x.a, kurz(x.text)])] : [])]);
      await merken();
      // Unverändert: höchstens zweimal am Tag erneuern
      if (test || sig !== s.sent || Date.now() - s.at > 12 * 36e5) {
        const queue = await Promise.all(list.map(async x => ({ a: x.w, u: x.at + 6e4, b: await seal(sub, letter(x.t, wann(x), x.at)) })));
        for (const x of morgens) queue.push({ a: x.w, u: x.w + 3 * 36e5, b: await seal(sub, x.text) });
        if (test === 'brief') queue.push({ a: Date.now() - 1000, u: Date.now() + 6e5, b: await seal(sub, brief(todayK())) });
        if (test === 'timer') { const at = Date.now() + 10 * 6e4; queue.push({ a: Date.now() - 1000, u: at, b: await seal(sub, letter('Test: So erinnert dich der Planer', `In 10 Minuten, um ${uhr(new Date(at))} Uhr`, at)) }); }
        if (!read()) return; // inzwischen ausgeschaltet
        const achte = w && { key: w.key, tage: await Promise.all(w.tage.map(async ({ text, ...x }) => ({ ...x, b: await seal(sub, text) }))) };
        if (!read()) return;
        await post({ op: 'put', token: s.token, endpoint: sub.endpoint, queue, ...(achte ? { wach: achte } : {}) });
        const now = Date.now(), old = json(LOG, {}), log = {};
        for (const [id, w] of Object.entries(old)) if (w <= now && +id.split('|')[0] > now) log[id] = w; // schon erinnert, noch nicht begonnen
        for (const x of list) log[x.id] ??= x.w;
        localStorage.setItem(LOG, JSON.stringify(log));
        if (read()) write({ ...s, sent: sig, at: now, n: list.length + morgens.length });
        if (test) await post({ op: 'tick' });
      }
      note = '';
      return true;
    } catch (e) { note = e.message === 'erlaubnis' ? 'Mitteilungen sind im iPhone ausgeschaltet' : 'Keine Verbindung, wird nachgeholt'; }
    finally { busy = false; state(); if (again) { again = false; soon(); } }
  }
  window.erinnern = { an: () => can && read() ? ahead() : 0 };
  const soon = () => { if (can && read()) { clearTimeout(timer); timer = setTimeout(send, 1500); } };

  /* ---- Karte unter „Verbindungen“ ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  el.id = 'er';
  document.getElementById('cConnect').append(el);
  function state() {
    const e = document.getElementById('erState'), s = read();
    if (e) e.textContent = !s ? 'Aus' : note || (s.at ? s.n ? `${s.n} geplant` : 'Nichts geplant' : 'Verbinde …');
  }
  function card() {
    const on = can && read();
    el.innerHTML = `<div class="hd"><h3>Erinnerungen</h3><small id="erState" role="status"></small></div>` + (on
      ? `<p class="mute" id="erVorT">Minuten vor jedem Eintrag, am Eintrag änderbar</p><div class="seg" role="group" aria-labelledby="erVorT" style="grid-template-columns:repeat(4,1fr)">${[5, 10, 15, 30].map(v => `<button data-vor="${v}" aria-pressed="${v === ahead()}">${v}</button>`).join('')}</div>
        <p class="mute" id="erFrT">Briefing am Morgen, Uhrzeit</p><div class="seg" role="group" aria-labelledby="erFrT" style="grid-template-columns:repeat(5,1fr)">${[0, 6, 7, 8, 9].map(v => `<button data-frueh="${v}" aria-pressed="${v === frueh()}">${v || 'Aus'}</button>`).join('')}</div>
        ${window.intervals.connected() && frueh() ? `<p class="mute" id="erNeuT">Nochmal melden, wenn neue Werte da sind</p><div class="seg" role="group" aria-labelledby="erNeuT" style="grid-template-columns:repeat(2,1fr)">${[0, 1].map(v => `<button data-neu="${v}" aria-pressed="${v === +nochmal()}">${v ? 'Ein' : 'Aus'}</button>`).join('')}</div>` : ''}
        <p class="mute sm">Training, Termine, Schlaf, Ruhepuls und Form in einer Mitteilung. ${nochmal() && window.intervals.connected() ? 'Bis 12 Uhr schaut dein Server alle 5 Minuten bei intervals.icu nach. Dafür liegen dein Schlüssel und die letzten Werte verschlüsselt dort. „Aus“ löscht beides.' : 'Schlaf und Form holt dieses Gerät dafür selbst bei intervals.icu, sie gehen nicht über den Server. Für „Nochmal melden“ legt es deinen Schlüssel für intervals.icu verschlüsselt auf dem Server ab.'}</p>
        <p class="mute sm">Tippst du auf eine Mitteilung, läuft im Planer der Timer. Termine, die du nur im Apple-Kalender änderst, kennt der Planer nach dem nächsten Öffnen.</p>
        <button class="add" id="erBrief">Briefing jetzt zeigen</button><button class="pill" id="erTest">Erinnerung testen</button><button class="pill" id="erOff">Ausschalten</button><p class="msg" role="status"></p>`
      : can ? `<p class="mute">Der Planer schickt dir vor jedem Eintrag mit Uhrzeit eine Mitteilung und morgens ein Briefing, auch wenn er geschlossen ist. Der Text wird auf diesem Gerät verschlüsselt, der Server kennt nur die Uhrzeit.</p><button class="add" id="erOn">Erinnerungen einschalten</button><p class="msg" role="alert"></p>`
      : `<p class="mute">Mitteilungen gehen nur, wenn du den Planer über sein Symbol auf dem Home-Bildschirm öffnest (ab iOS 16.4).</p>`);
    state();
  }
  const say = t => { const m = el.querySelector('.msg'); if (m) m.textContent = t; };
  el.addEventListener('click', async e => {
    const b = e.target, id = b.id, vor = b.dataset?.vor, fr = b.dataset?.frueh, neu = b.dataset?.neu;
    if (neu) { localStorage.setItem(NEU, neu); card(); el.querySelector(`[data-neu="${neu}"]`).focus(); soon(); return; }
    if (fr) { localStorage.setItem(FRUEH, fr); card(); el.querySelector(`[data-frueh="${fr}"]`).focus(); soon(); return; }
    if (vor) { localStorage.setItem(VOR, vor); el.querySelectorAll('[data-vor]').forEach(x => x.setAttribute('aria-pressed', x === b)); soon(); return; }
    if (id === 'erOn') {
      b.disabled = true;
      const p = await Notification.requestPermission().catch(() => 'denied');
      if (p !== 'granted') { b.disabled = false; say('Nicht erlaubt. Schalte sie in den iPhone-Einstellungen unter Mitteilungen → Planer ein.'); return; }
      write({ token: [...crypto.getRandomValues(new Uint8Array(32))].map(x => two(x.toString(16))).join(''), sent: '', at: 0 });
      card();
      if (await send()) voraus();
    }
    if (id === 'erTest' || id === 'erBrief') { b.disabled = true; say('Sende …'); const ok = await send(id === 'erBrief' ? 'brief' : 'timer'); b.disabled = false; say(ok ? 'Gesendet. Die Mitteilung kommt in wenigen Sekunden.' : note || 'Bitte gleich noch einmal versuchen.'); }
    if (id === 'erOff') {
      b.disabled = true;
      // Erst löschen, dann vergessen: ohne Token käme man an die Liste nicht mehr heran
      try { await post({ op: 'del', token: read().token }); } catch { b.disabled = false; say('Keine Verbindung, versuch es gleich noch einmal.'); return; }
      [STATE, LOG].forEach(k => localStorage.removeItem(k));
      clearTimeout(timer); note = ''; merken();
      (await (await navigator.serviceWorker.ready).pushManager.getSubscription())?.unsubscribe().catch(() => {});
      card();
    }
  });
  card();

  /* ---- Timer nach dem Antippen ---- */
  const box = document.createElement('dialog');
  box.id = 'erTimer';
  box.innerHTML = '<p></p><b role="timer"></b><small></small><button class="add">Schließen</button>';
  document.body.append(box);
  let tick = 0;
  box.addEventListener('close', () => clearInterval(tick));
  box.addEventListener('click', e => { if (e.target === box || e.target.tagName === 'BUTTON') box.close(); });
  function open(hash) {
    const m = hash.match(/^#timer=(\d{12,14})~(.*)$/);
    if (!m) return;
    history.replaceState(history.state, '', location.pathname + location.search);
    const at = +m[1];
    let t = ''; try { t = decodeURIComponent(m[2]); } catch { /* egal */ }
    if (Date.now() - at > 60 * 6e4) return; // alte Mitteilung: einfach den Planer zeigen
    box.querySelector('p').textContent = t.slice(0, 90);
    const f = () => {
      const r = Math.round((at - Date.now()) / 1000), n = Math.abs(r), h = Math.floor(n / 3600);
      box.querySelector('b').textContent = (h ? h + ':' + two(Math.floor(n / 60) % 60) : Math.floor(n / 60)) + ':' + two(n % 60);
      box.querySelector('small').textContent = r > 0 ? `bis zum Beginn um ${uhr(new Date(at))} Uhr` : `seit dem Beginn um ${uhr(new Date(at))} Uhr`;
    };
    clearInterval(tick); f(); tick = setInterval(f, 250);
    if (!box.open) box.showModal();
  }
  addEventListener('hashchange', () => open(location.hash));
  navigator.serviceWorker?.addEventListener('message', e => { if (typeof e.data?.timer === 'string') open(new URL(e.data.timer).hash); });
  open(location.hash);

  /* ---- Auf dem Laufenden bleiben ---- */
  const voraus = () => {
    if (!can || !read()) return;
    window.kalender.voraus(TAGE);
    // Training dieser und der nächsten zwei Wochen, je Woche ab Montag
    const d = pk(todayK()), mo = addD(d, -((d.getDay() + 6) % 7));
    for (const n of [0, 7, 14]) window.intervals.ensureWeek(key(addD(mo, n)));
  };
  const mo = new MutationObserver(soon);
  for (const id of ['tList', 'week', 'inbox']) { const n = document.getElementById(id); if (n) mo.observe(n, { childList: true }); }
  for (const t of ['bloecke', 'kalender', 'online', 'intervals']) addEventListener(t, soon);
  // Beim Verlassen sofort, das iPhone hält die Seite gleich danach an
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { voraus(); soon(); } else if (timer) send(); });
  voraus(); soon(); merken();
})();
