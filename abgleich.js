// Abgleich des Schmierblatts zwischen den eigenen Geräten. Erst nach dem Einschalten. Alles wird hier verschlüsselt,
// der Server sieht nur unlesbaren Text. Ein Code verbindet die Geräte, aus ihm entstehen Schlüssel und Token.
// Ändern beide Geräte etwas, wird Punkt für Punkt zusammengeführt. Lädt nach mindmap.js.
(() => {
  const STATE = 'planer:abgleich', STAND = 'planer:abgleich-stand', OLD = 'planer:mindmap-vorher'; // bleiben aus dem Backup
  const URL = 'https://egwqevuaeyvyagidjhlz.supabase.co/functions/v1/planer-blatt';
  const { anon } = window.kalender, { toast } = window.planer, blatt = window.gedankenraum;
  const json = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };

  /* ---- Zusammenführen: Ausgangsstand, eigener Stand, Stand vom Server ---- */
  const FIELDS = ['t', 'd', 'k', 'v', 'e'], ROOT = '*';
  function flat(tree) {
    const m = new Map();
    if (tree) (function f(n, p, l) { const id = p == null ? ROOT : n.i; m.set(id, { n, p, l, c: n.c.map(x => x.i), z: (n.z || []).map(x => x.i) }); n.c.forEach(x => f(x, id, 'c')); n.z?.forEach(x => f(x, id, 'z')); })(tree, null, '');
    return m;
  }
  const inks = e => new Map((e?.n.s || []).map(s => [JSON.stringify(s), s]));
  function merge(base, mine, theirs) {
    const [B, M, T] = [base, mine, theirs].map(flat), out = new Map();
    const same = (a, b) => a.p === b.p && FIELDS.every(k => a.n[k] === b.n[k]) && [...inks(a).keys()].join() === [...inks(b).keys()].join();
    // Gelöscht bleibt gelöscht, außer das andere Gerät hat genau diesen Punkt inzwischen geändert
    const alive = new Set();
    for (const id of new Set([...M.keys(), ...T.keys()])) { const b = B.get(id), m = M.get(id), t = T.get(id); if ((m && t) || !b || !same(b, m || t)) alive.add(id); }
    const spot = id => { // Platz: Wer umgehängt hat, bestimmt. Sonst zählt die eigene Verschiebung vor der fremden
      const b = B.get(id), m = M.get(id), t = T.get(id);
      if (!m || !t) return m || t;
      const moved = (a, k) => !b || k.some(k => k === 'p' || k === 'l' ? a[k] !== b[k] : a.n[k] !== b.n[k]);
      if (moved(m, ['p', 'l'])) return m;
      if (moved(t, ['p', 'l'])) return t;
      return moved(m, ['x', 'y', 'f']) ? m : t;
    };
    const at = new Map();
    for (const id of alive) { let i = id; while (i !== ROOT && !at.has(i)) { const s = spot(i); at.set(i, { ...s }); alive.add(i); i = s.p; } }
    // Im Kreis umgehängt: erst den fremden Platz nehmen, sonst nach oben
    const loop = id => { const seen = new Set(); let i = id; while (i !== ROOT) { if (seen.has(i)) return true; seen.add(i); i = at.get(i)?.p ?? ROOT; } return false; };
    for (const id of at.keys()) if (loop(id)) { const t = T.get(id); if (t && alive.has(t.p)) at.set(id, { ...t }); if (loop(id)) at.set(id, { ...at.get(id), p: ROOT, l: 'c' }); }
    for (const id of alive) {
      const b = B.get(id), m = M.get(id), t = T.get(id), n = { t: '', c: [] };
      if (id !== ROOT) n.i = id;
      for (const k of FIELDS) { const v = !m ? t.n[k] : !t ? m.n[k] : !b || m.n[k] !== b.n[k] ? m.n[k] : t.n[k]; if (v !== undefined) n[k] = v; }
      const s = id === ROOT ? m || t : at.get(id);
      for (const k of ['x', 'y', 'f']) if (s.n[k] !== undefined) n[k] = s.n[k];
      const [ib, im, it] = [b, m, t].map(inks), ink = [...it].filter(([k]) => !m || im.has(k) || !ib.has(k)).concat([...im].filter(([k]) => !it.has(k) && (!t || !ib.has(k)))).map(x => x[1]);
      if (ink.length) n.s = ink;
      out.set(id, n);
    }
    // Reihenfolge: die eigene, wenn hier umsortiert wurde, sonst die fremde. Neues kommt hinter seinen Vorgänger
    for (const id of alive) for (const l of ['c', 'z']) {
      const mb = B.get(id)?.[l] || [], mm = M.get(id)?.[l] || [], mt = T.get(id)?.[l] || [], here = new Set([...alive].filter(x => x !== ROOT && at.get(x).p === id && at.get(x).l === l));
      if (!here.size) continue;
      const own = mm.filter(x => mb.includes(x)).join() !== mb.filter(x => mm.includes(x)).join(), [first, then] = own ? [mm, mt] : [mt, mm];
      const list = first.filter(x => here.has(x));
      then.forEach((x, i) => { if (!here.has(x) || list.includes(x)) return; let j = i - 1; while (j >= 0 && !list.includes(then[j])) j--; list.splice(j < 0 ? 0 : list.indexOf(then[j]) + 1, 0, x); });
      for (const x of here) if (!list.includes(x)) list.push(x);
      const p = out.get(id);
      for (const x of list) { const n = out.get(x); if (l === 'z' && id === ROOT && Number.isFinite(n.x) && Number.isFinite(n.y) && n.f > 0) (p.z ||= []).push(n); else p.c.push(n); }
    }
    // Zettel, Formen, Pfeile und Fotos: jedes als Ganzes. Kennt die andere Seite b gar nicht (ältere Version), gilt der eigene Stand
    const [bb, bm, bt] = [base, mine, theirs].map(t => t?.b), rt = out.get(ROOT);
    if (bm && bt) {
      const L = l => new Map((l || []).map(b => [b.i, b])), [xb, xm, xt] = [bb, bm, bt].map(L), g = (a, b) => ding(a) === ding(b), hier = bb && bm.map(b => b.i).filter(i => xb.has(i)).join() !== bb.map(b => b.i).filter(i => xm.has(i)).join();
      const wahl = i => { const b = xb.get(i), m = xm.get(i), t = xt.get(i); if (m && t) return b && g(m, b) ? t : m; const x = m || t; return b && g(x, b) ? null : x; };
      const erst = hier ? bm : bt, dann = hier ? bt : bm, reihe = [...new Set([...erst, ...dann].map(b => b.i))];
      rt.b = reihe.map(wahl).filter(Boolean);
    } else if (bm || bt) rt.b = bm || bt;
    return rt;
  }
  const ding = b => JSON.stringify(Object.fromEntries(Object.entries(b).sort(([a], [c]) => a < c ? -1 : 1)));
  // Einheitliche Schreibweise, damit gleiche Stände als gleich erkannt werden
  const plain = (n, top = true) => { const o = {}; for (const k of [...(top ? [] : ['i']), ...FIELDS, 'x', 'y', 'f', 's']) if (n[k] !== undefined) o[k] = n[k]; o.c = n.c.map(x => plain(x, false)); if (n.z?.length) o.z = n.z.map(x => plain(x, false)); if (top && n.b) o.b = n.b.map(b => JSON.parse(ding(b))); return o; };
  const sig = n => n ? JSON.stringify(plain(n)) : '';

  /* ---- Code und Verschlüsselung ---- */
  // 26 Zeichen Zufall (130 Bit) und 2 Prüfzeichen, ohne I, L, O und U
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ', utf = s => new TextEncoder().encode(s);
  const check = s => { let a = 7; for (const c of s) a = (a * 33 + ABC.indexOf(c) + 1) % 1021; return ABC[a >> 5] + ABC[a & 31]; };
  const fresh = () => { const s = [...crypto.getRandomValues(new Uint8Array(26))].map(b => ABC[b & 31]).join(''); return s + check(s); };
  const clean = s => { const c = s.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, ''); return c.length === 28 && [...c].every(x => ABC.includes(x)) && check(c.slice(0, 26)) === c.slice(26) ? c : null; };
  const show = c => c.match(/.{4}/g).join('-');
  const made = new Map();
  // zweck trennt Mindmap und übrige Daten (geraete.js): eigenes Token, eigener Schlüssel, derselbe Code
  function keys(code, zweck = '') {
    const id = code + zweck;
    if (!made.has(id)) made.set(id, (async () => {
      const k = await crypto.subtle.importKey('raw', utf(code), 'HKDF', false, ['deriveKey', 'deriveBits']), how = info => ({ name: 'HKDF', hash: 'SHA-256', salt: utf('planer-blatt'), info: utf(info) });
      const token = [...new Uint8Array(await crypto.subtle.deriveBits(how('token' + zweck), k, 256))].map(b => b.toString(16).padStart(2, '0')).join('');
      return { token, key: await crypto.subtle.deriveKey(how('key' + zweck), k, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']) };
    })());
    return made.get(id);
  }
  const pipe = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
  async function seal(key, text) {
    let b = utf(text), zip = 0;
    if (window.CompressionStream) { b = await pipe(b, new CompressionStream('gzip')); zip = 1; }
    const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(b.length + 1);
    body[0] = zip; body.set(b, 1);
    const c = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, body)), all = new Uint8Array(12 + c.length);
    all.set(iv); all.set(c, 12);
    let s = ''; for (let i = 0; i < all.length; i += 8192) s += String.fromCharCode(...all.subarray(i, i + 8192));
    return btoa(s);
  }
  async function oeffne(key, data) {
    const all = Uint8Array.from(atob(data), c => c.charCodeAt(0)), b = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.subarray(0, 12) }, key, all.subarray(12)));
    return new TextDecoder().decode(b[0] ? await pipe(b.subarray(1), new DecompressionStream('gzip')) : b.subarray(1));
  }
  async function open(key, data) {
    const t = blatt.pruefen(JSON.parse(await oeffne(key, data)));
    if (!t) throw new Error('Inhalt');
    return t;
  }
  async function post(code, body, zweck) {
    const { token } = await keys(code, zweck), text = JSON.stringify({ ...body, token });
    const r = await fetch(URL, { method: 'POST', keepalive: text.length < 6e4, headers: { 'Content-Type': 'application/json', apikey: anon, Authorization: 'Bearer ' + anon }, body: text, ...(AbortSignal.timeout ? { signal: AbortSignal.timeout(20000) } : {}) });
    const j = await r.json().catch(() => ({}));
    return { ...j, status: r.status };
  }

  /* ---- Abgleichen ---- */
  let busy = null, again = false, timer = 0, note = '', putting = false, at = 0;
  const state = () => { const s = json(STATE); return s?.code ? s : null; };
  const soon = (ms = 1500) => { if (state()) { clearTimeout(timer); timer = setTimeout(sync, ms); } };
  const put = t => { putting = true; try { blatt.setzen(t); } finally { putting = false; } };
  // Ausgangsstand und Nummer liegen zusammen, damit sie nie auseinanderlaufen
  const keep = (rev, text) => localStorage.setItem(STAND, `{"rev":${rev},"basis":${text}}`);
  function sync() {
    clearTimeout(timer); timer = 0;
    if (busy) { again = true; return busy; }
    return busy = work().catch(() => { note = navigator.onLine === false ? 'Offline, wird nachgeholt' : 'Nicht erreichbar, wird nachgeholt'; soon(30000); }).then(() => { busy = null; status(); if (again) { again = false; soon(300); } });
  }
  async function work() {
    const me = state();
    if (!me) return;
    const { key } = await keys(me.code);
    for (let i = 0; i < 5; i++) {
      const st = json(STAND) || { rev: 0, basis: null }, mine = blatt.lesen(), text = sig(mine), dirty = text && text !== sig(st.basis);
      const r = await post(me.code, dirty ? { op: 'put', rev: st.rev, data: await seal(key, text) } : { op: 'get', rev: mine ? st.rev : 0 });
      if (state()?.code !== me.code) return; // inzwischen ausgeschaltet
      if (r.status === 404 && !st.rev) break; // noch auf keinem Gerät eine Mindmap
      if (r.status === 404) { forget(); note = ''; card('Der Abgleich wurde auf einem anderen Gerät beendet. Dein Blatt ist noch hier.'); return; }
      if (r.status === 413) { note = 'Das Blatt ist zu groß für den Abgleich'; return; }
      if (r.status !== 200 && r.status !== 409) throw 0;
      if (r.data) {
        const theirs = await open(key, r.data);
        if (state()?.code !== me.code) return;
        if (blatt.belegt()) { soon(800); return; } // nichts unter dem Finger wegziehen
        const now = blatt.lesen(), next = now ? merge(st.basis, now, theirs) : theirs;
        if (sig(next) !== sig(now)) put(next);
        keep(r.rev, sig(theirs));
        if (sig(blatt.lesen()) === sig(theirs)) break;
      } else {
        if (dirty) keep(r.rev, text);
        if (sig(blatt.lesen()) === (dirty ? text : sig(st.basis)) || !blatt.lesen()) break;
      }
    }
    note = ''; at = Date.now();
  }
  function forget() { clearTimeout(timer); localStorage.removeItem(STATE); localStorage.removeItem(STAND); }

  /* ---- Bedienung, sitzt unten in der Karte „Gedankenraum“ ---- */
  const el = document.createElement('details'), host = document.getElementById('cMind');
  el.className = 'abg';
  let wait = null; // Code, der auf die Entscheidung wartet
  const num = n => `${n} ${n === 1 ? 'Eintrag' : 'Einträgen'}`;
  const status = () => { const e = el.querySelector('small'); if (e) e.textContent = !state() ? 'Aus' : note || (at ? 'Stand ' + new Date(at).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : 'Gleiche ab …'); };
  function card(say = '') {
    const s = state(), here = blatt.lesen();
    el.innerHTML = `<summary><span>iPhone und iPad abgleichen</span><small role="status"></small></summary>` + (window.geraete?.an()
      ? `<p class="mute">Die Mindmap läuft mit über Einstellungen → iPhone und iPad.</p>${localStorage.getItem(OLD) ? '<button class="pill" data-s="old">Altes Blatt von diesem Gerät dazulegen</button>' : ''}` : s
      ? `<p class="mute">Dieses Blatt ist auf allen verbundenen Geräten gleich. Gib den Code auf dem anderen Gerät an dieser Stelle ein.</p><p class="code">${show(s.code)}</p>
        <div class="acts"><button class="add" data-s="copy">Code kopieren</button><button class="pill" data-s="off">Ausschalten</button></div>${localStorage.getItem(OLD) ? '<button class="pill" data-s="old">Altes Blatt von diesem Gerät dazulegen</button>' : ''}`
      : wait ? `<p>Auf diesem Gerät liegt schon ein Blatt mit ${num(blatt.zahl())}. Was soll damit passieren?</p><button class="add" data-s="nimm">Durch das andere Blatt ersetzen</button><button class="pill" data-s="beide">Beide zusammenlegen</button><button class="pill" data-s="nein">Abbrechen</button><p class="mute">Beim Ersetzen bleibt das jetzige Blatt gesichert, du kannst es später dazulegen.</p>`
        : `<p class="mute">Dein Blatt wird auf dem Gerät verschlüsselt und so auf deinem Server abgelegt. Lesen können es nur Geräte mit dem Code.</p>
        ${here ? '<button class="add" data-s="an">Auf diesem Gerät starten</button>' : ''}
        <form><label>Code vom anderen Gerät<input autocomplete="off" autocapitalize="characters" autocorrect="off" spellcheck="false" placeholder="XXXX-XXXX-…"></label><button class="${here ? 'pill' : 'add'}">Verbinden</button></form>`) + `<p class="msg" role="alert"></p>`;
    el.querySelector('.msg').textContent = say;
    status();
  }
  const tell = t => { el.querySelector('.msg').textContent = t; };
  const seat = () => { if (el.parentNode !== host || host.lastElementChild !== el) host.append(el); };
  function start(code, rev, text) { localStorage.setItem(STATE, JSON.stringify({ code })); if (rev) keep(rev, text); else localStorage.removeItem(STAND); wait = null; note = ''; }
  async function join(code, how) {
    const { key } = await keys(code), r = await post(code, { op: 'get', rev: 0 });
    if (r.status === 404) return card('Zu diesem Code gibt es kein Blatt. Ist der Abgleich auf dem anderen Gerät noch an?');
    if (r.status !== 200 || !r.data) throw 0;
    const theirs = await open(key, r.data), mine = blatt.lesen(), text = sig(theirs);
    if (mine && sig(mine) !== text && !how) { wait = code; return card(); }
    if (mine && how === 'nimm') localStorage.setItem(OLD, sig(mine));
    start(code, r.rev, text);
    put(mine && how === 'beide' ? both(theirs, mine) : theirs);
    card(); toast('Verbunden'); return sync();
  }
  // Zwei fremde Blätter: Die Bereiche des zweiten kommen unter die des ersten
  function both(a, b) {
    const known = new Set(a.c.map(x => x.i)), add = blatt.pruefen(JSON.parse(sig(b)));
    for (const x of add.c) if (!known.has(x.i)) { delete x.x; delete x.y; }
    return merge(null, a, add);
  }
  el.addEventListener('submit', async e => {
    e.preventDefault(); e.stopPropagation();
    const code = clean(e.target.querySelector('input').value), b = e.target.querySelector('button');
    if (!crypto.subtle) return tell('Das geht nur über die sichere Adresse des Planers.');
    if (!code) return tell('Der Code stimmt nicht ganz. Er hat 7 Gruppen mit je 4 Zeichen.');
    b.disabled = true; tell('');
    try { await join(code); } catch { b.disabled = false; tell('Keine Verbindung, versuch es gleich noch einmal.'); }
  });
  el.addEventListener('click', async e => {
    const b = e.target.closest('button[data-s]'), a = b?.dataset.s;
    if (!a) return;
    e.stopPropagation();
    if (a === 'an') {
      if (!crypto.subtle) return tell('Das geht nur über die sichere Adresse des Planers.');
      b.disabled = true;
      start(fresh(), 0); card();
      await sync();
      if (note && !json(STAND)) { forget(); card('Keine Verbindung, versuch es gleich noch einmal.'); }
    }
    if (a === 'copy') { try { await navigator.clipboard.writeText(show(state().code)); b.textContent = 'Kopiert'; } catch { tell('Kopieren nicht möglich, bitte abtippen.'); } }
    if (a === 'nimm' || a === 'beide') { b.disabled = true; try { await join(wait, a); } catch { b.disabled = false; tell('Keine Verbindung, versuch es gleich noch einmal.'); } }
    if (a === 'nein') { wait = null; card(); }
    if (a === 'old') { const o = blatt.pruefen(json(OLD)), now = blatt.lesen(); if (o) blatt.setzen(now ? both(now, o) : o); localStorage.removeItem(OLD); card(); toast('Altes Blatt liegt unten auf dem Blatt'); }
    if (a === 'off') {
      if (!confirm('Abgleich ausschalten? Das gilt für alle Geräte. Dein Blatt bleibt auf jedem Gerät, die Kopie auf dem Server wird gelöscht.')) return;
      b.disabled = true;
      // Erst löschen, dann vergessen: ohne Code käme man an die Kopie nicht mehr heran
      try { const r = await post(state().code, { op: 'del' }); if (r.status !== 200) throw 0; } catch { b.disabled = false; return tell('Keine Verbindung, versuch es gleich noch einmal.'); }
      forget(); card();
    }
  });

  addEventListener('mindmap', () => { if (!putting) soon(); });
  addEventListener('mindmap-karte', seat);
  addEventListener('online', () => soon(0));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(0); else if (timer) sync(); });
  // Solange das Blatt offen ist, kommen Änderungen vom anderen Gerät laufend an
  setInterval(() => { if (state() && blatt.offen() && document.visibilityState === 'visible' && !timer && !busy) sync(); }, 6000);
  window.abgleich = {
    merge, sig, clean, fresh, show, keys, seal, oeffne, post, jetzt: sync, zeig: () => card(),
    code: () => state()?.code || '',
    starte(code) { start(code, 0); card(); return sync(); },
    // Beim Verbinden der Geräte ist die Entscheidung schon gefallen
    async komm(code, how) { const r = await post(code, { op: 'get', rev: 0 }); if (r.status === 404) return this.starte(code); if (r.status !== 200) throw 0; await join(code, how); },
    async aus() { const s = state(); if (!s) return; const r = await post(s.code, { op: 'del' }); if (r.status !== 200) throw 0; forget(); card(); },
    vergiss() { forget(); card(); }
  };
  card(); seat(); soon(0);
})();
