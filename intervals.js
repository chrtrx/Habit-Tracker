// intervals.icu-Anbindung. Muss vor dem Planer laden.
// Der Planer fragt sein Training über window.claude.use('mcp') ab (in Claude: Notion).
// In der App beantworten wir genau diese Abfrage mit Daten aus intervals.icu.
(() => {
  const API = 'https://intervals.icu/api/v1/athlete/0/';
  const KEY = 'planer:intervals-key', CACHE = 'planer:intervals-cache'; // bewusst nicht „np:“, damit der Schlüssel nie im Backup landet
  const SPORT = { Ride: 'Rad', VirtualRide: 'Rolle', GravelRide: 'Gravel', MountainBikeRide: 'MTB', Run: 'Laufen', TrailRun: 'Trailrun', Swim: 'Schwimmen', OpenWaterSwim: 'Freiwasser', WeightTraining: 'Kraft', Workout: 'Workout', Walk: 'Gehen', Hike: 'Wandern', Yoga: 'Yoga', Rowing: 'Rudern', NordicSki: 'Langlauf' };
  const getKey = () => localStorage.getItem(KEY) || '';
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const shift = (k, n) => { const [y, m, d] = k.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
  const dur = s => { const m = Math.round((s || 0) / 60); return !m ? '' : m < 60 ? m + ' min' : Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') + ' h'; };

  async function get(path, params, key = getKey()) {
    const r = await fetch(API + path + '?' + new URLSearchParams(params), { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + key) }, signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return r.json();
  }

  // Werte für die Ansicht einer einzelnen Einheit, nur was es gibt
  function daten(x, ok, events) {
    const o = {}, put = (k, v, f = 1) => { if (v > 0) o[k] = Math.round(v * f) / f; };
    o.id = String(x.id ?? '');
    o.g = GRUPPE(x.type);
    if (ok && x.paired_event_id) o.pe = 1;
    if (ok && !x.type) o.leer = 1; // nur über Strava, ohne Inhalt
    put('km', x.distance / 1000, 100); put('up', x.total_elevation_gain); put('hr', x.average_heartrate); put('hm', x.max_heartrate);
    put('w', x.icu_average_watts); put('np', x.icu_weighted_avg_watts); put('load', x.icu_training_load); put('kcal', x.calories);
    if (!ok && x.description) o.txt = String(x.description).trim().slice(0, 700);
    const p = ok && x.paired_event_id && events.find(e => e.id === x.paired_event_id);
    if (p) { put('soll', p.moving_time); if (p.name && p.name !== x.name) o.plan = p.name; }
    return o;
  }

  // Etwas anderes gefahren als geplant: intervals.icu verknüpft das nicht, also stünden Plan und Fahrt doppelt da.
  // Eine Einheit derselben Sportart am selben Tag ersetzt deshalb den Plan. np:ersatz hält fest, was von Hand entschieden wurde:
  // { Plan: Einheit } oder { Plan: '' } für „nicht ersetzt“. Es ändert nur die Anzeige, nichts in intervals.icu.
  const ERSATZ = 'np:ersatz', lies = k => { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch { return {}; } };
  const GRUPPE = type => /ride|velo|handcycle/i.test(type) ? 'rad' : /run/i.test(type) ? 'lauf' : /swim/i.test(type) ? 'schwimm' : type || '';
  const gemerkt = new WeakMap();
  function fein(w) {
    if (!w?.items) return w;
    const jetzt = new Date(), heute = iso(jetzt), uhr = jetzt.toTimeString().slice(0, 5);
    const stand = [heute, uhr, localStorage.getItem(ERSATZ), localStorage.getItem('np:trainingszeit')].join(), alt = gemerkt.get(w);
    if (alt?.stand === stand) return alt.out;
    const wahl = lies(ERSATZ), zeiten = lies('np:trainingszeit'), statt = new Map(), weg = new Set();
    const frei = w.items.filter(i => i.done && i.id && !i.pe), nimm = (p, a) => { statt.set(a, p); weg.add(p); };
    const offen = w.items.filter(i => !i.done && i.id && i.d <= heute);
    for (const p of offen) { const a = wahl[p.id] && frei.find(x => x.id === wahl[p.id] && x.d === p.d && !statt.has(x)); if (a) nimm(p, a); }
    offen.filter(p => !weg.has(p) && wahl[p.id] !== '').flatMap(p => {
      const um = p.time || zeiten[p.d + '|' + p.name] || '';
      if (p.d === heute && um > uhr) return []; // kommt heute noch
      // Nur über Strava gekommen heißt Sportart unbekannt, dann muss die Dauer besser passen
      return frei.filter(a => a.d === p.d && p.g && (a.g === p.g ? a.secs >= p.secs / 2 : a.leer && a.secs >= p.secs * .6 && a.secs <= p.secs * 1.6)).map(a => [p, a, Math.abs(a.secs - p.secs) + (a.leer ? 1e6 : 0)]);
    }).sort((x, y) => x[2] - y[2]).forEach(([p, a]) => { if (!weg.has(p) && !statt.has(a)) nimm(p, a); });
    let out = w;
    if (weg.size) {
      const items = w.items.filter(i => !weg.has(i)).map(i => { const p = statt.get(i); return p ? { ...i, soll: p.secs, plan: p.name, statt: p.id } : i; }), rows = [...w.rows || []];
      for (const p of weg) { const n = rows.findIndex(r => r.Erledigt === '__NO__' && r.Einheit === p.name && r.d.startsWith(p.d)); if (n >= 0) rows.splice(n, 1); }
      out = { ...w, items, rows, days: tage(items) };
    }
    gemerkt.set(w, { stand, out });
    return out;
  }
  const tage = items => { const days = {}; items.forEach(i => { (days[i.d] ||= { done: 0, plan: 0 })[i.done ? 'done' : 'plan'] += i.secs; }); return days; };

  // Geplantes und Absolviertes einer Woche; erledigte Pläne erscheinen nur einmal
  async function week(from, to) {
    const own = names();
    const range = { oldest: from, newest: shift(to, 1) };
    const [events, acts] = await Promise.all([get('events', range), get('activities', range)]);
    const inWeek = x => { const d = String(x.start_date_local || '').slice(0, 10); return d >= from && d <= to; };
    // Aktivitäten, die nur über Strava kamen, gibt intervals.icu ohne Inhalt heraus.
    // Name und Dauer lassen sich in der Woche nachtragen.
    const blind = acts.filter(a => (!a.start_date_local || inWeek(a)) && !a.type && !a.moving_time);
    blind.forEach(a => { const o = own[a.id]; a.name = o?.n || 'Strava-Einheit'; if (o?.m) a.moving_time = o.m * 60; });
    const done = acts.filter(inWeek), paired = new Set(done.map(a => a.paired_event_id).filter(Boolean));
    const hidden = blind.length, strava = blind.map(a => ({ id: String(a.id), at: a.start_date_local || '', n: own[a.id]?.n || '', m: own[a.id]?.m || '' }));
    const row = (x, ok) => ({ Einheit: x.name || SPORT[x.type] || x.type || 'Einheit', d: x.start_date_local, Dauer: dur(x.moving_time), Art: SPORT[x.type] || x.type || '', Erledigt: ok ? '__YES__' : '__NO__' });
    const rows = [
      ...events.filter(e => inWeek(e) && /^(WORKOUT|RACE)/.test(e.category || '') && !paired.has(e.id)).map(e => row(e, false)),
      ...done.map(a => row(a, true))
    ].sort((a, b) => a.d.localeCompare(b.d));
    const items = [...events.filter(e => inWeek(e) && /^(WORKOUT|RACE)/.test(e.category || '') && !paired.has(e.id)).map(e => [e, false]), ...done.map(a => [a, true])].map(([x, ok]) => {
      const time = String(x.start_date_local).slice(11, 16);
      return { d: x.start_date_local.slice(0, 10), time: time === '00:00' ? '' : time, name: x.name || SPORT[x.type] || x.type || 'Einheit', art: SPORT[x.type] || '', secs: x.moving_time || 0, done: ok, ...daten(x, ok, events) };
    });
    return { items, days: tage(items), rows, hidden, strava, secs: done.reduce((s, a) => s + (a.moving_time || 0), 0), load: done.reduce((s, a) => s + (a.icu_training_load || 0), 0), count: done.length };
  }

  const names = () => { try { return JSON.parse(localStorage.getItem('np:strava-namen')) || {}; } catch { return {}; } };
  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };
  function writeCache(k, v) {
    const c = readCache();
    c[k] = v;
    Object.keys(c).filter(x => x !== 'form').sort().slice(0, -8).forEach(x => delete c[x]);
    try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch {}
  }
  const mem = {}, frisch = {}, months = {}, ROUTE = 'planer:intervals-route', FIT = 'planer:intervals-fitness', VIT = 'planer:intervals-koerper';
  const pending = new Set();
  // Lädt einen Zeitraum einmal und meldet sich, wenn er da ist
  function ensure(id, from, to, put) {
    if (!getKey() || pending.has(id)) return;
    pending.add(id);
    week(from, to).then(w => { put(w); tell({ quiet: true }); setTimeout(() => pending.delete(id), 10 * 60e3); }).catch(() => setTimeout(() => pending.delete(id), 60e3));
  }

  // Letzte Einheit mit GPS. Die Strecke wird ausgedünnt und auf dem Gerät gemerkt.
  async function route() {
    const old = (() => { try { return JSON.parse(localStorage.getItem(ROUTE)); } catch { return null; } })();
    try {
      const t = iso(new Date());
      const acts = (await get('activities', { oldest: shift(t, -30), newest: shift(t, 1) })).filter(a => a.start_date_local).sort((a, b) => b.start_date_local.localeCompare(a.start_date_local));
      const gps = acts.filter(a => a.distance > 0 && !a.trainer && (!a.stream_types || a.stream_types.includes('latlng'))).slice(0, 3);
      for (const a of gps) {
        if (old?.id === a.id) return old;
        const r = await fetch(`https://intervals.icu/api/v1/activity/${encodeURIComponent(a.id)}/map`, { headers: { Authorization: 'Basic ' + btoa('API_KEY:' + getKey()) }, signal: AbortSignal.timeout(15000) });
        if (!r.ok) continue;
        const pts = ((await r.json()).latlngs || []).filter(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
        if (pts.length < 2) continue;
        const step = Math.max(1, Math.ceil(pts.length / 240));
        const out = { id: a.id, name: a.name || SPORT[a.type] || 'Einheit', art: SPORT[a.type] || '', d: a.start_date_local.slice(0, 10), km: a.distance / 1000, secs: a.moving_time || 0, up: a.total_elevation_gain, hr: a.average_heartrate, watt: a.icu_weighted_avg_watts,
          pts: pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map(p => [+p[0].toFixed(5), +p[1].toFixed(5)]) };
        try { localStorage.setItem(ROUTE, JSON.stringify(out)); } catch {}
        return out;
      }
      return { none: true, strava: acts.length > 0 && acts.every(a => !a.type && !a.moving_time) };
    } catch { return old; }
  }
  // Ruhepuls, HRV, Schlaf und, falls als eigene Felder angelegt, die Schlafphasen in Sekunden
  function vital(all) {
    const keys = [...new Set(all.flatMap(x => Object.keys(x).filter(k => typeof x[k] === 'number' && x[k] > 0)))];
    const find = (yes, no = /$^/) => {
      const k = keys.find(k => yes.test(k) && !no.test(k));
      if (!k) return () => null;
      const max = Math.max(...all.map(x => +x[k] || 0)), pct = /pct|perc|prozent/i.test(k), f = max <= 14 ? 3600 : max <= 900 ? 60 : 1; // Stunden, Minuten oder Sekunden
      return x => x[k] > 0 ? Math.round(pct ? x[k] / 100 * (x.sleepSecs || 0) : x[k] * f) : null;
    };
    const get = [find(/deep|tief/i), find(/(^|_)rem|REM|[a-z]Rem([A-Z_]|$)/, /remark|remain/i), find(/light|leicht|(^|[^s])core/i, /score/i), find(/awake|wach/i)];
    return all.map(x => {
      const p = get.map(f => f(x)), o = { d: x.id };
      if (x.restingHR > 0) o.r = x.restingHR;
      if (x.hrv > 0) o.h = x.hrv;
      if (x.sleepSecs > 0) o.s = x.sleepSecs;
      if (p[0] || p[1]) { o.p = p; o.s ||= p[0] + p[1] + p[2]; }
      return o;
    }).filter(o => o.r || o.h || o.s).sort((a, b) => a.d.localeCompare(b.d));
  }
  const tell = detail => dispatchEvent(new CustomEvent('intervals', { detail }));

  const mcp = {
    watchTool(_server, _tool, input, cb) {
      let live = true;
      const [from, until] = input.data.params, to = until.slice(0, 10);
      const emit = w => { cb({ type: 'data', result: { payload: { results: fein(w).rows } } }); };
      const old = readCache()[from];
      if (old) emit(old); // sofort anzeigen, dann auffrischen
      else emit({ rows: [] });
      week(from, to).then(w => { writeCache(from, w); mem[from] = w; frisch[from] = Date.now(); if (live) { emit(w); tell({ week: w }); } })
        .catch(e => { if (live) tell({ week: old, error: e.status === 401 || e.status === 403 ? 'key' : 'net' }); });
      return { unsubscribe() { live = false; } };
    }
  };
  if (!window.claude) window.claude = { use: async what => what === 'mcp' && getKey() ? mcp : null };

  window.intervals = {
    dur, route, weekOf: k => getKey() ? fein(mem[k] ||= readCache()[k]) : null,
    // Plan durch eine Einheit ersetzen, mit '' beide getrennt zeigen
    ersetze(plan, einheit) { const w = lies(ERSATZ); w[plan] = einheit; localStorage.setItem(ERSATZ, JSON.stringify(w)); tell({ quiet: true }); },
    // Aus dem Speicher ist eine Woche sofort da, nach einer halben Stunde wird sie trotzdem neu geholt
    ensureWeek: k => { if (!mem[k] || Date.now() - (frisch[k] || 0) > 30 * 60e3) ensure(k, k, shift(k, 6), w => { mem[k] = w; frisch[k] = Date.now(); writeCache(k, w); }); },
    // Geplante Einheit auf einen anderen Tag legen, direkt im Plan von intervals.icu
    async move(id, von, nach, time) {
      const r = await fetch(API + 'events/' + encodeURIComponent(id), { method: 'PUT', headers: { Authorization: 'Basic ' + btoa('API_KEY:' + getKey()), 'Content-Type': 'application/json' }, body: JSON.stringify({ start_date_local: `${nach}T${time || '00:00'}:00` }), signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
      // Alles Gemerkte ist jetzt alt
      Object.keys(frisch).forEach(k => delete frisch[k]);
      Object.keys(months).forEach(k => delete months[k]);
      pending.clear();
    },
    ensureMonth: (from, to) => ensure('m' + from, from, to, w => { months[from] = { to, items: w.items }; }),
    itemsOn(k) {
      const mon = shift(k, -((new Date(+k.slice(0, 4), k.slice(5, 7) - 1, +k.slice(8)).getDay() + 6) % 7));
      const w = this.weekOf(mon) || fein(Object.entries(months).find(([f, m]) => f <= k && k <= m.to)?.[1]);
      return (w?.items || []).filter(i => i.d === k);
    },
    // Alle Namen eines Tages, auch die ersetzter Pläne, um Kalendertermine wiederzuerkennen
    titel(k) { return this.itemsOn(k).flatMap(i => i.plan ? [i.name, i.plan] : [i.name]); },
    connected: () => !!getKey(),
    async connect(key) { await get('activities', { oldest: iso(new Date()), newest: shift(iso(new Date()), 1) }, key); localStorage.setItem(KEY, key); },
    disconnect() { localStorage.removeItem(KEY); localStorage.removeItem(CACHE); localStorage.removeItem(ROUTE); localStorage.removeItem(FIT); localStorage.removeItem(VIT); },
    names, vitalCache: () => { try { return JSON.parse(localStorage.getItem(VIT)); } catch { return null; } },
    // Ein Jahr Fitness und Ermüdung als [Tag, Fitness, Ermüdung]
    fitnessCache: () => { try { return JSON.parse(localStorage.getItem(FIT)); } catch { return null; } },
    async fitness() {
      const t = iso(new Date());
      try {
        const all = await get('wellness', { oldest: shift(t, -364), newest: t });
        try { localStorage.setItem(VIT, JSON.stringify(vital(all))); dispatchEvent(new Event('vital')); } catch {}
        const d = all.filter(x => x.ctl != null && x.atl != null && x.id <= t).sort((a, b) => a.id.localeCompare(b.id)).map(x => [x.id, +x.ctl.toFixed(1), +x.atl.toFixed(1)]);
        try { localStorage.setItem(FIT, JSON.stringify(d)); } catch {}
        return d;
      } catch { return null; }
    },
    async form() {
      const t = iso(new Date());
      try {
        const days = (await get('wellness', { oldest: shift(t, -7), newest: t })).sort((a, b) => a.id.localeCompare(b.id));
        // Je Wert der letzte vorhandene Eintrag, weil die Uhr oft erst später synchronisiert
        const last = f => { const d = days.findLast(x => x[f] != null); return d ? { v: d[f], d: d.id } : null; };
        const out = Object.fromEntries(['ctl', 'atl', 'restingHR', 'hrv', 'sleepSecs'].map(f => [f, last(f)]));
        // Form = Fitness minus Ermüdung, dazu der Wert vom Tag davor
        const f = days.filter(x => x.ctl != null && x.atl != null).map(x => [x.ctl, x.atl]);
        out.now = f.at(-1) ?? null;
        out.prev = f.at(-2) ?? null;
        out.day = Object.values(out).filter(x => x?.d).map(x => x.d).sort().pop();
        if (!out.day) return null;
        writeCache('form', out);
        return out;
      } catch { const c = readCache().form; return c?.day && (c.now == null || Array.isArray(c.now)) ? c : null; }
    }
  };
})();
