// Bereitschaft: ein Wert von 0 bis 100 aus HRV mit Ruhepuls, Schlaf und Trainingsform, dazu je ein kurzer Satz.
// Verglichen wird immer mit den eigenen letzten 60 Tagen, nie mit anderen Menschen.
(() => {
  const iv = window.intervals, F = window.fitness;
  const TEIL = { h: ['HRV', .4], s: ['Schlaf', .3], t: ['Training', .3] }, MIN = 14;
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const plus = (k, n) => { const [y, m, d] = k.split('-').map(Number); return iso(new Date(y, m - 1, d + n)); };
  const mean = l => l.reduce((a, b) => a + b, 0) / l.length, grenz = v => Math.max(0, Math.min(100, v));
  const hm = s => { const m = Math.round(s / 60); return Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0'); };
  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`);
  // Stützpunkte [Wert, Punkte], dazwischen gerade
  const kurve = (p, x) => { if (x <= p[0][0]) return p[0][1]; for (let i = 1; i < p.length; i++) if (x <= p[i][0]) { const [a, b] = p[i - 1], [c, d] = p[i]; return b + (d - b) * (x - a) / (c - a); } return p.at(-1)[1]; };

  // Rechnet einen Tag aus. rows: { d, r, h, s, p }, fit: [Tag, Fitness, Ermüdung]
  function rechne(k, rows, fit) {
    const x = rows.find(r => r.d === k) || {}, ab = plus(k, -60), alt = f => rows.filter(r => r.d < k && r.d >= ab && r[f] != null).map(r => r[f]), teile = {};
    // Abstand vom eigenen Schnitt in Standardabweichungen, HRV wie üblich logarithmisch
    const abstand = (f, log, eng) => {
      const l = alt(f).map(v => log ? Math.log(v) : v);
      if (x[f] == null || l.length < MIN) return null;
      const m = mean(l), sd = Math.max(eng, Math.sqrt(mean(l.map(v => (v - m) ** 2)))), aus = v => Math.round(log ? Math.exp(v) : v);
      return { z: ((log ? Math.log(x[f]) : x[f]) - m) / sd, von: aus(m - sd), bis: aus(m + sd) };
    };
    const h = abstand('h', true, .05), r = abstand('r', false, 1.5), punkte = z => grenz(kurve([[-3, 5], [-2, 25], [-1, 52], [0, 80], [1, 95], [2, 100]], z));
    if (h) {
      const lage = h.z < -1 ? 'unter deinem Bereich' : h.z > 1 ? 'über deinem Bereich' : 'in deinem Bereich';
      const puls = !r ? '' : ` Ruhepuls ${Math.round(x.r)}, ${r.z > 1 ? 'erhöht' : r.z < -1 ? 'niedriger als sonst' : 'normal'}.`;
      teile.h = { w: r ? punkte(h.z) * .7 + punkte(-r.z) * .3 : punkte(h.z), text: `${Math.round(x.h)} ms, ${lage} (${h.von}–${h.bis}).${puls}` };
    }
    const schlaf = alt('s');
    if (x.s != null && schlaf.length >= MIN) {
      const m = mean(schlaf), ziel = Math.max(7 * 3600, Math.min(9 * 3600, m)), pkt = s => kurve([[.5, 5], [.7, 30], [.85, 60], [1, 88], [1.1, 100]], s / ziel);
      const vor = [1, 2].map(n => rows.find(q => q.d === plus(k, -n))?.s).filter(v => v != null), diff = Math.round((x.s - m) / 60), tief = x.p && x.p[0] && x.p[1] ? Math.round((x.p[0] + x.p[1]) / ((x.p[0] || 0) + (x.p[1] || 0) + (x.p[2] || 0)) * 100) : 0;
      teile.s = { w: vor.length ? pkt(x.s) * .7 + mean(vor.map(pkt)) * .3 : pkt(x.s), text: `${hm(x.s)} h, ${Math.abs(diff) < 10 ? 'so viel wie üblich' : `${Math.abs(diff) < 60 ? Math.abs(diff) + ' min' : hm(Math.abs(diff) * 60) + ' h'} ${diff > 0 ? 'mehr' : 'weniger'} als üblich`}.${tief ? ` Tief und REM ${tief} %.` : ''}` };
    }
    const f = fit.find(q => q[0] === k);
    if (f) {
      const form = F.form(f[1], f[2]), z = F.ZONES[F.zone(form)], w = fit.find(q => q[0] === plus(k, -7)), d = w && Math.round(f[1]) - Math.round(w[1]);
      teile.t = { w: kurve([[-45, 10], [-30, 40], [-10, 70], [5, 88], [20, 98]], form), text: `Form ${F.sign(form)}, ${z.long}. Fitness ${Math.round(f[1])}${d == null ? '' : d ? `, ${F.sign(d)} in 7 Tagen` : ', unverändert'}.` };
    }
    const da = Object.keys(TEIL).filter(q => teile[q]), g = da.reduce((a, q) => a + TEIL[q][1], 0);
    // Training allein sagt nichts über die Nacht, darum braucht es mindestens zwei Teile
    return { teile, wert: da.length > 1 ? Math.round(da.reduce((a, q) => a + teile[q].w * TEIL[q][1], 0) / g) : null };
  }
  const STUFE = [[75, 'Bereit', 'g'], [55, 'Solide', 'm'], [35, 'Locker angehen', 'l'], [0, 'Erholen', 'n']];
  const stufe = w => STUFE.find(s => w >= s[0]);
  // Ein Satz: was den Wert drückt und was das für heute heißt
  function rat(e, plan) {
    const [unten, t] = Object.entries(e.teile).sort((a, b) => a[1].w - b[1].w)[0], was = { h: 'Deine HRV', s: 'Dein Schlaf', t: 'Die Belastung der letzten Tage' }[unten], drueckt = t.w < 55, name = plan ? `„${esc(plan)}“` : '';
    if (e.wert >= 75) return (drueckt ? `${was} bremst etwas, sonst passt alles.` : Object.keys(e.teile).length < 3 ? 'Soweit Werte da sind, passt alles.' : 'Alles im grünen Bereich.') + (name ? ` ${name} kann kommen.` : ' Ein guter Tag für etwas Intensives.');
    if (e.wert >= 55) return (drueckt ? `${was} drückt den Wert.` : 'Ein normaler Tag.') + (name ? ` ${name} geht, hör dabei auf dein Gefühl.` : ' Normales Training passt.');
    if (e.wert >= 35) return `${was} drückt den Wert.` + (name ? ` ${name} lieber lockerer oder kürzer.` : ' Heute lieber locker.');
    return `${was} drückt den Wert deutlich.` + (name ? ` ${name} besser verschieben.` : ' Ruhe bringt heute mehr als Training.');
  }

  window.bereit = { rechne, stufe, rat };
  if (!iv.connected()) return;
  const card = document.createElement('section');
  card.className = 'card';
  card.id = 'cBereit';
  (document.getElementById('cErh') || document.getElementById('cForm') || document.getElementById('cVital')).before(card);
  const U = 2 * Math.PI * 52;
  function draw() {
    const rows = iv.vitalCache() || [], fit = iv.fitnessCache() || [], heute = iso(new Date()), k = rows.findLast(r => r.d <= heute && (r.h != null || r.s != null))?.d;
    let html = '', art = '';
    if (k) {
      const alt = k === heute ? 0 : k === plus(heute, -1) ? 1 : 2, e = rechne(k, rows, fit), kopf = `<div class="hd"><h2>Bereitschaft</h2><small>${['Heute', 'Stand gestern', 'Nicht aktuell'][alt]}</small></div>`;
      if (alt > 1) html = kopf + '<p class="mute">Von heute und gestern fehlen Schlaf und HRV. Sobald deine Uhr synchronisiert hat, steht hier dein Wert.</p>';
      else if (e.wert == null) html = kopf + `<p class="mute">Dafür fehlen noch Werte. Es braucht mindestens zwei von HRV, Schlaf und Training, und ${MIN} Nächte zum Vergleichen.</p>`;
      else {
        const [, name, c] = stufe(e.wert), gestern = rechne(plus(k, -1), rows, fit).wert, plan = iv.itemsOn(heute).find(i => !i.done)?.name;
        art = c;
        html = kopf + `<div class="bw s-${c}"><svg viewBox="0 0 120 120" role="img" aria-label="Bereitschaft ${e.wert} von 100"><circle class="b0" cx="60" cy="60" r="52"/><circle class="b1" cx="60" cy="60" r="52" stroke-dasharray="${(U * e.wert / 100).toFixed(1)} ${U.toFixed(1)}" transform="rotate(-90 60 60)"/><text x="60" y="73" text-anchor="middle">${e.wert}</text></svg><div><b>${name}</b><p>${rat(e, plan)}</p>${gestern == null ? '' : `<small>Am Vortag ${gestern}</small>`}</div></div>
          <ul class="bt">${['s', 't', 'h'].map(q => { const t = e.teile[q], n = TEIL[q][0]; return `<li class="${t ? 's-' + stufe(t.w)[2] : ''}"><div><span>${n}</span><b>${t ? Math.round(t.w) : '–'}</b></div><i aria-hidden="true"><u style="width:${t ? Math.round(t.w) : 0}%"></u></i><p>${t ? t.text : 'Noch keine Werte für diesen Tag, zählt nicht mit.'}</p></li>`; }).join('')}</ul>
          <details><summary>Wie entsteht der Wert?</summary><p class="mute">HRV mit Ruhepuls zählt 40 %, Schlaf und Training je 30 %. HRV, Ruhepuls und Schlaf werden mit deinen letzten 60 Tagen verglichen, beim Training zählt deine Form. Es ist eine eigene Rechnung des Planers, eine Orientierung und keine medizinische Aussage.</p></details>`;
      }
    }
    card.dataset.s = art;
    if (card.last === html) return;
    const auf = card.querySelector('details')?.open;
    card.innerHTML = card.last = html;
    if (auf && card.querySelector('details')) card.querySelector('details').open = true;
  }
  for (const n of ['vital', 'fitness', 'intervals']) addEventListener(n, draw);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') draw(); });
  draw();
  window.app.show(window.app.tab(), true);
})();
