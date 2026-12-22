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

  // Geplantes und Absolviertes einer Woche; erledigte Pläne erscheinen nur einmal
  async function week(from, to) {
    const range = { oldest: from, newest: shift(to, 1) };
    const [events, acts] = await Promise.all([get('events', range), get('activities', range)]);
    const inWeek = x => { const d = String(x.start_date_local || '').slice(0, 10); return d >= from && d <= to; };
    const done = acts.filter(inWeek), paired = new Set(done.map(a => a.paired_event_id).filter(Boolean));
    // Aktivitäten, die nur über Strava kamen, gibt intervals.icu ohne Inhalt heraus
    const hidden = acts.filter(a => (!a.start_date_local || inWeek(a)) && !a.type && !a.moving_time).length;
    const row = (x, ok) => ({ Einheit: x.name || SPORT[x.type] || x.type || 'Einheit', d: x.start_date_local, Dauer: dur(x.moving_time), Art: SPORT[x.type] || x.type || '', Erledigt: ok ? '__YES__' : '__NO__' });
    const rows = [
      ...events.filter(e => inWeek(e) && /^(WORKOUT|RACE)/.test(e.category || '') && !paired.has(e.id)).map(e => row(e, false)),
      ...done.map(a => row(a, true))
    ].sort((a, b) => a.d.localeCompare(b.d));
    return { rows, hidden, secs: done.reduce((s, a) => s + (a.moving_time || 0), 0), load: done.reduce((s, a) => s + (a.icu_training_load || 0), 0), count: done.length };
  }

  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };
  function writeCache(k, v) {
    const c = readCache();
    c[k] = v;
    Object.keys(c).filter(x => x !== 'form').sort().slice(0, -8).forEach(x => delete c[x]);
    try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch {}
  }
  const tell = detail => dispatchEvent(new CustomEvent('intervals', { detail }));

  const mcp = {
    watchTool(_server, _tool, input, cb) {
      let live = true;
      const [from, until] = input.data.params, to = until.slice(0, 10);
      const emit = w => { cb({ type: 'data', result: { payload: { results: w.rows } } }); };
      const old = readCache()[from];
      if (old) emit(old); // sofort anzeigen, dann auffrischen
      else emit({ rows: [] });
      week(from, to).then(w => { writeCache(from, w); if (live) { emit(w); tell({ week: w }); } })
        .catch(e => { if (live) tell({ week: old, error: e.status === 401 || e.status === 403 ? 'key' : 'net' }); });
      return { unsubscribe() { live = false; } };
    }
  };
  if (!window.claude) window.claude = { use: async what => what === 'mcp' && getKey() ? mcp : null };

  window.intervals = {
    dur, connected: () => !!getKey(),
    async connect(key) { await get('activities', { oldest: iso(new Date()), newest: shift(iso(new Date()), 1) }, key); localStorage.setItem(KEY, key); },
    disconnect() { localStorage.removeItem(KEY); localStorage.removeItem(CACHE); },
    async form() {
      const t = iso(new Date());
      try {
        const days = (await get('wellness', { oldest: shift(t, -7), newest: t })).sort((a, b) => a.id.localeCompare(b.id));
        // Je Wert der letzte vorhandene Eintrag, weil die Uhr oft erst später synchronisiert
        const last = f => { const d = days.findLast(x => x[f] != null); return d ? { v: d[f], d: d.id } : null; };
        const out = Object.fromEntries(['ctl', 'atl', 'restingHR', 'hrv', 'sleepSecs'].map(f => [f, last(f)]));
        writeCache('form', out);
        return out;
      } catch { return readCache().form || null; }
    }
  };
})();
