// Trägt eigene Blöcke in den Apple-Kalender ein. Eine Richtung: Planer → Apple.
// Merkt sich, was schon drüben ist, und schickt nur Unterschiede. Lädt nach kalender.js.
(() => {
  const STATE = 'planer:eintragen'; // { cal, map: {uid: {h, d}}, gone: {uid: Zeit} }, bleibt aus dem Backup
  const ITEMS = 'np:local/lists/items/', TRAIN = 'np:trainingszeit';
  const { conf, setConf, post, iso } = window.kalender;
  const json = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const read = () => ({ cal: '', map: {}, gone: {}, ...json(STATE, {}) });
  const write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const hash = s => { let a = 5381, b = 52711; for (const c of s) { a = (a * 33 ^ c.codePointAt(0)) >>> 0; b = (b * 31 + c.codePointAt(0)) >>> 0; } return a.toString(36) + b.toString(36); };
  const title = t => String(t).trim().slice(0, 200) || 'Block';
  const today = () => iso(new Date());
  let busy = false, again = false, timer = 0, status = '';

  // Soll-Zustand direkt aus dem Speicher, damit ein halb geladener Planer nie wie „alles gelöscht“ aussieht
  function wanted(from, known) {
    const out = {}, weg = new Set();
    const put = (uid, t, day, time, min, n) => {
      const [y, m, d] = day.split('-').map(Number), s = +new Date(y, m - 1, d, +time.slice(0, 2), +time.slice(3, 5));
      const e = s + Math.max(5, Math.min(1440, min)) * 6e4;
      out[uid] = { uid, t: title(t), s, e, d: day, ...(n ? { n } : {}) };
    };
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith(ITEMS)) continue;
      const it = json(k, null);
      if (!it?.date || it.date < from) continue;
      const uid = 'planer-' + String(it.id).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30).padStart(4, '0');
      if (it.time) put(uid, it.text, it.date, it.time, it.dur || 30, it.notiz);
      else out[uid] = { uid, t: title(it.text), a: it.date, d: it.date, ...(it.notiz ? { n: it.notiz } : {}) }; // ohne Uhrzeit: ganztägig
    }
    for (const [id, time] of Object.entries(json(TRAIN, {}))) {
      const day = id.slice(0, 10), name = id.slice(11), uid = 'planer-t' + hash(id);
      if (day < from) continue;
      const x = window.intervals.itemsOn(day).find(i => i.name === name && !i.done);
      if (!x && known[uid] && window.intervals.ausgeblendet(day).some(i => i.name === name)) weg.add(uid);
      else if (x) put(uid, name, day, time, Math.round((x.secs || 1800) / 60));
      else if (known[uid]) out[uid] = null; // Training gerade nicht geladen oder schon absolviert: so lassen
    }
    Object.defineProperty(out, 'weg', { value: weg });
    return out;
  }
  const sig = o => hash(JSON.stringify([...(o.a ? [o.t, o.a] : [o.t, o.s, o.e]), ...(o.n ? [o.n] : [])]));

  function diff(st, c) {
    const want = c.write ? wanted(c.writeFrom || today(), st.map) : {}, ops = [];
    if (st.cal && st.cal !== c.write) return { cal: st.cal, ops: Object.keys(st.map).map(uid => ({ uid, del: 1 })), want: {} };
    for (const [uid, o] of Object.entries(want)) if (o && st.map[uid]?.h !== sig(o)) ops.push({ uid, t: o.t, ...(o.a ? { a: o.a } : { s: o.s, e: o.e }), ...(o.n ? { n: o.n } : {}) });
    // Vergangenes Training verschwindet aus dem Merkzettel, der Kalendereintrag soll bleiben
    for (const uid in st.map) if (!(uid in want) && (want.weg?.has(uid) || !(uid.startsWith('planer-t') && st.map[uid].d < today()))) ops.push({ uid, del: 1 });
    return { cal: c.write, ops, want };
  }

  const TEXT = { login: 'Apple hat das App-Passwort abgelehnt', readonly: 'In diesen Kalender darfst du nicht schreiben', gone: 'Diesen Kalender gibt es nicht mehr, bitte neu wählen', create: 'Apple hat den Kalender „Planer“ nicht angelegt. Wähle bitte einen vorhandenen.', net: 'Keine Verbindung, wird nachgeholt' };
  const say = t => { status = t; const el = document.getElementById('wrState'); if (el) el.textContent = t; };
  async function run() {
    const c = conf();
    if (!c.user || !navigator.onLine) return;
    if (busy) { again = true; return; }
    busy = true;
    try {
      for (let round = 0; round < 40; round++) {
        const cur = conf(), st = read();
        const { cal, ops, want } = diff(st, cur);
        if (!ops.length) {
          if (st.cal !== (cur.write || '')) { st.cal = cur.write || ''; st.map = {}; write(st); if (cur.write) continue; }
          say(cur.write ? 'Alle Einträge sind übertragen' : '');
          break;
        }
        say('Trage ein …');
        st.cal = cal;
        const part = ops.slice(0, 40), r = await post({ user: cur.user, pass: cur.pass, write: { calendar: cal, ops: part } });
        for (const uid of r.done) {
          const o = part.find(x => x.uid === uid);
          if (o.del) { delete st.map[uid]; st.gone[uid] = Date.now(); }
          else { st.map[uid] = { h: sig(o), d: want[uid].d }; delete st.gone[uid]; }
        }
        for (const uid in st.gone) if (Date.now() - st.gone[uid] > 30 * 864e5) delete st.gone[uid];
        write(st);
        if (r.failed.length) { say(r.failed.length === 1 ? 'Ein Eintrag ließ sich nicht übertragen' : r.failed.length + ' Einträge ließen sich nicht übertragen'); break; }
      }
    } catch (e) { say(TEXT[e.code] || 'Apple antwortet gerade nicht, wird nachgeholt'); }
    busy = false;
    if (again) { again = false; soon(); }
  }
  const soon = () => { if (!conf().write && !read().cal) return; clearTimeout(timer); timer = setTimeout(run, 2500); };

  window.eintragen = {
    status: () => status,
    // Eigene Blöcke kommen aus Apple zurück und sollen hier nicht doppelt stehen.
    // Blöcke von einem anderen Gerät bleiben sichtbar.
    mine: uid => { const s = read(); return uid in s.map || uid in s.gone; },
    choose(id) { const c = conf(); c.write = id; if (id && !c.writeFrom) c.writeFrom = today(); setConf(c); clearTimeout(timer); run(); },
    forget: () => localStorage.removeItem(STATE)
  };
  const mo = new MutationObserver(soon);
  ['tList', 'week', 'inbox'].forEach(id => mo.observe(document.getElementById(id), { childList: true }));
  addEventListener('bloecke', soon);
  addEventListener('online', soon);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') soon(); });
  soon();
})();
