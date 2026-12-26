// Wetter von heute als eine Zeile Laufschrift. Messwerte und Vorhersage vom Deutschen
// Wetterdienst über Bright Sky, ohne Anmeldung. Open-Meteo sucht nur den Ort.
// Übertragen wird nur der gewählte Ort, auf rund einen Kilometer gerundet.
window.wetter = (() => {
  const ORT = 'np:wetter-ort', CACHE = 'planer:wetter-dwd';
  const read = k => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  const DIR = ['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'];
  // Himmel nach den Symbolnamen des Dienstes: [Wort, Symbol am Tag, Symbol in der Nacht]
  const SKY = { clear: ['klar', 'sonne', 'mond'], 'partly-cloudy': ['leicht bewölkt', 'heiter', 'wolke'], cloudy: ['bedeckt', 'wolke'], wind: ['windig', 'wolke'], fog: ['neblig', 'nebel'], rain: ['Regen', 'regen'], sleet: ['Schneeregen', 'schnee'], snow: ['Schnee', 'schnee'], hail: ['Hagel', 'regen'], thunderstorm: ['Gewitter', 'gewitter'] };
  const deg = n => String(Math.round(n) || 0).replace('-', '−') + '°', clock = ms => { const d = new Date(ms); return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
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


  // Sonnenauf- und -untergang für heute, auf etwa eine Minute genau
  function sun(lat, lon) {
    const R = Math.PI / 180, noon = new Date(); noon.setHours(12, 0, 0, 0);
    const J = Math.round(noon / 864e5 - 10957.5 + lon / 360) - lon / 360, M = (357.5291 + .98560028 * J) * R;
    const L = M + (1.9148 * Math.sin(M) + .02 * Math.sin(2 * M) + .0003 * Math.sin(3 * M) + 282.9372) * R;
    const top = J + .0053 * Math.sin(M) - .0069 * Math.sin(2 * L), dec = Math.asin(Math.sin(L) * Math.sin(23.44 * R));
    const c = (Math.sin(-.833 * R) - Math.sin(lat * R) * Math.sin(dec)) / (Math.cos(lat * R) * Math.cos(dec));
    if (Math.abs(c) > 1) return null; // Polartag oder Polarnacht
    const half = Math.acos(c) / R / 360, ms = j => (j + 10957.5) * 864e5;
    return [ms(top - half), ms(top + half)];
  }
  // Wann es heute nass wird, ab der laufenden Stunde. Je Stunde: [Beginn, mm, Wahrscheinlichkeit, Schnee]
  function rain(w) {
    const now = new Date().getHours(), rest = w.hours.filter(h => h[0] >= now), wet = rest.filter(h => h[1] >= .1 && (h[2] == null || h[2] >= 50)), at = wet.map(h => h[0]);
    if (!wet.length) return w.wet ? '' : rest.some(h => h[2] >= 30) ? 'Regen möglich' : 'Es bleibt trocken';
    const what = wet.filter(h => h[3]).length > wet.length / 2 ? 'Schnee' : 'Regen';
    let end = at[0];
    while (at.includes(end + 1)) end++;
    return at[0] === now || w.wet && at[0] === now + 1 ? end >= 23 ? `${what} bis in die Nacht` : `${what} bis ${end + 1} Uhr` : `${what} ab ${at[0]} Uhr`;
  }
  // Nur Werte von heute und höchstens drei Stunden alt
  function data() {
    const o = read(ORT), w = read(CACHE);
    return o && w && w.ort === o.n && w.day === today() && Date.now() - w.at <= 3 * 36e5 ? { o, d: w.d } : null;
  }
  // Kurzfassung mit Symbolen. Der Pfeil zeigt, wohin der Wind weht.
  function short() {
    const { o, d: w } = data(), wet = rain(w), dir = Math.round(w.dir / 45) % 8, night = w.sun && (Date.now() < w.sun[0] || Date.now() > w.sun[1]), k = SKY[w.sky];
    return [esc(o.n), `${k ? pic(night && k[2] || k[1]) + ' ' : ''}${deg(w.t)}`, `${deg(w.lo)} bis ${deg(w.hi)}`,
      /^(Regen|Schnee)/.test(wet) ? wet.replace(/^(\S+) /, (_, a) => pic(a.toLowerCase()) + ' ') : wet && 'trocken',
      w.wind == null ? '' : w.wind < 2 ? 'windstill' : `${pic('pfeil', (dir * 45 + 180) % 360)} ${['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'][dir]} ${Math.round(w.wind)} km/h`,
      w.sun && `${pic('auf')} ${clock(w.sun[0])}`, w.sun && `${pic('unter')} ${clock(w.sun[1])}`].filter(Boolean).map(x => `<b>${x}</b>`).join('');
  }
  function text() {
    const x = data();
    if (!x) return '';
    const { o, d: w } = x, k = SKY[w.sky];
    return [`${o.n}: ${clock(w.time)} Uhr ${deg(w.t)}${k ? ', ' + k[0] : ''}`, `heute ${deg(w.lo)} bis ${deg(w.hi)}`, rain(w),
      w.wind == null ? '' : w.wind < 2 ? 'Windstill' : `Wind aus ${DIR[Math.round(w.dir / 45) % 8]}, ${Math.round(w.wind)} km/h`,
      w.sun && `Sonne ${clock(w.sun[0])} bis ${clock(w.sun[1])}`].filter(Boolean).join(' · ');
  }
  function html() {
    if (!read(ORT)) return '<button class="lk" data-go="einst" data-auf="Wetter">Ort fürs Wetter eingeben</button>';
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
    if (!o || busy || !force && w && w.ort === o.n && w.day === today() && Date.now() - w.at < 15 * 60e3) return;
    busy = true;
    try {
      const at = `lat=${o.lat}&lon=${o.lon}`, a = new Date(), b = new Date(); a.setHours(0, 0, 0, 0); b.setHours(24, 0, 0, 0);
      const [now, all] = await Promise.all([get('https://api.brightsky.dev/current_weather?' + at).catch(() => null), get(`https://api.brightsky.dev/weather?${at}&date=${a.toISOString()}&last_date=${b.toISOString()}`)]);
      const list = all.weather.filter(h => h.temperature != null), hour = h => new Date(h.timestamp), past = list.filter(h => hour(h) <= Date.now());
      if (!list.length) throw new Error('leer');
      // Messwert der nächsten Station, im Ausland der letzte Stundenwert
      const m = now?.weather?.temperature != null ? now.weather : past.at(-1) || list[0], same = past.at(-1) || m, temps = list.filter(h => hour(h) < b).map(h => h.temperature).concat(m.temperature);
      const cold = h => ['snow', 'sleet'].includes(h.condition), wet = (m.precipitation_10 ?? m.precipitation) > 0;
      const w = {
        time: +hour(m), t: m.temperature, wind: m.wind_speed_10 ?? m.wind_speed ?? same.wind_speed ?? null, dir: m.wind_direction_10 ?? m.wind_direction ?? same.wind_direction ?? 0,
        wet, sky: wet && m.icon !== 'thunderstorm' ? cold(m) ? 'snow' : 'rain' : String(m.icon || same.icon || '').replace(/-(day|night)$/, ''),
        lo: Math.min(...temps), hi: Math.max(...temps), sun: sun(+o.lat, +o.lon),
        // Niederschlag steht beim Dienst am Ende der Stunde, in der er fällt
        hours: list.filter(h => hour(h) > a).map(h => [new Date(hour(h) - 36e5).getHours(), h.precipitation, h.precipitation_probability, cold(h) ? 1 : 0])
      };
      localStorage.removeItem('planer:wetter');
      localStorage.setItem(CACHE, JSON.stringify({ ort: o.n, day: today(), at: Date.now(), d: w }));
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
      el.innerHTML = `<div class="hd"><h3>Wetter</h3><small id="wxState" role="status">${esc(msg || o?.n || 'Kein Ort')}</small></div><p class="mute">Zeigt das Wetter von heute als Laufschrift auf der Startseite. Daten: Deutscher Wetterdienst über Bright Sky. Die Ortssuche läuft über Open-Meteo.</p>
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
  return { html, settings, text, sun };
})();
