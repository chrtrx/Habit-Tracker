// Verlauf von Fitness, Ermüdung und Form aus intervals.icu.
// Fitness und Ermüdung teilen sich eine Achse, die Form steht darunter mit eigener.
window.fitness = (() => {
  const iv = window.intervals, MODE = 'np:form-prozent', SPAN = 'np:form-zeitraum';
  // Zonen wie in intervals.icu, sie gelten für den absoluten Wert und für Prozent
  const ZONES = [
    { n: 'Risiko', from: -45, to: -30, say: 'Viel Belastung, gönn dir Ruhe.' },
    { n: 'Optimal', from: -30, to: -10, say: 'Du trainierst wirksam.' },
    { n: 'Grauzone', from: -10, to: 5, say: 'Weder Aufbau noch frisch.' },
    { n: 'Frisch', from: 5, to: 20, say: 'Deine Beine sind frisch.' },
    { n: 'Übergang', from: 20, to: 40, say: 'Sehr ausgeruht, die Fitness sinkt langsam.' }
  ];
  const zone = f => f < -30 ? 0 : f < -10 ? 1 : f < 5 ? 2 : f < 20 ? 3 : 4;
  const pct = () => localStorage.getItem(MODE) === '1', span = () => +localStorage.getItem(SPAN) || 90;
  const form = (c, a) => Math.round(pct() ? c ? (c - a) / c * 100 : 0 : c - a);
  const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n) + (pct() ? ' %' : '');
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];
  const day = k => { const [, m, d] = k.split('-'); return `${+d}. ${MON[m - 1]}`; };
  let data = null, shown = [];

  const W = 340, L = 30, R = 62, H1 = 120, GAP = 30, H2 = 110, H = H1 + GAP + H2 + 24;
  function draw() {
    const d = shown = data.slice(-span()), n = d.length, x = i => L + (W - L - R) * (n > 1 ? i / (n - 1) : 1);
    const top = Math.max(20, Math.ceil(Math.max(...d.flatMap(p => [p[1], p[2]])) / 20) * 20), y1 = v => 6 + (H1 - 6) * (1 - v / top);
    const f = d.map(p => form(p[1], p[2])), lo = Math.min(-35, ...f) - 3, hi = Math.max(25, ...f) + 3, y0 = H1 + GAP, y2 = v => y0 + H2 * (hi - v) / (hi - lo);
    const line = fn => 'M' + d.map((p, i) => x(i).toFixed(1) + ' ' + fn(p, i).toFixed(1)).join('L');
    const grid = [0, top / 2, top].map(v => `<path class="gr" d="M${L} ${y1(v).toFixed(1)}H${W - R}"/><text x="${L - 6}" y="${y1(v) + 4}" text-anchor="end">${v}</text>`).join('');
    const bands = ZONES.map((z, i) => { const a = i === 0 ? lo : z.from, b = i === 4 ? hi : z.to, t = y2(b), h = y2(a) - t; return `<rect class="z${i}" x="${L}" y="${t.toFixed(1)}" width="${W - L - R}" height="${h.toFixed(1)}"/>${h > 13 ? `<text class="zn" x="${W - R + 7}" y="${(t + h / 2 + 4).toFixed(1)}">${z.n}</text>` : ''}`; }).join('');
    const ticks = [-30, -10, 5, 20].map(v => `<text x="${L - 6}" y="${(y2(v) + 4).toFixed(1)}" text-anchor="end">${String(v).replace('-', '−')}</text>`).join('');
    const marks = [];
    let last = -99;
    d.forEach((p, i) => { const s = n > 60 ? p[0].endsWith('-01') : new Date(p[0]).getUTCDay() === 1; if (s && x(i) - last > 44 && x(i) < W - R + 4) { last = x(i); marks.push(`<text x="${last.toFixed(1)}" y="${H - 6}" text-anchor="middle">${n > 60 ? MON[p[0].slice(5, 7) - 1] : day(p[0])}</text>`); } });
    return `<svg viewBox="0 0 ${W} ${H}" tabindex="0" role="slider" aria-label="Tag im Verlauf" aria-valuemin="0" aria-valuemax="${n - 1}" aria-valuenow="${n - 1}">
      ${grid}<path class="ln fi" d="${line(p => y1(p[1]))}"/><path class="ln er" d="${line(p => y1(p[2]))}"/>
      ${bands}${ticks}<path class="ln fo" d="${line((p, i) => y2(f[i]))}"/>${marks.join('')}
      <g class="cu"><path d="M0 2V${H1 + GAP + H2}"/><circle class="c1" r="5"/><circle class="c2" r="5"/><circle class="c3" r="5"/></g></svg>`;
  }
  function geometry(i) {
    const d = shown, n = d.length, f = d.map(p => form(p[1], p[2])), top = Math.max(20, Math.ceil(Math.max(...d.flatMap(p => [p[1], p[2]])) / 20) * 20), lo = Math.min(-35, ...f) - 3, hi = Math.max(25, ...f) + 3;
    return { x: L + (W - L - R) * (n > 1 ? i / (n - 1) : 1), a: 6 + (H1 - 6) * (1 - d[i][1] / top), b: 6 + (H1 - 6) * (1 - d[i][2] / top), c: H1 + GAP + H2 * (hi - f[i]) / (hi - lo), f: f[i] };
  }
  function point(el, i) {
    const svg = el.querySelector('svg');
    if (!svg || !shown.length) return;
    i = Math.max(0, Math.min(shown.length - 1, i));
    const g = geometry(i), p = shown[i], set = (s, v) => { el.querySelector(s).textContent = v; };
    svg.setAttribute('aria-valuenow', i);
    svg.setAttribute('aria-valuetext', `${day(p[0])}: Fitness ${Math.round(p[1])}, Ermüdung ${Math.round(p[2])}, Form ${sign(g.f)}, ${ZONES[zone(g.f)].n}`);
    svg.querySelector('.cu path').setAttribute('transform', `translate(${g.x} 0)`);
    [['.c1', g.a], ['.c2', g.b], ['.c3', g.c]].forEach(([s, y]) => { const c = svg.querySelector(s); c.setAttribute('cx', g.x); c.setAttribute('cy', y); });
    set('.v1', Math.round(p[1])); set('.v2', Math.round(p[2])); set('.v3', sign(g.f));
    set('.fd', i === shown.length - 1 ? 'Heute, ' + ZONES[zone(g.f)].n : day(p[0]) + ', ' + ZONES[zone(g.f)].n);
  }
  function html() {
    if (!data?.length) return '<p class="mute">Noch keine Werte aus intervals.icu.</p>';
    const seg = (name, list, cur) => `<div class="seg" role="group" aria-label="${name}" style="grid-template-columns:repeat(${list.length},1fr)">${list.map(([v, t]) => `<button data-fit="${v}" aria-pressed="${String(v) === String(cur)}">${t}</button>`).join('')}</div>`;
    const weeks = data.slice(-span()).filter((_, i, a) => (a.length - 1 - i) % 7 === 0).reverse();
    return `<div class="fit">${seg('Zeitraum', [[42, '6 Wochen'], [90, '3 Monate'], [365, '1 Jahr']], span())}
      <p class="fd"></p><div class="rd"><div><i class="fi"></i><b class="v1"></b><span>Fitness</span></div><div><i class="er"></i><b class="v2"></b><span>Ermüdung</span></div><div><i class="fo"></i><b class="v3"></b><span>Form</span></div></div>
      ${draw()}${seg('Form anzeigen', [['abs', 'Form absolut'], ['pct', 'Form in Prozent']], pct() ? 'pct' : 'abs')}
      <p class="mute sm">Form = Fitness minus Ermüdung${pct() ? ', geteilt durch Fitness' : ''}. Alle Werte kommen aus intervals.icu.</p>
      <details><summary>Werte als Tabelle</summary><table><thead><tr><th>Tag</th><th>Fitness</th><th>Ermüdung</th><th>Form</th></tr></thead><tbody>${weeks.map(p => `<tr><td>${day(p[0])}</td><td>${Math.round(p[1])}</td><td>${Math.round(p[2])}</td><td>${sign(form(p[1], p[2]))}</td></tr>`).join('')}</tbody></table></details></div>`;
  }
  const settle = () => document.querySelectorAll('.fit').forEach(el => point(el, shown.length - 1));
  const changed = () => { dispatchEvent(new Event('fitness')); settle(); };

  document.addEventListener('click', e => {
    const v = e.target.closest?.('[data-fit]')?.dataset.fit;
    if (!v) return;
    if (v === 'abs' || v === 'pct') localStorage.setItem(MODE, v === 'pct' ? '1' : '0');
    else localStorage.setItem(SPAN, v);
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
    iv.fitness().then(d => { if (d) { data = d; changed(); } });
  }
  return { html, settle, ZONES, zone, sign, form, ready: () => !!data?.length };
})();
