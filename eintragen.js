// Trägt eigene Blöcke in den Apple-Kalender ein. Planer → Apple, dazu übernimmt abgleich() Änderungen, die in Apple gemacht wurden. Jeder Eintrag kann einen eigenen Kalender haben (kal), sonst gilt der aus den Einstellungen.
// Merkt sich, was schon drüben ist, und schickt nur Unterschiede. Lädt nach kalender.js.
(() => {
  const STATE = 'planer:eintragen'; // { map: {uid: {h, d, c: Kalender}}, gone: {uid: Zeit} }, bleibt aus dem Backup
  const ITEMS = 'np:local/lists/items/', TRAIN = 'np:trainingszeit';
  const { conf, setConf, post, iso } = window.kalender;
  const json = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  function read() {
    const { cal, ...s } = { map: {}, gone: {}, ...json(STATE, {}) };
    if (cal) for (const m of Object.values(s.map)) m.c ||= cal; // früher gab es nur einen Kalender für alles
    return s;
  }
  const write = s => localStorage.setItem(STATE, JSON.stringify(s));
  const hash = s => { let a = 5381, b = 52711; for (const c of s) { a = (a * 33 ^ c.codePointAt(0)) >>> 0; b = (b * 31 + c.codePointAt(0)) >>> 0; } return a.toString(36) + b.toString(36); };
  const title = t => String(t).trim().slice(0, 200) || 'Block';
  const today = () => iso(new Date());
  let busy = false, again = false, timer = 0, status = '';

  // Ort, Link und Erinnerung. Erinnert schon der Planer selbst, bekommt Apple keine eigene, sonst klingelt es doppelt
  const extra = it => ({ ...(it.ort && !istTodo(it) ? { l: it.ort } : {}), ...(it.url ? { url: it.url } : {}), ...(Number.isInteger(it.al) && !window.erinnern?.an() ? { al: it.al } : {}) });
  const LANG = 31 * 1440;
  function block(uid, t, day, time, min, c, n) {
    const [y, m, d] = day.split('-').map(Number), s = +new Date(y, m - 1, d, +time.slice(0, 2), +time.slice(3, 5));
    return { uid, t: title(t), s, e: s + Math.max(5, Math.min(LANG, min)) * 6e4, d: day, c, ...(n ? { n } : {}) };
  }
  const kennung = it => 'planer-' + String(it.id).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30).padStart(4, '0');
  const istTodo = it => it.todo ?? !it.time;
  // So soll ein Eintrag in Apple stehen, null heißt gar nicht
  function soll(it, std) {
    const c = it.kal || std; // eigener Kalender des Eintrags, '-' heißt nicht übertragen
    if (!it.date || !c || c === '-' || istTodo(it) && window.aufgaben?.ohne(it)) return null; // To-dos stehen dann in Erinnerungen
    // Apple kennt hier nur Termine: To-dos tragen dort einen Kreis vor dem Titel, erledigt einen Haken
    const uid = kennung(it), todo = istTodo(it), text = (todo ? it.done ? '✓ ' : '○ ' : '') + it.text;
    if (it.time) return { ...block(uid, text, it.date, it.time, todo ? 30 : it.dur || 30, c, it.notiz), ...extra(it) };
    return { uid, t: title(text), a: it.date, ...(it.bis > it.date ? { b: it.bis } : {}), d: it.date, c, ...(it.notiz ? { n: it.notiz } : {}), ...extra(it) }; // ohne Uhrzeit: ganztägig
  }

  // Soll-Zustand direkt aus dem Speicher, damit ein halb geladener Planer nie wie „alles gelöscht“ aussieht
  function wanted(from, known, std) {
    const out = {}, weg = new Set();
    const put = (...a) => { const o = block(...a); out[o.uid] = o; };
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k.startsWith(ITEMS)) continue;
      const it = json(k, null);
      if (!it?.date || it.date < from) continue;
      const o = soll(it, std);
      if (o) out[o.uid] = o;
    }
    if (std) for (const [id, time] of Object.entries(json(TRAIN, {}))) {
      const day = id.slice(0, 10), name = id.slice(11), uid = 'planer-t' + hash(id);
      if (day < from) continue;
      const x = window.intervals.itemsOn(day).find(i => i.name === name && !i.done);
      if (!x && known[uid] && window.intervals.ausgeblendet(day).some(i => i.name === name)) weg.add(uid);
      else if (x) put(uid, name, day, time, Math.round((x.secs || 1800) / 60), std);
      else if (known[uid]) out[uid] = null; // Training gerade nicht geladen oder schon absolviert: so lassen
    }
    Object.defineProperty(out, 'weg', { value: weg });
    return out;
  }
  const sig = o => hash(JSON.stringify([...(o.a ? [o.t, o.a] : [o.t, o.s, o.e]), ...(o.n ? [o.n] : []), ...(['b', 'l', 'url', 'al'].some(f => o[f] != null) ? [[o.b, o.l, o.url, o.al]] : [])]));

  function diff(st, c) {
    const from = c.writeFrom || Object.values(st.map).map(m => m.d).concat(today()).sort()[0], want = wanted(from, st.map, c.write), ops = [];
    for (const [uid, o] of Object.entries(want)) {
      const m = st.map[uid];
      if (!o) { if (m.c !== c.write) ops.push({ c: m.c, uid, del: 1 }); }
      else if (m && m.c !== o.c) ops.push({ c: m.c, uid, del: 1 }); // erst im alten Kalender löschen, die nächste Runde trägt im neuen ein
      else if (m?.h !== sig(o)) ops.push({ c: o.c, uid, t: o.t, ...(o.a ? { a: o.a } : { s: o.s, e: o.e }), ...Object.fromEntries(['n', 'b', 'l', 'url', 'al'].filter(f => o[f] != null).map(f => [f, o[f]])) });
    }
    // Vergangenes Training verschwindet aus dem Merkzettel, der Kalendereintrag soll bleiben
    for (const uid in st.map) {
      const m = st.map[uid], bleibt = uid.startsWith('planer-t') && m.d < today() && m.c === c.write && !want.weg.has(uid);
      if (!(uid in want) && !bleibt) ops.push({ c: m.c, uid, del: 1 });
    }
    return { ops, want };
  }

  const TEXT = { login: 'Apple hat das App-Passwort abgelehnt', readonly: 'In diesen Kalender darfst du nicht schreiben', gone: 'Diesen Kalender gibt es nicht mehr, bitte neu wählen', create: 'Apple hat den Kalender „Planer“ nicht angelegt. Wähle bitte einen vorhandenen.', net: 'Keine Verbindung, wird nachgeholt' };
  const say = t => { status = t; const el = document.getElementById('wrState'); if (el) el.textContent = t; };
  async function run() {
    const c = conf();
    if (!c.user || !navigator.onLine || window.geraete?.neben()) return; // in Apple schreibt nur das Hauptgerät
    if (busy) { again = true; return; }
    busy = true;
    const zu = new Set(); // Kalender, die gerade nicht mitmachen, halten die anderen nicht auf
    let klage = '';
    try {
      for (let round = 0; round < 60; round++) {
        const cur = conf(), st = read(), { ops, want } = diff(st, cur), cal = ops.find(o => !zu.has(o.c))?.c;
        if (!cal) { say(klage || (Object.keys(st.map).length || cur.write ? 'Alle Einträge sind übertragen' : '')); break; }
        say('Trage ein …');
        const part = ops.filter(o => o.c === cal).slice(0, 40).map(({ c, ...o }) => o);
        let r;
        try { r = await post({ user: cur.user, pass: cur.pass, write: { calendar: cal, ops: part } }); } catch (e) {
          if (!['readonly', 'gone', 'create'].includes(e.code)) throw e;
          zu.add(cal); klage = TEXT[e.code];
          continue;
        }
        for (const uid of r.done) {
          const o = part.find(x => x.uid === uid);
          if (o.del) { delete st.map[uid]; st.gone[uid] = Date.now(); }
          else { st.map[uid] = { h: sig(o), d: want[uid].d, c: cal, w: Date.now() }; delete st.gone[uid]; }
        }
        for (const uid in st.gone) if (Date.now() - st.gone[uid] > 30 * 864e5) delete st.gone[uid];
        write(st);
        if (r.failed.length) { zu.add(cal); klage = r.failed.length === 1 ? 'Ein Eintrag ließ sich nicht übertragen' : r.failed.length + ' Einträge ließen sich nicht übertragen'; }
      }
    } catch (e) { say(TEXT[e.code] || 'Apple antwortet gerade nicht, wird nachgeholt'); }
    busy = false;
    if (again) { again = false; soon(); }
  }
  // Eigene Einträge, die in ihrem Zeitraum fehlen: bei Apple einzeln nachsehen, ob sie gelöscht oder nur verschoben sind
  const gefragt = new Map();
  let sucht = false;
  async function vermisst(w, at, von, bis) {
    const c = conf(), st = read(), da = new Set(w.events.map(e => e.u)), ok = new Set(w.calendars.filter(x => !x.failed && x.link == null).map(x => x.id)), { S, render, toast } = window.planer;
    if (sucht || !c.user || (w.errors || []).some(x => x.source === 'apple')) return;
    const passt = i => { const u = kennung(i), m = st.map[u], o = m && soll(i, c.write); return o && o.c === m.c && m.h === sig(o) && at > (m.w || 0) + 30e3; };
    const fehlt = S.items.filter(i => i.date >= von && i.date < bis && !da.has(kennung(i)) && passt(i) && ok.has(st.map[kennung(i)].c) && Date.now() - (gefragt.get(kennung(i)) || 0) > 6e5).slice(0, 20);
    if (!fehlt.length) return;
    sucht = true;
    try {
      const cal = st.map[kennung(fehlt[0])].c, l = fehlt.filter(i => st.map[kennung(i)].c === cal), los = Date.now();
      l.forEach(i => gefragt.set(kennung(i), los));
      const r = await post({ user: c.user, pass: c.pass, schau: { calendar: cal, uids: l.map(kennung) } }), jetzt = read(), weg = new Set(r.fehlt);
      // Inzwischen hier geändert? Dann gilt das und wird neu übertragen
      const tot = busy ? [] : l.filter(i => weg.has(kennung(i)) && S.items.includes(i) && jetzt.map[kennung(i)]?.h === sig(soll(i, conf().write) || { t: '' }));
      if (r.events.length) abgleich({ events: r.events }, los);
      if (!tot.length) return;
      if (tot.length > 3 && !confirm(`${tot.length} Einträge wurden in Apple gelöscht. Auch hier löschen?`)) {
        for (const i of tot) { delete jetzt.map[kennung(i)]; window.eintrag.setze(i, { kal: '-' }); } // bleiben hier, ohne wieder nach Apple zu gehen
        write(jetzt); render();
        return;
      }
      const undo = window.eintrag.merke();
      for (const i of tot) { delete jetzt.map[kennung(i)]; jetzt.gone[kennung(i)] = Date.now(); }
      write(jetzt);
      window.eintrag.weg(tot);
      render();
      toast(tot.length === 1 ? `In Apple gelöscht: ${tot[0].text.slice(0, 40)}` : `${tot.length} Einträge in Apple gelöscht`, undo);
    } catch { /* beim nächsten Mal */ } finally { sucht = false; }
  }
  // Jemand hat einen übertragenen Eintrag in Apple geändert, zum Beispiel im geteilten Kalender: hier übernehmen.
  // Nur wenn hier selbst nichts Neueres wartet und die Antwort sicher nach dem letzten Schreiben kam
  function abgleich(w, at, von, bis) {
    if (busy || window.geraete?.neben() || document.querySelector('.wz,.zb.drag,.zb.neu,#eintrag[open]')) return;
    const events = w.events;
    if (von) vermisst(w, at, von, bis);
    const { S, render, toast } = window.planer, st = read(), std = conf().write, je = {}, namen = [];
    for (const e of events) if (e.u && st.map[e.u]) (je[e.u] ||= []).push(e);
    for (const i of S.items) {
      const uid = kennung(i), m = st.map[uid], e = je[uid]?.length === 1 && je[uid][0], o = m && e && soll(i, std);
      if (!o || e.c !== m.c || o.c !== m.c || m.h !== sig(o) || at < (m.w || 0) + 10e3) continue;
      const todo = istTodo(i), text = String(e.t).trim(), kern = todo ? text.replace(/^[○✓]\s*/, '') : text, neu = {};
      if (kern && kern !== title(i.text)) neu.text = kern;
      if (todo && /^✓/.test(text) && !i.done) neu.done = true;
      if (e.h) { // Notiz, Ort und Link kommen nur mit vollständigen Antworten
        const eben = t => String(t || '').replace(/\r/g, '').trim();
        if (!e.nl && eben(e.n) !== eben(i.notiz)) neu.notiz = eben(e.n);
        if (!todo && eben(e.l) !== eben(i.ort).slice(0, 200)) neu.ort = eben(e.l);
        if (eben(e.url) !== eben(i.url).slice(0, 500)) neu.url = window.termin.link(e.url) ? e.url : '';
        if (!window.erinnern?.an() && (e.al ?? null) !== (o.al ?? null)) neu.al = e.al;
      }
      if (e.a) {
        const [y, mo, t] = e.e.split('-').map(Number), z = iso(new Date(y, mo - 1, t - 1)), b = !todo && z > e.s ? z : '';
        if (o.a !== e.s) Object.assign(neu, { date: e.s, time: '', todo });
        if (b !== (o.b || '') || neu.date) neu.bis = b;
      }
      else {
        const s = new Date(e.s), min = Math.round((new Date(e.e) - s) / 6e4), dur = Math.max(5, Math.min(LANG, min));
        if (+s !== o.s) Object.assign(neu, { date: iso(s), time: String(s.getHours()).padStart(2, '0') + ':' + String(s.getMinutes()).padStart(2, '0'), todo });
        if (!todo && dur !== (o.a ? 0 : (o.e - o.s) / 6e4)) neu.dur = dur;
      }
      if (!Object.keys(neu).length) continue;
      window.eintrag.setze(i, neu);
      const n = soll(i, std);
      st.map[uid] = { ...m, h: sig(n), d: n.d };
      namen.push(i.text);
    }
    if (!namen.length) return;
    write(st);
    render();
    toast(namen.length === 1 ? `In Apple geändert: ${namen[0].slice(0, 40)}` : `${namen.length} Einträge in Apple geändert`, null);
  }
  const soon = () => { if (!conf().user) return; clearTimeout(timer); timer = setTimeout(run, 2500); };

  window.eintragen = {
    status: () => status,
    kennung,
    abgleich,
    // Kalender zur Auswahl am einzelnen Eintrag: null, solange Apple nicht verbunden ist
    ziele() {
      const c = conf(), l = window.kalender.schreibbar().map(x => ({ id: x.id, name: x.name }));
      if (!c.user || !l.length) return null;
      if (c.write === 'planer' && !l.some(x => x.id === 'planer')) l.unshift({ id: 'planer', name: 'Planer' });
      return { l, std: l.find(x => x.id === c.write)?.name || '' };
    },
    farbe(id) { const c = id && window.kalender.calendars().find(x => x.id === id); return c ? window.kalender.colorOf(c) : ''; },
    // Eigene Blöcke kommen aus Apple zurück und sollen hier nicht doppelt stehen.
    // Blöcke von einem anderen Gerät bleiben sichtbar.
    // Auf dem Zweitgerät stammen sie vom Hauptgerät. Übertragenes Training steht dort nur dann schon im Plan, wenn intervals.icu verbunden ist
    mine: uid => {
      const s = read();
      if (uid in s.map || uid in s.gone) return true;
      if (!uid.startsWith('planer-')) return false;
      return window.planer.S.items.some(i => kennung(i) === uid) || !!window.geraete?.neben() && (!uid.startsWith('planer-t') || window.intervals.connected());
    },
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
