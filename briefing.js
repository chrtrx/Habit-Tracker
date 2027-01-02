// Briefing als kurzer Text: erscheint beim ersten Öffnen am Morgen von selbst, später über den Knopf oben rechts.
(() => {
  const GESEHEN = 'planer:brief-tag'; // Tag des letzten Briefings, bleibt aus dem Backup
  const { S, key, addD, pk, todayK } = window.planer, iv = window.intervals, F = window.fitness;
  const esc = t => String(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), b = t => `<b>${esc(t)}</b>`;
  const und = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' und ' + l.at(-1) : l[0] || '';

  // Dieselben Grenzen wie in der Mitteilung (sw.js), verglichen mit den letzten 30 Tagen
  function koerper() {
    const t = todayK(), rows = iv.connected() && iv.vitalCache() || [], x = rows.find(r => r.d === t) || {}, ab = key(addD(pk(t), -30)), alt = rows.filter(r => r.d < t && r.d >= ab), out = [];
    const wort = f => {
      const l = alt.map(r => r[f]).filter(v => v > 0), a = l.reduce((p, c) => p + c, 0) / l.length, s = Math.sqrt(l.reduce((p, v) => p + (v - a) ** 2, 0) / l.length);
      return l.length < 7 ? '' : x[f] > a + s ? 'höher als sonst' : x[f] < a - s ? 'niedriger als sonst' : 'normal';
    };
    if (x.s > 0) { const m = Math.round(x.s / 60); out.push(`Du hast ${b(`${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} Stunden`)} geschlafen, das ist ${m >= 420 ? 'gut' : m >= 360 ? 'okay' : 'eher kurz'}.`); }
    else if (alt.slice(-7).some(r => r.s > 0)) out.push('Deine Nacht ist noch nicht von der Uhr übertragen.');
    const teil = [x.r > 0 && ['Ruhepuls', Math.round(x.r), wort('r')], x.h > 0 && ['HRV', Math.round(x.h) + ' ms', wort('h')]].filter(Boolean);
    if (teil.length === 2 && teil[0][2] && teil[0][2] === teil[1][2]) out.push(`Ruhepuls ${b(teil[0][1])} und HRV ${b(teil[1][1])} sind ${teil[0][2]}.`);
    else for (const [n, v, w] of teil) out.push(`${n} ${b(v)}${w ? `, ${w}` : ''}.`);
    const f = iv.connected() && iv.fitnessCache()?.at(-1);
    if (f && f[0] >= key(addD(pk(t), -1))) { const v = F.form(f[1], f[2]); out.push(`Form ${b(F.sign(v))}, ${['gönn dir Ruhe', 'du trainierst wirksam', 'ausgeglichen', 'deine Beine sind frisch', 'sehr ausgeruht'][F.zone(v)]}.`); }
    return out.join(' ');
  }
  function tag() {
    const alle = window.tagesplan(todayK()), l = alle.filter(x => !x.done && !(x.kind === 'cal' && typeof x.e === 'number' && x.e < Date.now()));
    const kurz = t => { t = String(t || '').trim() || 'Termin'; return t.length > 42 ? t.slice(0, 41).trimEnd() + '…' : t; };
    const nenne = (l, n) => und([...l.slice(0, n).map(x => (/^\d/.test(x.time || '') ? esc(x.time) + ' ' : '') + b(kurz(x.text)) + (x.kind === 'train' && x.secs ? ` (${esc(iv.dur(x.secs)).replace(' ', '\u00a0')})` : '')), ...(l.length > n ? [`${l.length - n} mehr`] : [])]);
    const tr = l.filter(x => x.kind === 'train'), au = l.filter(x => { const i = x.kind === 'item' && S.items.find(i => i.id === x.id); return i && window.eintrag.istTodo(i); }), te = l.filter(x => x.kind !== 'train' && !au.includes(x));
    const out = [tr.length && `Training: ${nenne(tr, 2)}.`, te.length && `${te.length > 1 ? 'Termine' : 'Termin'}: ${nenne(te, 3)}.`, au.length && `Offen: ${nenne(au, 3)}.`].filter(Boolean);
    return out.length ? out : [alle.length ? 'Für heute ist alles erledigt.' : 'Heute steht nichts im Planer.'];
  }

  const box = document.createElement('dialog');
  box.id = 'brief';
  box.className = 'fen';
  box.setAttribute('aria-labelledby', 'briefT');
  box.tabIndex = -1;
  box.innerHTML = '<h2 id="briefT"></h2><div></div><button class="add" data-zu>Alles klar</button><button class="lk" data-go="koerper">Mehr unter Körper</button>';
  document.body.append(box);
  box.addEventListener('click', e => { if (e.target === box || e.target.closest('button')) box.close(); });
  function male() {
    const h = new Date().getHours(), k = koerper(), html = [k, ...tag()].filter(Boolean).map(t => `<p>${t}</p>`).join(''), d = box.querySelector('div');
    box.querySelector('h2').textContent = h >= 5 && h < 11 ? 'Guten Morgen' : 'Dein ' + pk(todayK()).toLocaleDateString('de-DE', { weekday: 'long' });
    box.querySelector('.lk').hidden = !k;
    if (d.last !== html) { d.innerHTML = html; d.last = html; }
  }
  function zeige() {
    localStorage.setItem(GESEHEN, todayK());
    male();
    if (!box.open) box.showModal();
    box.focus({ preventScroll: true }); // kein Rahmen um den Knopf
  }
  // Was währenddessen eintrifft, erscheint gleich im offenen Fenster
  for (const n of ['vital', 'fitness', 'intervals', 'kalender', 'bloecke', 'form']) addEventListener(n, () => setTimeout(() => { if (box.open) male(); }));

  // Neu holen, solange die Nacht fehlt, höchstens alle 2 Minuten
  let geholt = Date.now();
  const nachtDa = () => iv.vitalCache()?.some(r => r.d === todayK() && r.s > 0);
  function hole() {
    if (!iv.connected() || nachtDa() || Date.now() - geholt < 12e4) return;
    geholt = Date.now();
    dispatchEvent(new Event('auffrischen'));
  }

  const knopf = document.createElement('button');
  knopf.id = 'brBtn';
  knopf.className = 'ib';
  knopf.setAttribute('aria-label', 'Briefing');
  // Sonne und Strahlen getrennt, dazu Lichtsterne dahinter: So bewegen sich nur fertige Ebenen, nichts wird neu gezeichnet
  const sonne = p => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`;
  knopf.innerHTML = '<i></i><i></i><i></i>' + sonne('M3 18.5h18M7 18.5a5 5 0 0 1 10 0') + sonne('M12 6v3.5M4.8 10.3l1.9 1.9M19.2 10.3l-1.9 1.9');
  knopf.onclick = () => { hole(); zeige(); };
  document.getElementById('next').after(knopf);

  // Von selbst nur einmal am Tag, zwischen 5 und 11 Uhr, und nie über einer anderen Eingabe
  function morgens() {
    const h = new Date().getHours();
    if (document.hidden || h < 5 || h >= 11 || (localStorage.getItem(GESEHEN) || '') >= todayK()) return;
    if (document.querySelector('dialog[open]') || document.activeElement?.matches('input,textarea,select,[contenteditable]') || window.app.tab() !== 'heute') return;
    if (!iv.connected() && !window.tagesplan(todayK()).length) return;
    zeige();
  }
  // Kurz warten, damit die neuen Werte meist schon da sind
  let uhr = 0;
  const bald = () => { hole(); clearTimeout(uhr); uhr = setTimeout(morgens, iv.connected() && !nachtDa() ? 2500 : 900); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) bald(); });
  bald();
})();
