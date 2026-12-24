// Verlauf von Fitness, Ermüdung und Form, dem Diagramm in intervals.icu nachempfunden.
// Fitness und Ermüdung teilen sich eine Achse, die Form steht darunter mit eigener.
window.fitness = (() => {
  const iv = window.intervals, SPAN = 'np:form-zeitraum';
  // Zonen, Grenzen und Farben wie in intervals.icu
  const ZONES = [
    { n: 'Risiko', long: 'Hohes Risiko', c: '#c0281e', from: -45, to: -30, say: 'Viel Belastung, gönn dir Ruhe.' },
    { n: 'Optimal', long: 'Optimale Trainingszone', c: '#4bb04f', from: -30, to: -10, say: 'Du trainierst wirksam.' },
    { n: 'Grauzone', long: 'Grauzone', c: '#97939c', from: -10, to: 5, say: 'Weder Aufbau noch frisch.' },
    { n: 'Frisch', long: 'Frisch', c: '#3f97cb', from: 5, to: 20, say: 'Deine Beine sind frisch.' },
    { n: 'Übergang', long: 'Übergang', c: '#d3a526', from: 20, to: 40, say: 'Sehr ausgeruht, die Fitness sinkt langsam.' }
  ];
  const zone = f => f < -30 ? 0 : f < -10 ? 1 : f < 5 ? 2 : f < 20 ? 3 : 4;
  const span = () => +localStorage.getItem(SPAN) || 180;
  const form = (c, a) => Math.round(c) - Math.round(a);
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const day = k => { const [, m, d] = k.split('-'); return `${+d}. ${MON[m - 1]}`; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  let data = null, shown = [];

  const W = 340, L = 30, R = 82, H1 = 170, GAP = 10, H2 = 104, Y0 = H1 + GAP, H = Y0 + H2 + 24;
  let nr = 0;
  function scales() {
    const d = shown, n = d.length, v = d.flatMap(p => [p[1], p[2]]), f = d.map(p => form(p[1], p[2]));
    const lo = Math.floor(Math.min(...v) / 20) * 20, hi = Math.max(lo + 40, Math.ceil(Math.max(...v) / 20) * 20), a = Math.min(-36, ...f) - 4, b = Math.max(26, ...f) + 4;
    return { lo, hi, a, b, f, x: i => L + (W - L - R) * (n > 1 ? i / (n - 1) : 1), y1: v => 6 + (H1 - 6) * (hi - v) / (hi - lo), y2: v => Y0 + H2 * (b - v) / (b - a) };
  }
  function draw() {
    const d = shown = data.slice(-span()), n = d.length, { lo, hi, a, b, f, x, y1, y2 } = scales(), id = 'fg' + ++nr, end = W - R;
    const line = fn => 'M' + d.map((p, i) => x(i).toFixed(1) + ' ' + fn(p, i).toFixed(1)).join('L');
    const step = hi - lo > 120 ? 40 : 20, grid = [];
    for (let v = lo; v <= hi; v += step) grid.push(`<path class="gr" d="M${L} ${y1(v).toFixed(1)}H${end}"/><text x="${L - 6}" y="${(y1(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`);
    const range = ZONES.map((z, i) => [i === 0 ? a : z.from, i === 4 ? b : z.to]);
    const bands = ZONES.map((z, i) => { const t = y2(range[i][1]), h = y2(range[i][0]) - t; return `<rect fill="${z.c}" fill-opacity=".1" x="${L}" y="${t.toFixed(1)}" width="${end - L}" height="${h.toFixed(1)}"/><rect fill="${z.c}" fill-opacity=".45" x="${end + 5}" y="${t.toFixed(1)}" width="2" height="${h.toFixed(1)}"/><text class="zn n${i}" x="${end + 11}" y="${(t + h / 2 + 4).toFixed(1)}">${i ? z.n : z.long}</text>`; }).join('');
    // Die Formlinie wechselt an jeder Zonengrenze hart die Farbe
    const stops = [...ZONES.keys()].reverse().map(i => range[i].slice().reverse().map(v => `<stop offset="${((y2(v) - Y0) / H2).toFixed(4)}" stop-color="${ZONES[i].c}"/>`).join('')).join('');
    const ticks = [-30, -10, 5, 20].map(v => `<text x="${L - 6}" y="${(y2(v) + 4).toFixed(1)}" text-anchor="end">${String(v).replace('-', '−')}</text>`).join('');
    const marks = [], fit = line(p => y1(p[1])), now = y1(d[n - 1][1]).toFixed(1);
    let last = -99;
    d.forEach((p, i) => { const s = n > 60 ? p[0].endsWith('-01') : new Date(p[0]).getUTCDay() === 1; if (s && x(i) - last > 34 && x(i) < end - 6) { last = x(i); marks.push(`<text x="${last.toFixed(1)}" y="${H - 6}" text-anchor="middle">${n > 60 ? MON[p[0].slice(5, 7) - 1] : day(p[0])}</text>`); } });
    return `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="slider" aria-label="Tag im Verlauf" aria-valuemin="0" aria-valuemax="${n - 1}" aria-valuenow="${n - 1}">
      <defs><linearGradient id="${id}a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#3f97cb" stop-opacity=".26"/><stop offset="1" stop-color="#3f97cb" stop-opacity=".03"/></linearGradient>
      <linearGradient id="${id}z" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${Y0}" y2="${Y0 + H2}">${stops}</linearGradient></defs>
      ${grid.join('')}<path fill="url(#${id}a)" d="${fit}L${end} ${H1}L${L} ${H1}Z"/><path class="lv" d="M${L} ${now}H${end}"/><path class="ln fi" d="${fit}"/><path class="ln er" d="${line(p => y1(p[2]))}"/>
      ${bands}${ticks}<path class="ln fo" stroke="url(#${id}z)" d="${line((p, i) => y2(f[i]))}"/>${marks.join('')}
      <g class="cu"><path d="M0 2V${Y0 + H2}"/><circle class="c1" r="4.5"/><circle class="c2" r="4.5"/><circle class="c3" r="4.5"/></g></svg>`;
  }
  function geometry(i) {
    const s = scales(), p = shown[i];
    return { x: s.x(i), a: s.y1(p[1]), b: s.y1(p[2]), c: s.y2(s.f[i]), f: s.f[i] };
  }
  function point(el, i) {
    const svg = el.querySelector('svg');
    if (!svg || !shown.length) return;
    i = Math.max(0, Math.min(shown.length - 1, i));
    const g = geometry(i), p = shown[i], set = (s, v) => { el.querySelector(s).textContent = v; };
    svg.setAttribute('aria-valuenow', i);
    svg.setAttribute('aria-valuetext', `${day(p[0])}: Fitness ${Math.round(p[1])}, Ermüdung ${Math.round(p[2])}, Form ${sign(g.f)}, ${ZONES[zone(g.f)].long}`);
    svg.querySelector('.cu path').setAttribute('transform', `translate(${g.x} 0)`);
    [['.c1', g.a], ['.c2', g.b], ['.c3', g.c]].forEach(([s, y]) => { const c = svg.querySelector(s); c.setAttribute('cx', g.x); c.setAttribute('cy', y); });
    const z = zone(g.f);
    svg.querySelector('.c3').style.fill = ZONES[z].c;
    el.querySelector('.v3').className = 'v3 n' + z;
    set('.v1', Math.round(p[1])); set('.v2', Math.round(p[2])); set('.v3', sign(g.f));
    set('.fd', p[0] === today() ? 'Heute, ' + ZONES[z].long : day(p[0]) + ', ' + ZONES[z].long);
  }
  function html() {
    if (!data?.length) return '<p class="mute">Noch keine Werte aus intervals.icu.</p>';
    const seg = (name, list, cur) => `<div class="seg" role="group" aria-label="${name}" style="grid-template-columns:repeat(${list.length},1fr)">${list.map(([v, t]) => `<button data-fit="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
    const weeks = data.slice(-span()).filter((_, i, a) => (a.length - 1 - i) % 7 === 0).reverse();
    return `<div class="fit">${seg('Zeitraum', [[42, '6 Wo.'], [90, '3 Mon.'], [180, '6 Mon.'], [365, '1 Jahr']], span())}
      <p class="fd"></p><div class="rd"><div><b class="v1"></b><span>Fitness</span></div><div><b class="v2"></b><span>Ermüdung</span></div><div><b class="v3"></b><span>Form</span></div></div>
      ${draw()}
      <p class="mute sm"><b class="v1">Blau</b> ist deine Fitness, der Schnitt deiner Belastung über 42 Tage. <b class="v2">Violett</b> ist deine Ermüdung über 7 Tage. Form ist Fitness minus Ermüdung.</p>
      <details><summary>Werte als Tabelle</summary><table><thead><tr><th>Tag</th><th>Fitness</th><th>Ermüdung</th><th>Form</th></tr></thead><tbody>${weeks.map(p => `<tr><td>${day(p[0])}</td><td>${Math.round(p[1])}</td><td>${Math.round(p[2])}</td><td>${sign(form(p[1], p[2]))}</td></tr>`).join('')}</tbody></table></details></div>`;
  }
  const settle = () => document.querySelectorAll('.fit').forEach(el => point(el, shown.length - 1));
  const changed = () => { dispatchEvent(new Event('fitness')); settle(); };

  document.addEventListener('click', e => {
    const v = e.target.closest?.('[data-fit]')?.dataset.fit;
    if (!v) return;
    localStorage.setItem(SPAN, v);
    changed();
  });
  const at = (svg, e) => { const r = svg.getBoundingClientRect(); point(svg.closest('.fit'), Math.round(((e.clientX - r.left) / r.width * W - L) / (W - L - R) * (shown.length - 1))); };
  document.addEventListener('pointerdown', e => { const s = e.target.closest?.('.fit svg'); if (s) at(s, e); });
  document.addEventListener('pointermove', e => { const s = e.target.closest?.('.fit svg'); if (s) at(s, e); });
  document.addEventListener('keydown', e => {
    if (!e.target.matches?.('.fit svg') || !/^Arrow(Left|Right)$/.test(e.key)) return;
    e.preventDefault();
    point(e.target.closest('.fit'), +e.target.getAttribute('aria-valuenow') + (e.key === 'ArrowLeft' ? -1 : 1));
  });
  if (iv.connected()) {
    data = iv.fitnessCache();
    const pull = () => iv.fitness().then(d => { if (d) { data = d; changed(); } });
    pull();
    addEventListener('auffrischen', pull);
  }
  return { html, settle, ZONES, zone, sign, form, ready: () => !!data?.length };
})();
