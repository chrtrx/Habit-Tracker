// iPhone und iPad auf einem Stand: Einträge, Tage, Gewohnheiten, Ziele und Einstellungen, dazu über abgleich.js die Mindmap.
// Ein Code verbindet die Geräte. Alles wird hier verschlüsselt, der Server sieht nur unlesbaren Text.
// Das Gerät, auf dem gestartet wurde, ist das Hauptgerät: Nur dieses schreibt in Apple Kalender und Erinnerungen,
// sonst würden sich zwei Geräte dort gegenseitig überschreiben. Lädt nach abgleich.js und aufgaben.js.
(() => {
  const STATE = 'planer:geraete', STAND = 'planer:geraete-stand', KAL = 'planer:kalender', IV = 'planer:intervals-key'; // bleiben aus dem Backup
  const { S, toast, fertig, neu } = window.planer, A = window.abgleich, blatt = window.gedankenraum, ZWECK = '-daten';
  const json = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const state = () => { const s = json(STATE); return s?.code ? s : null; };

  /* ---- Was gleich gehalten wird ---- */
  // Ansichten bleiben je Gerät. Anordnung, Aussehen und der Merkzettel der Mindmap gehen nur beim Verbinden einmal mit
  const EINMAL = ['np:layout', 'np:modus', 'np:mindmap-termine'], NIE = ['np:mindmap', 'np:plan-ansicht', 'np:wochenansicht', 'np:form-zeitraum', 'np:koerper-wert', 'np:koerper-zeitraum', ...EINMAL];
  const LISTE = /^np:local\/lists\/(items|days|habits|goals|meta)\/(.+)$/;
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  // Einheitliche Schreibweise, unabhängig von der Reihenfolge der Felder
  const text = x => JSON.stringify(x, (k, v) => obj(v) ? Object.fromEntries(Object.keys(v).sort().map(q => [q, v[q]])) : v) ?? '';
  const gleich = (a, b) => a === b || text(a) === text(b);
  function lese() {
    const o = {};
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('np:') && !NIE.includes(k)) { const v = json(k); if (v !== null) o[k] = v; } }
    return o;
  }
  const hat = o => Object.keys(o || {}).some(k => LISTE.test(k));

  /* ---- Zusammenführen: Ausgangsstand, hier, dort. Feld für Feld ---- */
  function feld(b, m, t) {
    if (gleich(m, t) || gleich(t, b)) return m;
    if (gleich(m, b)) return t;
    if (obj(m) && obj(t)) { const o = {}; for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) { const v = feld(obj(b) ? b[k] : undefined, m[k], t[k]); if (v !== undefined) o[k] = v; } return o; }
    // Listen aus Schritten, zum Beispiel an einem Ziel: gleich lang heißt, es wurde nur abgehakt oder umbenannt
    if ([b, m, t].every(x => Array.isArray(x) && x.length === m.length && x.every(obj))) return m.map((x, i) => feld(b[i], x, t[i]));
    if (b === undefined || b === null) return m || t; // beide neu: das Ausgefüllte zählt
    return m === undefined ? t : m;
  }
  // Nur der Haken, den die App bei Vergangenem selbst setzt
  const vonSelbst = (b, x) => !!x.auto && Object.keys({ ...b, ...x }).every(k => ['done', 'auto'].includes(k) || gleich(b[k], x[k]));
  function mische(b, m, t) {
    b ||= {};
    const o = {}, SER = 'np:serien';
    for (const k of new Set([...Object.keys(t), ...Object.keys(m)])) {
      if (k === SER) continue;
      const [vb, vm, vt] = [b[k], m[k], t[k]];
      if (vm !== undefined && vt !== undefined) { o[k] = feld(vb, vm, vt); continue; }
      const da = vm ?? vt;
      // Gelöscht bleibt gelöscht, außer das andere Gerät hat genau das inzwischen geändert
      if (vb === undefined || !gleich(vb, da) && !(obj(da) && obj(vb) && vonSelbst(vb, da))) o[k] = da;
    }
    if (b[SER] || m[SER] || t[SER]) {
      const [sb, sm, st] = [b, m, t].map(x => x[SER] || {}), s = {};
      for (const id of new Set([...Object.keys(sm), ...Object.keys(st)])) {
        if (sb[id] && !(sm[id] && st[id])) continue; // beendet
        const v = sm[id] && st[id] ? feld(sb[id], sm[id], st[id]) : sm[id] || st[id];
        s[id] = { ...v, ...(sm[id] && st[id] ? { voll: [sm[id].voll || '', st[id].voll || ''].sort()[1] } : {}) };
      }
      if (Object.keys(s).length || m[SER]) o[SER] = s;
      // Folgen, die ein Gerät noch angelegt hat, bevor es vom Ende der Serie wusste
      for (const k in o) { const i = o[k]; if (i?.serie && b[k] === undefined && !i.done && sb[i.serie] && (!s[i.serie] || s[i.serie].bis && i.date > s[i.serie].bis)) delete o[k]; }
    }
    return o;
  }

  /* ---- Einen neuen Stand übernehmen, ohne die Seite neu zu laden ---- */
  function fuell(ziel, v, vor = {}) { for (const k in ziel) if (!(k in v) && !(k in vor)) delete ziel[k]; return Object.assign(ziel, vor, JSON.parse(JSON.stringify(v))); }
  function anwenden(jetzt, next) {
    let n = 0;
    for (const k of new Set([...Object.keys(jetzt), ...Object.keys(next)])) {
      const v = next[k];
      if (gleich(jetzt[k], v)) continue;
      n++;
      if (v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v));
      const [, art, id] = LISTE.exec(k) || [];
      if (art === 'meta') { if (id === 'config') S.wheel = v?.wheel || {}; } else if (art === 'days') {
        if (v) S.days[id] = fuell(S.days[id] || {}, v, { id, water: 0, sleep: 0, move: 0, mood: 0, energy: 0, hab: {} }); else delete S.days[id];
      } else if (art) {
        const x = S[art].find(q => q.id === id);
        if (!v) S[art] = S[art].filter(q => q !== x); else if (x) fuell(x, v, { id }); else S[art].push({ id, ...JSON.parse(JSON.stringify(v)) });
      }
    }
    if (n) { neu(); dispatchEvent(new Event('bloecke')); }
  }

  /* ---- Abgleichen ---- */
  let busy = null, again = false, timer = 0, note = '', at = 0;
  const soon = (ms = 1500) => { if (state()) { clearTimeout(timer); timer = setTimeout(sync, ms); } };
  const keep = (rev, p) => localStorage.setItem(STAND, JSON.stringify({ rev, d: p.d, e: p.e, z: p.z }));
  const stoert = () => document.querySelector('.wz,.zb.drag,.zb.neu,.swiping,dialog[open]') || document.activeElement?.matches('textarea,input:not([type=range],[type=checkbox])');
  const einmal = () => Object.fromEntries(EINMAL.map(k => [k, json(k)]).filter(x => x[1] !== null));
  const zugang = () => { const k = json(KAL), i = localStorage.getItem(IV); return { ...(k ? { k } : {}), ...(i ? { i } : {}) }; };
  const auf = async (key, data) => { const p = JSON.parse(await A.oeffne(key, data)); if (p?.v !== 1 || !obj(p.d) || Object.keys(p.d).some(k => !k.startsWith('np:') || NIE.includes(k))) throw new Error('Inhalt'); return p; };
  function sync() {
    clearTimeout(timer); timer = 0;
    if (busy) { again = true; return busy; }
    return busy = work().catch(e => { note = e?.name === 'QuotaExceededError' ? 'Speicher voll' : navigator.onLine === false ? 'Offline, wird nachgeholt' : 'Nicht erreichbar, wird nachgeholt'; soon(30000); }).then(() => { busy = null; status(); if (again) { again = false; soon(300); } });
  }
  async function work() {
    const me = state();
    if (!me) return;
    if (!S.da) { soon(500); return; }
    const { key } = await A.keys(me.code, ZWECK);
    for (let i = 0; i < 6; i++) {
      await fertig();
      let st = json(STAND) || { rev: 0, d: null };
      const mine = lese();
      if (hat(st.d) && !hat(mine)) st = { rev: 0, d: null }; // hier ist alles verloren gegangen: holen statt löschen
      const p = { v: 1, d: mine, e: me.haupt ? einmal() : st.e, z: me.haupt ? me.mit ? zugang() : undefined : st.z };
      const dirty = !st.d || !gleich(mine, st.d) || me.haupt && !gleich(p.z, st.z);
      const r = await A.post(me.code, dirty ? { op: 'put', rev: st.rev, data: await A.seal(key, JSON.stringify(p)) } : { op: 'get', rev: st.rev }, ZWECK);
      if (state()?.code !== me.code) return; // inzwischen getrennt
      if (r.status === 404) { trenne(); karte('Die Verbindung wurde auf dem anderen Gerät beendet. Deine Daten sind noch hier.'); return; }
      if (r.status === 413) { note = 'Zu viele Daten für den Abgleich'; return; }
      if (r.status !== 200 && r.status !== 409) throw 0;
      if (!r.data) { if (dirty) keep(r.rev, p); break; }
      const dort = await auf(key, r.data);
      if (stoert()) { soon(5000); return; } // nichts unter dem Finger wegziehen
      await fertig();
      if (state()?.code !== me.code) return;
      const jetzt = lese(), next = mische(hat(jetzt) ? st.d : null, jetzt, dort.d);
      anwenden(jetzt, next);
      keep(r.rev, dort);
      if (gleich(next, dort.d) && !(me.haupt && !gleich(p.z, dort.z))) break;
    }
    note = ''; at = Date.now();
  }
  function trenne() {
    const me = state();
    clearTimeout(timer);
    localStorage.removeItem(STATE); localStorage.removeItem(STAND);
    // Als eigenes Gerät schriebe es sonst neben dem Hauptgerät in denselben Kalender
    if (me && !me.haupt) { const c = json(KAL); if (c?.write) { c.write = ''; localStorage.setItem(KAL, JSON.stringify(c)); } }
    A.zeig();
  }

  /* ---- Verbinden ---- */
  let wahl = null; // { code, dort } wartet auf die Entscheidung
  const zahl = d => Object.keys(d).filter(k => /\/lists\/(items|habits|goals)\//.test(k)).length;
  async function starte(code, mit) {
    localStorage.setItem(STATE, JSON.stringify({ code, haupt: true, mit }));
    localStorage.removeItem(STAND);
    note = '';
    await sync();
    if (note && !json(STAND)) { localStorage.removeItem(STATE); throw 0; }
    if (A.code() !== code) A.starte(code);
    A.zeig(); karte();
  }
  async function komm(code, how) {
    const { key } = await A.keys(code, ZWECK), r = await A.post(code, { op: 'get', rev: 0 }, ZWECK);
    if (r.status === 404) return false;
    if (r.status !== 200 || !r.data) throw 0;
    const dort = await auf(key, r.data);
    await fertig();
    const hier = lese();
    if (!how && (hat(hier) || blatt.lesen() && A.code() !== code)) { wahl = { code, dort: zahl(dort.d) }; karte(); return true; }
    S.da = false; // bis zum Neuladen fasst nichts mehr die Einträge an
    const next = how === 'beide' ? mische(null, hier, dort.d) : dort.d;
    // Erst schreiben, dann neu laden: So liest jede Seite den neuen Stand
    for (const k of Object.keys(hier)) if (!(k in next)) localStorage.removeItem(k);
    for (const k in next) localStorage.setItem(k, JSON.stringify(next[k]));
    for (const k of EINMAL) if (dort.e?.[k] != null) localStorage.setItem(k, JSON.stringify(k === 'np:mindmap-termine' && how === 'beide' ? { ...json(k), ...dort.e[k] } : dort.e[k]));
    if (dort.z?.k && !json(KAL)?.user) localStorage.setItem(KAL, JSON.stringify(dort.z.k));
    if (dort.z?.i && !localStorage.getItem(IV)) localStorage.setItem(IV, dort.z.i);
    keep(r.rev, dort);
    localStorage.setItem(STATE, JSON.stringify({ code }));
    if (A.code() !== code) await A.komm(code, how === 'beide' ? 'beide' : 'nimm').catch(() => A.starte(code)); // ohne Mindmap auf dem anderen Gerät bleibt die hiesige
    sessionStorage.setItem('planer:verbunden', '1');
    location.reload();
    return true;
  }

  /* ---- Karte unter „Verbindungen“ ---- */
  const el = document.createElement('div');
  el.className = 'conn';
  el.id = 'gv';
  document.querySelector('#cConnect .conn').before(el);
  const status = () => { const e = document.getElementById('gvState'); if (e) e.textContent = !state() ? 'Aus' : note || (at ? 'Stand ' + new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'Gleiche ab …'); };
  const viele = n => `${n} ${n === 1 ? 'Eintrag' : 'Einträge'}`;
  function karte(say = '') {
    const s = state(), alt = A.code();
    el.innerHTML = `<div class="hd"><h3>iPhone und iPad</h3><small id="gvState" role="status"></small></div>` + (s
      ? `<p class="mute">Beide Geräte halten sich von selbst auf einem Stand. ${s.haupt ? 'Auf dem anderen Gerät öffnest du hier dieselbe Seite und gibst diesen Code ein:' : 'Weitere Geräte verbindest du mit diesem Code:'}</p><p class="code">${A.show(s.code)}</p>
        <div class="acts"><button class="add" data-g="copy">Code kopieren</button>${navigator.share ? '<button class="pill" data-g="share">Senden</button>' : ''}</div>
        <p class="mute">${s.haupt ? 'Dies ist dein Hauptgerät: Nur von hier gehen Einträge in Apple Kalender und Erinnerungen. Neues vom anderen Gerät kommt dort an, sobald du den Planer hier öffnest.' : 'In Apple Kalender und Erinnerungen schreibt nur dein Hauptgerät, sobald du den Planer dort öffnest.'} Behandle den Code wie ein Passwort.</p>
        <button class="pill" data-g="jetzt">Jetzt abgleichen</button><button class="pill" data-g="aus">${s.haupt ? 'Für alle Geräte beenden' : 'Dieses Gerät trennen'}</button>`
      : wahl ? `<p>Auf diesem Gerät liegen schon Daten (${viele(zahl(lese()))}), auf dem anderen ${viele(wahl.dort)}. Was soll passieren?</p><button class="add" data-g="beide">Beides zusammenlegen</button><button class="pill" data-g="nimm">Dieses Gerät ersetzen</button><button class="pill" data-g="nein">Abbrechen</button>`
        : `<p class="mute">Einträge, To-dos, Gewohnheiten, Ziele und Mindmap sind dann auf beiden Geräten gleich. Alles wird auf dem Gerät verschlüsselt, lesen können es nur Geräte mit dem Code.</p>
        <p><b>1. Auf dem Gerät mit deinen Daten</b>, meist dem iPhone:</p><label class="mitn"><input type="checkbox" id="gvMit" checked><span>Zugang zu Kalender und intervals.icu verschlüsselt mitgeben</span></label><button class="add" data-g="an">Hier starten</button>
        <p><b>2. Auf dem anderen Gerät</b> den Code eingeben:</p>${alt ? '<button class="pill" data-g="alt">Mit dem Code der Mindmap verbinden</button>' : ''}<form class="in"><input autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXX-XXXX-…" aria-label="Code vom anderen Gerät"><button class="pill">Verbinden</button></form>`) + '<p class="msg" role="alert"></p>';
    el.querySelector('.msg').textContent = say;
    status();
  }
  const tell = t => { el.querySelector('.msg').textContent = t; };
  const NETZ = 'Keine Verbindung. Versuch es gleich noch einmal.', LEER = 'Zu diesem Code gibt es keine Daten. Hast du auf dem anderen Gerät schon „Hier starten“ getippt?';
  async function los(b, f) {
    if (!crypto.subtle) return tell('Das geht nur über die sichere Adresse des Planers.');
    b.disabled = true; tell('Verbinde …');
    try { const x = await f(); if (x === false) { b.disabled = false; tell(LEER); } } catch { b.disabled = false; tell(NETZ); }
  }
  el.addEventListener('submit', e => {
    e.preventDefault(); e.stopPropagation();
    const code = A.clean(e.target.querySelector('input').value);
    if (!code) return tell('Der Code stimmt nicht ganz. Er hat 7 Gruppen mit je 4 Zeichen.');
    los(e.target.querySelector('button'), () => komm(code));
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('button[data-g]'), a = b?.dataset.g;
    if (!a) return;
    if (a === 'an') los(b, async () => {
      const mit = document.getElementById('gvMit').checked, code = A.code() || A.fresh();
      // Läuft unter dem Code der Mindmap schon ein Hauptgerät, gehört dieses hier dazu
      if (A.code() && await komm(code)) return true;
      await starte(code, mit);
    });
    if (a === 'alt') los(b, () => komm(A.code()));
    if (a === 'beide' || a === 'nimm') { if (a === 'nimm' && !confirm('Alles auf diesem Gerät durch die Daten vom anderen Gerät ersetzen?')) return; los(b, () => komm(wahl.code, a)); }
    if (a === 'nein') { wahl = null; karte(); }
    if (a === 'copy') { try { await navigator.clipboard.writeText(A.show(state().code)); b.textContent = 'Kopiert'; } catch { tell('Kopieren nicht möglich, bitte abtippen.'); } }
    if (a === 'share') navigator.share({ text: A.show(state().code) }).catch(() => {});
    if (a === 'jetzt') { b.disabled = true; await Promise.all([sync(), A.jetzt()]); b.disabled = false; tell(note ? '' : 'Beide Geräte haben denselben Stand, sobald auch das andere geöffnet ist.'); }
    if (a === 'aus') {
      const me = state();
      if (!confirm(me.haupt ? 'Verbindung für alle Geräte beenden? Deine Daten bleiben auf jedem Gerät, die verschlüsselte Kopie auf dem Server wird gelöscht.' : 'Dieses Gerät trennen? Die Daten bleiben hier, Änderungen wandern aber nicht mehr mit.')) return;
      b.disabled = true;
      if (me.haupt) { try { const r = await A.post(me.code, { op: 'del' }, ZWECK); if (r.status !== 200) throw 0; await A.aus(); } catch { b.disabled = false; return tell(NETZ); } } else A.vergiss();
      trenne(); karte();
    }
  });

  window.geraete = { an: () => !!state(), neben: () => { const s = state(); return !!s && !s.haupt; }, jetzt: sync, mische };
  for (const t of ['gespeichert', 'bloecke']) addEventListener(t, () => soon());
  addEventListener('online', () => soon(0));
  addEventListener('auffrischen', () => sync());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(0); else if (timer) sync(); });
  setInterval(() => { if (state() && document.visibilityState === 'visible' && !timer && !busy) sync(); }, 15e3);
  karte(); A.zeig(); soon(0);
  if (sessionStorage.getItem('planer:verbunden')) { sessionStorage.removeItem('planer:verbunden'); toast('Verbunden, beide Geräte haben denselben Stand', null); }
})();
