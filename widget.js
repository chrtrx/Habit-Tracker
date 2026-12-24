// Schickt einen verschlüsselten Auszug (heute, morgen, Gewohnheiten, Ziele) an das Widget.
// Erst nach dem Einschalten unter Jahr → Verbindungen. Lädt nach heute.js und geheim.js.
(() => {
  const STATE = 'planer:widget'; // { token, id, key, sent, at }, bleibt aus dem Backup
  const URL_ = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-widget', BASE = 'https://chrtrx.github.io/Habit-Tracker/';
  const { S, day, habitsDue, key, addD, pk, todayK } = window.planer, { anon, calendars, conf, trainColor, isIv } = window.kalender;
  const read = () => { try { const s = JSON.parse(localStorage.getItem(STATE)); return s?.token && s.key && s.id ? s : null; } catch { return null; } };
  const write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const VOR = 'planer:widget-vor', ahead = () => { const v = localStorage.getItem(VOR); return v == null ? 10 : +v || 0; };
  const cut = (t, n = 80) => String(t ?? '').trim().slice(0, n);

  /* ---- Was das Widget wissen darf: keine Mindmap, keine Termin-Orte. Schlaf und Form nur für das Briefing ---- */
  function brief() {
    if (!window.intervals.connected()) return null;
    const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null, k = todayK(), rows = window.intervals.vitalCache() || [], now = rows.find(r => r.d === k), old = rows.filter(r => r.d < k).slice(-30), o = {};
    const vals = f => old.map(r => r[f]).filter(v => v != null), off = (f, sign) => { const l = vals(f), m = mean(l); return l.length > 6 && now[f] != null && (now[f] - m) * sign > Math.sqrt(mean(l.map(v => (v - m) ** 2))); };
    if (now) { o.d = k; if (now.s) { o.s = Math.round(now.s); const l = vals('s'); if (l.length > 6) o.sm = Math.round(mean(l)); } if (off('h', -1) || off('r', 1)) o.low = 1; }
    const f = window.intervals.fitnessCache()?.at(-1);
    if (f) o.f = window.fitness.form(f[1], f[2]);
    return o;
  }
  function extract() {
    const k0 = todayK(), min = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), c = conf();
    const cals = calendars(), shown = x => !c.hide.includes(x.id) && !(isIv(x) && window.intervals.connected());
    const days = [0, 1].map(n => {
      const d = addD(pk(k0), n), k = key(d), a = +pk(k), b = +addD(pk(k), 1);
      const list = window.tagesplan(k).slice(0, 40).map(x => {
        const o = { t: cut(x.text), k: x.kind[0] };
        if (x.done) o.f = 1;
        if (x.kind === 'cal') {
          o.c = x.color; o.n = cals.find(q => q.id === x.c)?.name || '';
          if (x.time) { const at = v => { const t = new Date(v); return v <= a ? 0 : v >= b ? 1440 : t.getHours() * 60 + t.getMinutes(); }; o.s = at(x.s); o.d = Math.max(5, at(x.e) - o.s); }
        } else if (x.time) { o.s = min(x.time); o.d = x.kind === 'train' ? Math.max(15, Math.round((x.secs || 1800) / 60)) : x.dur || 30; }
        return o;
      });
      return { k, list, hab: habitsDue(k).slice(0, 12).map(h => [cut(h.name, 40), day(k).hab[h.id] ? 1 : 0]) };
    });
    // Kalender, die das Widget selbst frisch vom iPhone lesen darf. Gleichnamige ausgeblendete bleiben draußen.
    const live = cals.filter(x => shown(x) && !cals.some(y => y.name === x.name && !shown(y))).map(x => [x.name, c.colors[x.id] || (/^#[0-9a-f]{6}/i.test(x.color || '') ? x.color.slice(0, 7) : '')]);
    const goals = S.goals.slice(0, 6).map(g => { const s = g.steps || []; return [cut(g.title, 50), s.length ? Math.round(s.filter(x => x.done).length / s.length * 100) : 0]; });
    let modus = ''; try { modus = JSON.parse(localStorage.getItem('np:modus')); } catch { /* egal */ }
    let ort = null; try { const o = JSON.parse(localStorage.getItem('np:wetter-ort')); if (o?.lat) ort = { lat: o.lat, lon: o.lon }; } catch { /* egal */ }
    return { v: 1, days, live, goals, vor: ahead(), ort, brief: brief(), train: trainColor(), hell: modus === 'hell' ? 1 : 0 };
  }

  /* ---- Senden ---- */
  const post = body => fetch(URL_, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + anon }, body: JSON.stringify(body) });
  let timer = 0, busy = false, again = false, note = '';
  async function send() {
    clearTimeout(timer); timer = 0;
    const s = read();
    if (!s) return;
    if (busy) { again = true; return; }
    const plain = JSON.stringify(extract());
    // Unverändert: höchstens zweimal am Tag erneuern, damit die Ablage nicht verfällt
    if (plain === s.sent && Date.now() - s.at < 12 * 36e5) return;
    busy = true;
    try {
      const data = window.geheim.seal(s.key, crypto.getRandomValues(new Uint8Array(12)), JSON.stringify({ ...JSON.parse(plain), at: Date.now() }));
      const r = await post({ op: 'put', token: s.token, data });
      if (!r.ok) throw 0;
      if (read()?.token === s.token) write({ ...s, sent: plain, at: Date.now() });
      note = '';
    } catch { note = 'Nicht gesendet, wird nachgeholt'; }
    busy = false;
    state();
    if (again) { again = false; soon(); }
  }
  const soon = () => { if (read()) { clearTimeout(timer); timer = setTimeout(send, 3000); } };

  /* ---- Karte unter „Verbindungen“ ---- */
  const hex = n => window.geheim.toHex(crypto.getRandomValues(new Uint8Array(n)));
  let fresh = null; // schon vor dem Tippen fertig, sonst verweigert das iPhone das Kopieren
  const prepare = async () => { const token = hex(32), sum = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)); fresh = { token, key: hex(32), id: window.geheim.toHex(new Uint8Array(sum)), sent: '', at: 0 }; };
  const script = s => `// Planer-Widget. Enthält deinen Schlüssel, bitte nicht weitergeben.
const ID = '${s.id}';
const KEY = '${s.key}';
const BASE = '${BASE}';
const fm = FileManager.local(), path = fm.joinPath(fm.libraryDirectory(), 'planer-widget.txt');
let code = '';
try {
  for (const f of ['geheim.js', 'widget-skript.js']) {
    const r = new Request(BASE + f);
    r.timeoutInterval = 10;
    code += await r.loadString() + '\\n';
    if (r.response.statusCode !== 200) throw new Error('Laden');
  }
  if (!code.includes('PLANER-WIDGET-ENDE')) throw new Error('Unvollständig');
  fm.writeString(path, code);
} catch (e) { code = fm.fileExists(path) ? fm.readString(path) : ''; }
if (code) await new (Object.getPrototypeOf(async function () {}).constructor)('ID', 'KEY', code)(ID, KEY);
else {
  const w = new ListWidget();
  w.addText('Planer: keine Verbindung');
  Script.setWidget(w);
}
Script.complete();
`;
  const el = document.createElement('div');
  el.className = 'conn';
  el.id = 'wg';
  document.getElementById('cConnect').append(el);
  const state = () => { const e = document.getElementById('wgState'), s = read(); if (e) e.textContent = !s ? 'Aus' : note || (s.at ? 'Gesendet ' + new Date(s.at).toLocaleString('de-DE', { weekday: 'short', hour: '2-digit', minute: '2-digit' }) : 'Sende …'); };
  function card() {
    const on = read();
    el.innerHTML = `<div class="hd"><h3>Widget</h3><small id="wgState"></small></div>` + (on
      ? `<ol class="steps"><li>Lade die kostenlose App <a href="https://apps.apple.com/de/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a>.</li><li>Tippe hier auf „Skript kopieren“.</li><li>In Scriptable oben rechts auf +, einfügen und unten auf ▶ tippen. Erlaube Kalender und Mitteilungen.</li><li>Homescreen gedrückt halten → Bearbeiten → Widget hinzufügen → Scriptable. Danach das Widget antippen und bei „Script“ dein Skript wählen.</li><li>Für das Tagesbriefing ein zweites Widget anlegen und bei „Parameter“ das Wort <b>briefing</b> eintragen.</li></ol>
        <p class="mute" id="wgVorT">Minuten vor jedem Eintrag mit Uhrzeit erinnern</p><div class="seg" role="group" aria-labelledby="wgVorT" style="grid-template-columns:repeat(5,1fr)">${[[0, 'Aus'], [5, '5'], [10, '10'], [15, '15'], [30, '30']].map(([v, n]) => `<button data-vor="${v}" aria-pressed="${v === ahead()}">${n}</button>`).join('')}</div><p class="mute sm">Die Mitteilung kommt von Scriptable. Halte sie gedrückt, dann läuft der Timer.</p>
        <button class="add" id="wgCopy">Skript kopieren</button><button class="pill" id="wgOff">Ausschalten</button><p class="msg" role="status"></p><textarea id="wgText" readonly hidden aria-label="Widget-Skript"></textarea>`
      : `<p class="mute">Zeigt deinen Tag auf dem Homescreen. Dafür schickt der Planer Einträge und Termine von heute und morgen, Gewohnheiten, Ziele, Wetterort, Schlaf und Form verschlüsselt an deinen Server. Den Schlüssel haben nur dieses Gerät und dein Widget.</p><button class="add" id="wgOn">Widget einrichten</button><p class="msg" role="alert"></p>`);
    state();
  }
  const say = t => { el.querySelector('.msg').textContent = t; };
  async function copy() {
    const t = script(read());
    try { await navigator.clipboard.writeText(t); say('Kopiert. Jetzt in Scriptable einfügen.'); }
    catch { const a = document.getElementById('wgText'); a.hidden = false; a.value = t; a.focus(); a.select(); say('Bitte den markierten Text kopieren.'); }
  }
  el.addEventListener('click', async e => {
    const id = e.target.id, vor = e.target.dataset?.vor;
    if (vor != null) { localStorage.setItem(VOR, vor); el.querySelectorAll('[data-vor]').forEach(b => b.setAttribute('aria-pressed', b === e.target)); send(); return; }
    if (id === 'wgCopy') copy();
    if (id === 'wgOn') {
      if (!fresh) { say('Das geht nur über die sichere Adresse des Planers.'); return; }
      write(fresh); fresh = null; note = '';
      card(); send();
    }
    if (id === 'wgOff') {
      if (!confirm('Widget ausschalten? Der Auszug auf dem Server wird gelöscht. Beim nächsten Einschalten brauchst du ein neues Skript.')) return;
      const s = read();
      e.target.disabled = true;
      clearTimeout(timer);
      // Erst löschen, dann vergessen: ohne Token käme man an den Auszug nicht mehr heran
      try { const r = await post({ op: 'del', token: s.token }); if (!r.ok) throw 0; } catch { e.target.disabled = false; say('Keine Verbindung, der Auszug ist noch nicht gelöscht. Versuch es gleich noch einmal.'); return; }
      localStorage.removeItem(STATE);
      prepare().catch(() => {});
      card();
    }
  });
  if (!read()) prepare().catch(() => {});
  card();

  const mo = new MutationObserver(soon);
  for (const id of ['tList', 'week', 'inbox', 'habits', 'goals']) { const n = document.getElementById(id); if (n) mo.observe(n, { childList: true }); }
  for (const t of ['bloecke', 'kalender', 'online', 'vital', 'fitness', 'wetter']) addEventListener(t, soon);
  // Beim Verlassen sofort, das iPhone hält die Seite gleich danach an
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); else if (timer) send(); });
  soon();
})();
