// Verbindung zu Claude: legt einen verschlüsselten Auszug (heute, morgen) ab, den Claude und Claude-Widgets über einen
// persönlichen Link lesen können. Erst nach dem Einschalten. Lädt nach heute.js. Schlaf, Form und Mindmap sind nie dabei.
(() => {
  const STATE = 'planer:claude'; // { token, id, key, sent, at }, bleibt aus dem Backup
  const FN = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/';
  const { S, day, habitsDue, key, addD, pk, todayK } = window.planer, { anon, calendars } = window.kalender;
  const read = () => { try { const s = JSON.parse(localStorage.getItem(STATE)); return s?.token && s.key && s.id ? s : null; } catch { return null; } };
  const write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const cut = (t, n = 90) => String(t ?? '').trim().slice(0, n);
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');

  function extract() {
    const cals = calendars(), k0 = todayK();
    const tage = [0, 1].map(n => {
      const k = key(addD(pk(k0), n)), [y, m, d] = k.split('-').map(Number), at = t => +new Date(y, m - 1, d, +t.slice(0, 2), +t.slice(3));
      const eintraege = window.tagesplan(k).filter(x => !(x.kind === 'train' && x.done)).slice(0, 40).map(x => {
        const cal = x.kind === 'cal', o = { titel: cut(x.text) || 'Termin', art: cal ? 'termin' : x.kind === 'train' ? 'training' : 'aufgabe', erledigt: !!x.done, beginn: null, ende: null };
        if (cal) { o.kalender = cut(cals.find(q => q.id === x.c)?.name, 40); o.farbe = x.color; if (x.time) { o.beginn = x.s; o.ende = x.e; } }
        else if (x.todo) o.kalender = 'Erinnerungen'; // daran erkennt das Widget To-dos
        if (!cal && x.time) { o.beginn = at(x.time); o.ende = o.beginn + (x.kind === 'train' ? Math.max(900, x.secs || 1800) : (x.dur || 30) * 60) * 1000; }
        return o;
      });
      // Was von den letzten Tagen offen blieb, steht heute noch mit an
      if (!n) for (const i of window.offenVonFrueher().slice(0, 10)) eintraege.push({ titel: cut(i.text) || 'To-do', art: 'aufgabe', erledigt: false, beginn: null, ende: null, kalender: 'Erinnerungen' });
      return { datum: k, eintraege, gewohnheiten: habitsDue(k).slice(0, 12).map(h => ({ name: cut(h.name, 40), erledigt: !!day(k).hab[h.id] })) };
    });
    const ziele = S.goals.slice(0, 6).map(g => { const s = g.steps || []; return { titel: cut(g.title, 60), prozent: s.length ? Math.round(s.filter(x => x.done).length / s.length * 100) : 0 }; });
    let ort = null; try { const o = JSON.parse(localStorage.getItem('np:wetter-ort')); if (o?.lat) ort = { lat: +(+o.lat).toFixed(2), lon: +(+o.lon).toFixed(2) }; } catch { /* egal */ }
    return { tage, ziele, ort };
  }

  /* ---- Senden ---- */
  const post = body => fetch(FN + 'planer-widget', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + anon }, body: JSON.stringify(body) });
  async function seal(keyHex, text) {
    const iv = crypto.getRandomValues(new Uint8Array(12)), k = await crypto.subtle.importKey('raw', Uint8Array.from(keyHex.match(/../g), x => parseInt(x, 16)), 'AES-GCM', false, ['encrypt']);
    return hex(iv) + hex(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(text)));
  }
  let timer = 0, busy = false, again = false, note = '';
  async function send() {
    clearTimeout(timer); timer = 0;
    const s = read();
    if (!s) return;
    if (busy) { again = true; return; }
    const plain = extract(), sig = JSON.stringify(plain);
    if (sig === s.sent && Date.now() - s.at < 12 * 36e5) return; // unverändert
    busy = true;
    try {
      const r = await post({ op: 'put', token: s.token, data: await seal(s.key, JSON.stringify({ stand: Date.now(), ...plain })) });
      if (!r.ok) throw 0;
      if (read()?.token === s.token) write({ ...s, sent: sig, at: Date.now() });
      note = '';
    } catch { note = 'Nicht gesendet, wird nachgeholt'; }
    busy = false;
    state();
    if (again) { again = false; soon(); }
  }
  const soon = () => { if (read()) { clearTimeout(timer); timer = setTimeout(send, 2000); } };

  /* ---- Karte unter „Verbindungen“ ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  el.id = 'cl';
  document.getElementById('cConnect').append(el);
  const state = () => { const e = document.getElementById('clState'), s = read(); if (e) e.textContent = !s ? 'Aus' : note || (s.at ? 'Gesendet ' + new Date(s.at).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'Sende …'); };
  const link = s => FN + 'planer-claude/' + s.id + s.key;
  function card() {
    el.innerHTML = `<div class="hd"><h3>Claude</h3><small id="clState" role="status"></small></div>` + (read()
      ? `<ol class="steps"><li>Tippe auf „Link kopieren“.</li><li>Öffne <a href="https://claude.ai/customize/connectors" target="_blank" rel="noopener">claude.ai → Konnektoren</a> im Browser, tippe auf + und füge einen eigenen (benutzerdefinierten) Konnektor hinzu.</li><li>Name <b>Planer</b>, bei der Adresse den Link einfügen.</li></ol><p class="mute sm">Der Link ist wie ein Passwort. Wer ihn hat, kann heute und morgen lesen.</p>
        <button class="add" id="clCopy">Link kopieren</button><button class="pill" id="clOff">Ausschalten</button><p class="msg" role="status"></p><textarea id="clText" readonly hidden aria-label="Link für Claude"></textarea>`
      : `<p class="mute">Für Widgets in der Claude-App. Claude kann dann Einträge, Termine und Gewohnheiten von heute und morgen, deine Ziele und das Wetter an deinem Ort lesen, aber nichts ändern. Gespeichert ist alles verschlüsselt, beim Abruf entschlüsselt es dein Server kurz. Schlaf, Form und Mindmap sind nie dabei.</p><button class="add" id="clOn">Verbindung einrichten</button><p class="msg" role="alert"></p>`);
    state();
  }
  const say = t => { el.querySelector('.msg').textContent = t; };
  el.addEventListener('click', async e => {
    const b = e.target;
    if (b.id === 'clCopy') {
      const t = link(read());
      try { await navigator.clipboard.writeText(t); say('Kopiert. Jetzt bei claude.ai einfügen.'); }
      catch { const a = document.getElementById('clText'); a.hidden = false; a.value = t; a.focus(); a.select(); say('Bitte den markierten Link kopieren.'); }
    }
    if (b.id === 'clOn') {
      if (!crypto.subtle) { say('Das geht nur über die sichere Adresse des Planers.'); return; }
      b.disabled = true;
      const rnd = () => hex(crypto.getRandomValues(new Uint8Array(32))), token = rnd();
      write({ token, key: rnd(), id: hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))), sent: '', at: 0 });
      note = ''; card(); send();
    }
    if (b.id === 'clOff') {
      if (!confirm('Verbindung ausschalten? Der Auszug auf dem Server wird gelöscht und der Link gilt nicht mehr.')) return;
      b.disabled = true;
      clearTimeout(timer);
      // Erst löschen, dann vergessen: ohne Token käme man an den Auszug nicht mehr heran
      try { const r = await post({ op: 'del', token: read().token }); if (!r.ok) throw 0; } catch { b.disabled = false; say('Keine Verbindung, versuch es gleich noch einmal.'); return; }
      localStorage.removeItem(STATE);
      card();
    }
  });
  card();

  const mo = new MutationObserver(soon);
  for (const id of ['tList', 'week', 'inbox', 'habits', 'goals']) { const n = document.getElementById(id); if (n) mo.observe(n, { childList: true }); }
  for (const t of ['bloecke', 'kalender', 'online', 'wetter']) addEventListener(t, soon);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); else if (timer) send(); });
  soon();
})();
