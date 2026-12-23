// Wetter von heute als eine Zeile Laufschrift. Quelle: Open-Meteo, ohne Anmeldung.
// Übertragen wird nur der gewählte Ort, auf rund einen Kilometer gerundet.
window.wetter = (() => {
  const ORT = 'np:wetter-ort', CACHE = 'planer:wetter';
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const DIR = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  const sky = c => c === 0 ? 'klar' : c === 1 ? 'fast klar' : c === 2 ? 'leicht bewölkt' : c === 3 ? 'bedeckt' : c < 50 ? 'neblig' : c < 58 ? 'Nieselregen' : c === 66 || c === 67 || c < 60 ? 'gefrierender Regen' : c < 70 ? 'Regen' : c < 80 ? 'Schnee' : c < 83 ? 'Schauer' : c < 90 ? 'Schneeschauer' : 'Gewitter';
  const deg = n => String(Math.round(n) || 0).replace('-', '−') + '°', clock = s => s.slice(11, 16).replace(/^0/, '');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let failed = false, busy = false;

  // Symbole als Punktbilder, neun mal neun, passend zur Schrift
  const PIX = {
    sonne: '....#....|.#.....#.|...###...|..#####..|#.#####.#|..#####..|...###...|.#.....#.|....#....',
    mond: '...###...|..##.....|.##......|.##......|.##......|.###....#|..######.|...####..|.........',
    heiter: '.....#...|..#...#..|....#....|...###..#|..##.##..|.#....##.|#......##|#.......#|.#######.',
    wolke: '.........|...###...|..#...#..|.#.....#.|#......##|#.......#|#.......#|.#######.|.........',
    regen: '...###...|..#...##.|.#......#|#.......#|.#######.|.........|..#..#..#|.#..#..#.|.........',
    schnee: '....#....|.#..#..#.|..#.#.#..|...###...|#########|...###...|..#.#.#..|.#..#..#.|....#....',
    gewitter: '...###...|..#...##.|.#......#|#.......#|.#######.|....##...|...##....|....##...|...#.....',
    nebel: '.........|.######..|.........|..#######|.........|#######..|.........|..######.|.........',
    auf: '....#....|...###...|..#.#.#..|....#....|.........|...###...|..#####..|.#######.|#########',
    unter: '....#....|..#.#.#..|...###...|....#....|.........|...###...|..#####..|.#######.|#########',
    pfeil: '....#....|...###...|..#.#.#..|.#..#..#.|....#....|....#....|....#....|....#....|....#....'
  };
  const pic = (n, turn) => `<svg viewBox="0 0 9 9"${turn ? ` style="rotate:${turn}deg"` : ''}>${PIX[n].split('|').flatMap((r, y) => [...r].map((c, x) => c === '#' ? `<circle cx="${x + .5}" cy="${y + .5}" r=".43"/>` : '')).join('')}</svg>`;
  const skyPic = (c, night) => c < 2 ? night ? 'mond' : 'sonne' : c === 2 ? night ? 'wolke' : 'heiter' : c === 3 ? 'wolke' : c < 50 ? 'nebel' : c < 70 || c >= 80 && c < 83 ? 'regen' : c < 90 ? 'schnee' : 'gewitter';

  // Wann es heute nass wird, ab der laufenden Stunde
  function rain({ hourly: h, current: c }) {
    const now = +c.time.slice(11, 13), wet = [], snow = [];
    h.time.forEach((t, i) => {
      const n = +t.slice(11, 13);
      if (t.slice(0, 10) !== c.time.slice(0, 10) || n < now) return;
      if (h.precipitation_probability[i] >= 50 && h.precipitation[i] >= .1) { wet.push(n); if (h.weather_code[i] >= 71 && h.weather_code[i] <= 77 || h.weather_code[i] === 85 || h.weather_code[i] === 86) snow.push(n); }
    });
    if (!wet.length) return c.weather_code >= 51 ? '' : 'Es bleibt trocken';
    const what = snow.length > wet.length / 2 ? 'Schnee' : 'Regen';
    let end = wet[0];
    while (wet.includes(end + 1)) end++;
    return wet[0] === now ? end >= 23 ? `${what} bis in die Nacht` : `${what} bis ${end + 1} Uhr` : `${what} ab ${wet[0]} Uhr`;
  }
  // Nur Werte von heute und höchstens drei Stunden alt
  function data() {
    const o = read(ORT), w = read(CACHE);
    return o && w && w.ort === o.n && w.day === today() && Date.now() - w.at <= 3 * 36e5 ? { o, d: w.d } : null;
  }
  // Kurzfassung mit Symbolen. Der Pfeil zeigt, wohin der Wind weht.
  function short() {
    const { o, d: w } = data(), c = w.current, d = w.daily, wet = rain(w), dir = Math.round(c.wind_direction_10m / 45) % 8, night = c.time < d.sunrise[0] || c.time > d.sunset[0];
    return [esc(o.n), `${pic(skyPic(c.weather_code, night))} ${deg(c.temperature_2m)}`, `${deg(d.temperature_2m_min[0])} bis ${deg(d.temperature_2m_max[0])}`,
      /^(Regen|Schnee)/.test(wet) ? wet.replace(/^(\S+) /, (_, a) => pic(a.toLowerCase()) + ' ') : wet && 'trocken',
      c.wind_speed_10m < 2 ? 'windstill' : `${pic('pfeil', (dir * 45 + 180) % 360)} ${['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][dir]} ${Math.round(c.wind_speed_10m)} km/h`,
      `${pic('auf')} ${clock(d.sunrise[0])}`, `${pic('unter')} ${clock(d.sunset[0])}`].filter(Boolean).map(x => `<b>${x}</b>`).join('');
  }
  function text() {
    const x = data();
    if (!x) return '';
    const { o, d: { current: c, daily: d } } = x, w = x;
    return [`${o.n}: jetzt ${deg(c.temperature_2m)}, ${sky(c.weather_code)}`, `heute ${deg(d.temperature_2m_min[0])} bis ${deg(d.temperature_2m_max[0])}`, rain(w.d),
      c.wind_speed_10m < 2 ? 'Windstill' : `Wind aus ${DIR[Math.round(c.wind_direction_10m / 45) % 8]}, ${Math.round(c.wind_speed_10m)} km/h`,
      `Sonne ${clock(d.sunrise[0])} bis ${clock(d.sunset[0])}`].filter(Boolean).join(' · ');
  }
  function html() {
    if (!read(ORT)) return '<button class="lk" data-go="jahr">Ort fürs Wetter eingeben</button>';
    const t = text();
    if (!t) return failed ? '<p>Wetter gerade nicht verfügbar</p>' : '';
    const k = short();
    return `<button class="lauf" aria-label="Wetter: ${esc(t)}" aria-pressed="false"><span aria-hidden="true"><i>${k}</i><i>${k}</i></span><em aria-hidden="true">${esc(t)}</em></button>`;
  }
  const tell = () => dispatchEvent(new Event('wetter'));

  async function get(url) {
    const r = await fetch(url, { signal: AbortSignal.timeout(12000), referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }
  async function load(force) {
    const o = read(ORT), w = read(CACHE);
    if (!o || busy || !force && w?.ort === o.n && w.day === today() && Date.now() - w.at < 30 * 60e3) return;
    busy = true;
    try {
      const d = await get(`https://api.open-meteo.com/v1/forecast?latitude=${o.lat}&longitude=${o.lon}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&hourly=precipitation_probability,precipitation,weather_code&daily=temperature_2m_max,temperature_2m_min,sunrise,sunset&timezone=auto&forecast_days=1`);
      if (!d.current?.time || !d.hourly?.time || !d.daily?.sunrise) throw new Error('Format');
      localStorage.setItem(CACHE, JSON.stringify({ ort: o.n, day: today(), at: Date.now(), d }));
      failed = false;
    } catch { failed = true; }
    busy = false;
    tell();
  }

  function settings(box) {
    const el = document.createElement('div');
    el.className = 'conn';
    const fill = msg => {
      const o = read(ORT);
      el.innerHTML = `<div class="hd"><h3>Wetter</h3><small id="wxState" role="status">${esc(msg || o?.n || 'Kein Ort')}</small></div><p class="mute">Zeigt das Wetter von heute als Laufschrift auf der Startseite. Der Ort geht an Open-Meteo.</p>
        <form class="in" id="wxForm"><input id="wxIn" autocomplete="off" enterkeyhint="done" placeholder="${o ? 'Anderer Ort' : 'Dein Ort'}" aria-label="Ort für das Wetter"><button class="add">Speichern</button></form>`;
    };
    fill();
    el.addEventListener('submit', async e => {
      e.preventDefault();
      const q = el.querySelector('#wxIn').value.trim(), state = el.querySelector('#wxState');
      if (!q) return;
      state.textContent = 'Suche …';
      try {
        const r = (await get(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1&language=de`)).results?.[0];
        if (!r) { state.textContent = 'Ort nicht gefunden'; return; }
        localStorage.setItem(ORT, JSON.stringify({ n: r.name, lat: r.latitude.toFixed(2), lon: r.longitude.toFixed(2) }));
        fill([r.name, r.admin1 !== r.name && r.admin1, r.country].filter(Boolean).join(', '));
        load(true);
      } catch { state.textContent = 'Keine Verbindung, bitte erneut versuchen'; }
    });
    box.append(el);
  }

  // Antippen hält die Zeile an und zeigt alles in Worten
  document.addEventListener('click', e => { const b = e.target.closest?.('.lauf'); if (b) b.setAttribute('aria-pressed', b.getAttribute('aria-pressed') !== 'true'); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') load(); });
  setInterval(() => { if (document.visibilityState === 'visible') load(); }, 10 * 60e3);
  load();
  return { html, settings, text };
})();
