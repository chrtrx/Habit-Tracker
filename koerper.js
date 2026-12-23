// Schlaf, HRV und Ruhepuls als Verlauf, Werte aus intervals.icu.
// Schlafphasen gibt es dort nur als eigene Felder, sie werden am Namen erkannt.
(() => {
  const iv = window.intervals, $ = id => document.getElementById(id);
  if (!iv.connected()) return;
  const WHAT = 'np:koerper-wert', SPAN = 'np:koerper-zeitraum';
  const MON = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'], WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
  // Reihenfolge im Balken von unten nach oben
  const PHASE = [['Tief', 'p0'], ['REM', 'p1'], ['Leicht', 'p2'], ['Wach', 'p3']];
  const hm = s => { const m = Math.round(s / 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const KIND = {
    s: { name: 'Schlaf', unit: 'h', fmt: hm },
    h: { name: 'HRV', unit: 'ms', fmt: v => String(Math.round(v)), note: 'Höher als üblich spricht meist für gute Erholung, deutlich niedriger für Belastung, Stress oder einen Infekt.' },
    r: { name: 'Ruhepuls', unit: 'bpm', fmt: v => String(Math.round(v)), note: 'Einige Schläge über deinem üblichen Bereich können auf Ermüdung oder einen Infekt hindeuten.' }
  };
  let rows = iv.vitalCache() || [], at = -1;
  const what = () => { const w = localStorage.getItem(WHAT)?.replace(/"/g, ''); return KIND[w] ? w : 's'; };
  const span = () => +localStorage.getItem(SPAN) || 30;
  const date = k => new Date(+k.slice(0, 4), k.slice(5, 7) - 1, +k.slice(8));
  const label = k => { const d = date(k); return `${WD[d.getDay()]} ${d.getDate()}. ${MON[d.getMonth()]}`; };
  const mean = l => l.length ? l.reduce((a, b) => a + b, 0) / l.length : null;
  const vals = (l, k) => l.map(x => x[k]).filter(v => v != null);
  const last = k => rows.findLast(x => x[k] != null);

  const card = document.createElement('section');
  card.className = 'card';
  card.id = 'cVital';
  $('cBody').before(card);

  const W = 340, L = 34, H = 176, B = 22, T = 8;
  // Lückenlose Tage des Zeitraums, auch wenn einzelne Werte fehlen
  function days() {
    const by = Object.fromEntries(rows.map(x => [x.d, x])), end = new Date(), out = [];
    for (let i = span() - 1; i >= 0; i--) { const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; out.push(by[k] || { d: k }); }
    return out;
  }
  function chart(list, k) {
    const n = list.length, v = vals(list, k), step = (W - L) / n, x = i => L + step * (i + .5), sleep = k === 's';
    const before = rows.filter(r => r.d < list.at(-1).d && r[k] != null).slice(-60).map(r => r[k]), m = mean(before), sd = before.length > 13 ? Math.sqrt(mean(before.map(b => (b - m) ** 2))) : 0;
    let lo, hi, grid;
    if (sleep) { const top = list.map(r => r.p ? Math.max(r.s || 0, r.p.reduce((a, b) => a + (b || 0), 0)) : r.s || 0); lo = 0; hi = Math.max(8, Math.ceil(Math.max(...top) / 7200) * 2) * 3600; grid = []; for (let h = 0; h <= hi; h += 14400) grid.push(h); }
    else { const all = sd ? [...v, m - sd, m + sd] : v, size = Math.max(...all) - Math.min(...all), g = size > 60 ? 20 : size > 24 ? 10 : 5; lo = Math.floor(Math.min(...all) / g) * g; hi = Math.max(lo + 2 * g, Math.ceil(Math.max(...all) / g) * g); grid = []; for (let y = lo; y <= hi; y += g) grid.push(y); }
    const y = q => T + (H - T) * (hi - q) / (hi - lo);
    const lines = grid.map(g => `<path class="gr" d="M${L} ${y(g).toFixed(1)}H${W}"/><text x="${L - 6}" y="${(y(g) + 4).toFixed(1)}" text-anchor="end">${sleep ? g / 3600 + (g ? ' h' : '') : g}</text>`).join('');
    let marks = '', prev = -99;
    list.forEach((r, i) => { const d = date(r.d), on = n <= 7 || (n <= 31 ? d.getDay() === 1 : d.getDate() === 1 || d.getDate() === 15); if (on && x(i) - prev > 38 && x(i) < W - (n <= 7 ? 0 : 14)) { prev = x(i); marks += `<text x="${x(i).toFixed(1)}" y="${H + 17}" text-anchor="middle">${n <= 7 ? WD[d.getDay()] : `${d.getDate()}. ${MON[d.getMonth()]}`}</text>`; } });
    let body = '';
    if (sleep) {
      const w = Math.min(24, step - (n > 60 ? 1 : 2)), avg = mean(v);
      list.forEach((r, i) => {
        const X = (x(i) - w / 2).toFixed(1), R = Math.min(4, w / 2);
        if (r.p) { let sum = 0; const parts = r.p.map((q, j) => [q || 0, j]).filter(q => q[0] > 0); parts.forEach(([q, j], c) => { const a = y(sum), z = y(sum += q), end = c === parts.length - 1, h = Math.max(.5, a - z - (end ? 0 : n > 60 ? 1 : 2)); body += `<path class="p${j}" d="${bar(+X, a - h, w, h, end ? R : 0)}"/>`; }); }
        else if (r.s) body += `<path class="p" d="${bar(+X, y(r.s), w, H - y(r.s), R)}"/>`;
      });
      if (avg) body += `<path class="av" d="M${L} ${y(avg).toFixed(1)}H${W}"/>`;
    } else {
      if (sd) body += `<rect class="ok" x="${L}" width="${W - L}" y="${y(m + sd).toFixed(1)}" height="${(y(m - sd) - y(m + sd)).toFixed(1)}"/>`;
      list.forEach((r, i) => { if (r[k] != null) body += `<circle class="dt" cx="${x(i).toFixed(1)}" cy="${y(r[k]).toFixed(1)}" r="${n > 31 ? 2 : 3.5}"/>`; });
      // Schnitt der letzten sieben Tage glättet einzelne Ausreißer
      const all = Object.fromEntries(rows.map(r => [r.d, r[k]])), pts = list.map((r, i) => { const d = date(r.d), s = []; for (let j = 0; j < 7; j++) { const q = new Date(d.getFullYear(), d.getMonth(), d.getDate() - j), z = all[`${q.getFullYear()}-${String(q.getMonth() + 1).padStart(2, '0')}-${String(q.getDate()).padStart(2, '0')}`]; if (z != null) s.push(z); } return s.length > 2 ? `${x(i).toFixed(1)} ${y(mean(s)).toFixed(1)}` : null; }).filter(Boolean);
      if (pts.length > 1) body += `<path class="ma" d="M${pts.join('L')}"/>`;
    }
    return `<svg viewBox="0 0 ${W} ${H + B}" tabindex="0" role="slider" aria-label="Tag im Verlauf" aria-valuemin="0" aria-valuemax="${n - 1}">${lines}${body}${marks}<path class="cu" d="M0 ${T}V${H}"/></svg>`;
  }
  const bar = (x, y, w, h, r) => `M${x.toFixed(1)} ${(y + h).toFixed(1)}V${(y + r).toFixed(1)}q0 ${-r} ${r} ${-r}h${(w - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${(y + h).toFixed(1)}Z`;
  const seg = (attr, list, cur) => `<div class="seg" style="grid-template-columns:repeat(${list.length},1fr)" role="group">${list.map(([v, t]) => `<button data-${attr}="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;

  function point(i) {
    const list = days(), k = what(), K = KIND[k], svg = card.querySelector('svg');
    if (!svg) return;
    at = i = Math.max(0, Math.min(list.length - 1, i));
    const r = list[i], v = r[k];
    svg.querySelector('.cu').setAttribute('transform', `translate(${(L + (W - L) / list.length * (i + .5)).toFixed(1)} 0)`);
    const text = v == null ? 'kein Wert' : `${K.fmt(v)} ${K.unit}`;
    svg.setAttribute('aria-valuenow', i);
    svg.setAttribute('aria-valuetext', `${label(r.d)}: ${text}`);
    card.querySelector('.vd').innerHTML = `<span>${label(r.d)}</span><b>${text}</b>`;
    const all = r.p?.reduce((a, b) => a + (b || 0), 0);
    card.querySelectorAll('.lg b').forEach((b, j) => { const q = r.p?.[j]; b.textContent = q ? `${hm(q)} h` : '–'; b.nextElementSibling.textContent = q && all ? Math.round(q / all * 100) + ' %' : ''; });
  }
  function draw() {
    const have = Object.keys(KIND).filter(last);
    card.hidden = !have.length;
    if (!have.length) return;
    let k = what();
    if (!have.includes(k)) localStorage.setItem(WHAT, JSON.stringify(k = have[0]));
    const K = KIND[k], list = days(), v = vals(list, k), phases = k === 's' && list.some(r => r.p), avg = mean(v);
    const old = mean(vals(rows.filter(r => r.d < list[0].d).slice(-list.length), k)), diff = avg != null && old != null ? avg - old : null;
    const more = diff == null ? '' : k === 's' ? (Math.abs(diff) < 300 ? ', wie im Zeitraum davor' : `, ${Math.round(Math.abs(diff) / 60)} min ${diff > 0 ? 'mehr' : 'weniger'} als im Zeitraum davor`) : Math.abs(diff) < .5 ? ', wie im Zeitraum davor' : `, ${Math.round(Math.abs(diff))} ${diff > 0 ? 'höher' : 'niedriger'} als im Zeitraum davor`;
    card.innerHTML = `<div class="hd"><h2>Schlaf und Erholung</h2></div>
      <div class="vt">${Object.entries(KIND).map(([id, x]) => { const l = last(id); return l ? `<button data-what="${id}" aria-pressed="${id === k}"><span>${x.name}</span><b>${x.fmt(l[id])}</b><small>${x.unit}</small></button>` : ''; }).join('')}</div>
      ${seg('days', [[7, '7 Tage'], [30, '30 Tage'], [90, '90 Tage']], span())}
      ${v.length ? `<p class="vd" aria-live="polite"></p>${chart(list, k)}
      ${phases ? `<ul class="lg">${PHASE.map(([n, c]) => `<li><i class="${c}"></i>${n}<b></b><small></small></li>`).join('')}</ul>` : ''}
      <p class="mute sm">Im Schnitt ${K.fmt(avg)} ${K.unit}${more}.${k === 's' ? '' : ` Linie: Schnitt über 7 Tage. Graues Feld: dein üblicher Bereich. ${K.note}`}</p>
      ${phases ? `<p class="mute sm">Schlafphasen sind Schätzungen deiner Uhr. Aussagekräftig ist der Verlauf, nicht die einzelne Nacht.</p>` : ''}
      ${k === 's' && !rows.some(r => r.p) ? `<details><summary>Warum fehlen REM und die anderen Phasen?</summary><p class="mute sm">intervals.icu kennt von sich aus nur die Schlafdauer. REM, Tief- und Leichtschlaf gehen dort über eigene Felder: in intervals.icu bei den Wellness-Werten die Felder „Deep Sleep“, „REM Sleep“ und „Light Sleep“ hinzufügen und von einer App füllen lassen, die sie aus Apple Health überträgt. Sobald Werte ankommen, erscheinen die Phasen hier von selbst.</p></details>` : ''}
      <details><summary>Werte als Tabelle</summary><table><thead><tr><th>Tag</th><th>${K.name}</th>${phases ? PHASE.map(p => `<th>${p[0]}</th>`).join('') : ''}</tr></thead><tbody>${list.filter(r => r[k] != null).reverse().slice(0, 30).map(r => `<tr><td>${label(r.d)}</td><td>${K.fmt(r[k])}</td>${phases ? PHASE.map((_, j) => `<td>${r.p?.[j] ? hm(r.p[j]) : '–'}</td>`).join('') : ''}</tr>`).join('')}</tbody></table></details>` : '<p class="mute">In diesem Zeitraum gibt es keine Werte.</p>'}`;
    point(list.findLastIndex(r => r[k] != null));
  }
  card.addEventListener('click', e => {
    const d = e.target.closest('button')?.dataset;
    if (d?.what) localStorage.setItem(WHAT, JSON.stringify(d.what));
    else if (d?.days) localStorage.setItem(SPAN, d.days);
    else return;
    draw();
  });
  const touch = e => { const s = e.target.closest?.('svg'); if (!s) return; const r = s.getBoundingClientRect(); point(Math.floor(((e.clientX - r.left) / r.width * W - L) / ((W - L) / span()))); };
  card.addEventListener('pointerdown', touch);
  card.addEventListener('pointermove', touch);
  card.addEventListener('keydown', e => { if (e.target.matches('svg') && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); point(at + (e.key === 'ArrowLeft' ? -1 : 1)); } });
  addEventListener('vital', () => { rows = iv.vitalCache() || rows; draw(); });
  draw();
  window.app.show(window.app.tab(), true);
})();
