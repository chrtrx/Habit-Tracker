// Push-Mitteilungen vor jedem Eintrag mit Uhrzeit, ohne weitere App. Lädt nach heute.js.
// Der Text wird schon hier für das Gerät verschlüsselt (RFC 8291). Der Server kennt nur Zeitpunkt und Zustelladresse.
(() => {
  const STATE = 'planer:push', VOR = 'planer:push-vor', LOG = 'planer:push-log'; // bleiben aus dem Backup
  const URL_ = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-push', TAGE = 10;
  const { key, addD, pk, todayK } = window.planer, { anon } = window.kalender;
  const json = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const read = () => json(STATE, null), write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const ahead = () => +json(VOR, 10) || 10;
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
    const now = Date.now(), vor = ahead() * 6e4, log = json(LOG, {}), out = [], k0 = todayK();
    for (let n = 0; n < TAGE; n++) {
      const k = key(addD(pk(k0), n)), [y, m, d] = k.split('-').map(Number);
      for (const x of window.tagesplan(k)) {
        if (x.done || !/^\d\d:\d\d$/.test(x.time || '')) continue; // ganztägig oder „bis …“ vom Vortag
        const at = +new Date(y, m - 1, d, +x.time.slice(0, 2), +x.time.slice(3)), t = String(x.text || '').trim().slice(0, 90) || 'Termin', id = at + '|' + t;
        if (at <= now + 3e4 || out.some(o => o.id === id)) continue;
        // Zu kurzfristig für den Vorlauf: dann zum Beginn, außer es wurde schon erinnert
        const late = at - vor <= now + 3e3;
        if (late && log[id] && log[id] <= now) continue;
        out.push({ id, t, at, w: late ? at : at - vor });
      }
    }
    return out.sort((a, b) => a.w - b.w).slice(0, 80);
  }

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
  let timer = 0, busy = false, again = false, note = '';
  async function send(test) {
    clearTimeout(timer); timer = 0;
    const s = read();
    if (!s) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      if (Notification.permission !== 'granted') throw new Error('erlaubnis');
      const sub = await subscribe(), list = plan(), vor = ahead(), sig = JSON.stringify([vor, sub.endpoint, list.map(x => [x.id, x.w])]);
      // Unverändert: höchstens zweimal am Tag erneuern
      if (test || sig !== s.sent || Date.now() - s.at > 12 * 36e5) {
        const queue = await Promise.all(list.map(async x => ({ a: x.w, u: x.at + 6e4, b: await seal(sub, letter(x.t, x.w === x.at ? `Beginnt jetzt, um ${uhr(new Date(x.at))} Uhr` : `In ${vor} Minuten, um ${uhr(new Date(x.at))} Uhr`, x.at)) })));
        if (test) { const at = Date.now() + 10 * 6e4; queue.push({ a: Date.now() - 1000, u: at, b: await seal(sub, letter('Test: So erinnert dich der Planer', `In 10 Minuten, um ${uhr(new Date(at))} Uhr`, at)) }); }
        if (!read()) return; // inzwischen ausgeschaltet
        await post({ op: 'put', token: s.token, endpoint: sub.endpoint, queue });
        const now = Date.now(), old = json(LOG, {}), log = {};
        for (const [id, w] of Object.entries(old)) if (w <= now && +id.split('|')[0] > now) log[id] = w; // schon erinnert, noch nicht begonnen
        for (const x of list) log[x.id] ??= x.w;
        localStorage.setItem(LOG, JSON.stringify(log));
        if (read()) write({ ...s, sent: sig, at: now, n: list.length });
        if (test) await post({ op: 'tick' });
      }
      note = '';
      return true;
    } catch (e) { note = e.message === 'erlaubnis' ? 'Mitteilungen sind im iPhone ausgeschaltet' : 'Keine Verbindung, wird nachgeholt'; }
    finally { busy = false; state(); if (again) { again = false; soon(); } }
  }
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
      ? `<p class="mute" id="erVorT">Minuten vor jedem Eintrag mit Uhrzeit</p><div class="seg" role="group" aria-labelledby="erVorT" style="grid-template-columns:repeat(4,1fr)">${[5, 10, 15, 30].map(v => `<button data-vor="${v}" aria-pressed="${v === ahead()}">${v}</button>`).join('')}</div>
        <p class="mute sm">Tippst du auf eine Mitteilung, läuft im Planer der Timer. Termine, die du nur im Apple-Kalender änderst, kennt der Planer nach dem nächsten Öffnen.</p>
        <button class="add" id="erTest">Test senden</button><button class="pill" id="erOff">Ausschalten</button><p class="msg" role="status"></p>`
      : can ? `<p class="mute">Der Planer schickt dir vor jedem Eintrag mit Uhrzeit eine Mitteilung, auch wenn er geschlossen ist. Der Text wird auf diesem Gerät verschlüsselt, der Server kennt nur die Uhrzeit.</p><button class="add" id="erOn">Erinnerungen einschalten</button><p class="msg" role="alert"></p>`
      : `<p class="mute">Mitteilungen gehen nur, wenn du den Planer über sein Symbol auf dem Home-Bildschirm öffnest (ab iOS 16.4).</p>`);
    state();
  }
  const say = t => { const m = el.querySelector('.msg'); if (m) m.textContent = t; };
  el.addEventListener('click', async e => {
    const b = e.target, id = b.id, vor = b.dataset?.vor;
    if (vor) { localStorage.setItem(VOR, vor); el.querySelectorAll('[data-vor]').forEach(x => x.setAttribute('aria-pressed', x === b)); soon(); return; }
    if (id === 'erOn') {
      b.disabled = true;
      const p = await Notification.requestPermission().catch(() => 'denied');
      if (p !== 'granted') { b.disabled = false; say('Nicht erlaubt. Schalte sie in den iPhone-Einstellungen unter Mitteilungen → Planer ein.'); return; }
      write({ token: [...crypto.getRandomValues(new Uint8Array(32))].map(x => two(x.toString(16))).join(''), sent: '', at: 0 });
      card();
      if (await send()) voraus();
    }
    if (id === 'erTest') { b.disabled = true; say('Sende …'); const ok = await send(true); b.disabled = false; say(ok ? 'Gesendet. Die Mitteilung kommt in wenigen Sekunden.' : note || 'Bitte gleich noch einmal versuchen.'); }
    if (id === 'erOff') {
      b.disabled = true;
      // Erst löschen, dann vergessen: ohne Token käme man an die Liste nicht mehr heran
      try { await post({ op: 'del', token: read().token }); } catch { b.disabled = false; say('Keine Verbindung, versuch es gleich noch einmal.'); return; }
      [STATE, LOG].forEach(k => localStorage.removeItem(k));
      clearTimeout(timer); note = '';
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
  const voraus = () => { if (can && read()) window.kalender.voraus(TAGE); };
  const mo = new MutationObserver(soon);
  for (const id of ['tList', 'week', 'inbox']) { const n = document.getElementById(id); if (n) mo.observe(n, { childList: true }); }
  for (const t of ['bloecke', 'kalender', 'online']) addEventListener(t, soon);
  // Beim Verlassen sofort, das iPhone hält die Seite gleich danach an
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { voraus(); soon(); } else if (timer) send(); });
  voraus(); soon();
})();
