// Mindmap und Planer: Jeder Punkt mit einem Datum steht von selbst als To-do im Planer, der Haken gilt auf beiden Seiten.
// Gemerkt wird der letzte gemeinsame Stand, so ist klar, welche Seite sich geändert hat. Lädt nach mindmap.js.
(() => {
  const { S, pk, key, saveItem, delItem, render, toast, todayK } = window.planer, M = window.gedankenraum, E = window.eintrag;
  const STAND = 'np:mindmap-termine';
  const lies = () => { try { return JSON.parse(localStorage.getItem(STAND)) || {}; } catch { return {}; } };
  const MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'], two = n => String(n).padStart(2, '0');

  /* ---- Datum im Punkt finden: nur echte Daten, keine Wörter wie „morgen“, die später etwas anderes meinen ---- */
  const J = '(?:\\s?(\\d{4}|\\d{2})(?![\\d:.,]*\\d|\\s?uhr))?', MN = '(jan(?:uar)?|feb(?:ruar)?|märz?|maerz|apr(?:il)?|mai|juni?|juli?|aug(?:ust)?|sept?(?:ember)?|okt(?:ober)?|nov(?:ember)?|dez(?:ember)?)(?![\\p{L}])\\.?';
  const VOR = '(?<![\\d.,:/])(?:(?:bis zum|bis|am|vom|den|ab)\\s)?', NACH = '(?![\\d/])';
  const FORMEN = [
    [new RegExp(`${VOR}(\\d{1,2})\\.(?:(\\d{1,2})\\.)?${J}\\s?(?:-|–|bis)\\s?(\\d{1,2})\\.(\\d{1,2})\\.${J}${NACH}`, 'i'), m => [m[1], m[2] || m[5], m[3] || m[6], m[4], m[5], m[6]]],
    [new RegExp(`${VOR}(\\d{1,2})\\.\\s?(\\d{1,2})\\.${J}${NACH}`, 'i'), m => [m[1], m[2], m[3]]],
    [new RegExp(`${VOR}(\\d{1,2})\\.\\s?${MN}(?:\\s(\\d{4}))?${NACH}`, 'iu'), m => [m[1], MON.indexOf(m[2].toLowerCase().replace('maerz', 'mär').slice(0, 3)) + 1, m[3]]],
    [/(?<![\d.,:/-])()(\d{4})-(\d{2})-(\d{2})(?![\d-])/, m => [m[4], m[3], m[2]]],
    // „28.12“ ohne Punkt am Ende: nur, wenn es keine Uhrzeit und kein Preis sein kann
    [/(?<![\d.,:/])(?:(?:am|vom|den|bis zum|bis)\s(\d{1,2})\.(\d{1,2})|(2[4-9]|3[01])\.(0[1-9]|1[0-2]))(?![\d.,:]*\d|\s?(?:uhr|€|euro|km|kg|%|h\b))/i, m => [m[1] || m[3], m[2] || m[4]]],
  ];
  const echt = (d, m, y) => { const x = new Date(y, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === +d ? key(x) : null; };
  function tag(d, m, y, ab) {
    if (y) return echt(d, m, +y < 100 ? 2000 + +y : +y);
    for (let i = 0; i < 9; i++) { const k = echt(d, m, +ab.slice(0, 4) + i); if (k && k >= ab) return k; }
    return null;
  }
  const sauber = t => t.replace(/\(\s*\)|\[\s*\]/g, ' ').replace(/\s+([,.:;])/g, '$1').replace(/\s+/g, ' ').replace(/^[\s,:;.–-]+|[\s,:;–-]+$/g, '').trim();
  function finde(text, ab = todayK()) {
    const t = text.replace(/^(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)\s*/u, '');
    for (const [re, teile] of FORMEN) {
      const m = t.match(re);
      if (!m) continue;
      const [d, mo, y, d2, m2, y2] = teile(m);
      let bis = d2 ? tag(d2, m2, y2, ab) : '', date = tag(d, mo, y || (bis && y2 ? bis.slice(0, 4) : ''), ab);
      if (!date || d2 && !bis) continue;
      if (bis && bis < date) { if (y || y2) { date = tag(d, mo, +bis.slice(0, 4) - 1, ab); } else bis = tag(d2, m2, '', date); }
      if (bis && (bis <= date || (pk(bis) - pk(date)) / 864e5 > 366)) bis = '';
      const vorn = !t.slice(0, m.index).trim(), rest = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length);
      // Uhrzeit aus dem übrigen Text, Wochentage und Ähnliches bleiben im Titel stehen
      const u = window.lies('1.1.2030 ' + rest.replace(/\s[–-]\s/g, ' '), new Date(2029, 5, 1, 12)), um = u.time && !u.reg && u.date === '2030-01-01';
      return { date, bis, time: um ? u.time : '', dur: um ? u.dur || 0 : 0, titel: sauber(um ? u.text.replace('1.1.2030', ' ') : rest), vorn, jahr: !!y || !!y2 };
    }
    return null;
  }

  // Alle Punkte mit Datum. Steht irgendwo nur ein Datum, gehört es zu den Punkten darunter, sonst zum Punkt darüber
  function sammle(root) {
    const l = [];
    (function f(n, erbe) {
      for (const x of [...n.c, ...(n.z || [])]) {
        const d = finde(x.t);
        if (d && !d.titel && x.c.length) { f(x, d); continue; }
        if (d) l.push({ n: x, ...d, titel: d.titel || (n === root ? 'Termin' : finde(n.t)?.titel || n.t), leer: !d.titel });
        else if (erbe && !x.c.length) l.push({ n: x, ...erbe, titel: x.t.trim(), erbt: true });
        f(x, null);
      }
    })(root, null);
    return l;
  }

  // Der Text eines Punktes, nachdem im Planer Titel, Tag oder Uhrzeit geändert wurden
  function schreibe(p, i) {
    const dt = k => `${+k.slice(8)}.${+k.slice(5, 7)}.${k.slice(0, 4)}`, kurz = k => `${two(+k.slice(8))}.${two(+k.slice(5, 7))}.${p.jahr || k !== tag(+k.slice(8), +k.slice(5, 7), '', todayK()) ? k.slice(0, 4) : ''}`;
    const titel = p.leer && i.text === p.titel ? '' : i.text, emoji = p.n.t.match(/^\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*\s*/u)?.[0] || '';
    if (!i.date) return emoji + titel;
    const ende = i.time && !E.istTodo(i) && i.dur ? (() => { const m = +i.time.slice(0, 2) * 60 + +i.time.slice(3) + i.dur; return m < 1440 ? `–${two(Math.floor(m / 60))}:${two(m % 60)}` : ''; })() : '';
    const wann = [i.bis && !i.time ? `${dt(i.date)}–${dt(i.bis)}` : kurz(i.date), i.time && `${i.time}${ende} Uhr`].filter(Boolean).join(' ');
    return emoji + (p.vorn ? `${wann} ${titel}` : `${titel} ${wann}`).trim();
  }

  let faden = 0, laeuft = false;
  const bild = (p, i) => ({ id: i.id, q: p.n.t, t: i.text, date: i.date, time: i.time || '', bis: i.bis || '', d: i.done ? 1 : 0 });
  function abstimmen(frisch) {
    if (laeuft || !S.da) return;
    if (M.belegt()) return bald(); // gerade wird in der Karte gezogen oder gezeichnet
    const root = M.lesen(), stand = lies(), vorher = JSON.stringify(stand);
    if (!root) return; // keine Karte: nichts anfassen
    laeuft = true;
    const punkte = sammle(root), neu = [], texte = [], da = new Set(punkte.map(p => p.n.i)), heute = todayK();
    let anders = false;
    const waisen = Object.entries(stand).filter(([i]) => !da.has(i));
    for (const p of punkte) {
      const id = p.n.i;
      // Karte neu eingefügt: derselbe Text behält seinen Eintrag
      if (!stand[id]) { const w = waisen.findIndex(([, l]) => l.q === p.n.t); if (w >= 0) { stand[id] = waisen[w][1]; delete stand[waisen[w][0]]; waisen.splice(w, 1); texte.push([id, { e: stand[id].id }]); } }
      let l = stand[id], i = S.items.find(x => x.id === (l?.id || p.n.e || 'mm' + id));
      // Ohne Jahr geschrieben und inzwischen vorbei: es bleibt derselbe Tag, nicht der im nächsten Jahr
      if (l && !p.jahr && !p.erbt && l.date < heute) { const g = finde(p.n.t, l.date); if (g?.date === l.date) Object.assign(p, { date: g.date, bis: g.bis }); }
      const soll = { text: p.titel.slice(0, 300), date: p.date, time: p.bis ? '' : p.time, bis: p.bis };
      if (l && !i) { // im Planer gelöscht: erst ein geänderter Punkt kommt wieder
        if (l.q === p.n.t) { l.weg = 1; continue; }
        delete stand[id]; l = null;
      }
      if (!i) {
        if ((p.bis || p.date) < heute || p.n.d) continue;
        i = { id: p.n.e || 'mm' + id, ...soll, todo: !p.bis, done: false, created: Date.now(), ...(p.dur && soll.time ? { dur: p.dur, todo: false } : {}) };
        if (!i.bis) delete i.bis;
        S.items.push(i); saveItem(i); neu.push(i); anders = true;
        stand[id] = bild(p, i);
        continue;
      }
      if (!l) { stand[id] = bild(p, i); continue; }
      delete l.weg;
      if (l.q !== p.n.t || p.erbt && l.date !== p.date && i.date === l.date) { // Punkt geändert
        const a = finde(l.q, l.date) || {}, w = {};
        if (soll.text !== i.text && (a.titel ?? '') !== p.titel) w.text = soll.text;
        for (const f of ['date', 'time', 'bis']) if ((soll[f] || '') !== (l[f] || '')) w[f] = soll[f];
        if (w.date && !('bis' in w) && soll.bis) w.bis = soll.bis;
        if (p.dur && soll.time && p.dur !== i.dur) w.dur = p.dur;
        if (Object.keys(w).length) { E.setze(i, w); anders = true; }
      } else if (i.text !== l.t || (i.date || '') !== (l.date || '') || (i.time || '') !== l.time || (i.time ? '' : i.bis || '') !== l.bis) { // im Planer geändert
        const t = schreibe(p, i).slice(0, 200);
        if (t && t !== p.n.t) texte.push([id, { t }]);
        p.n = { ...p.n, t: t || p.n.t };
        if (!i.date) { delete stand[id]; continue; } // ohne Datum ist es wieder nur ein Punkt
      }
      const kd = p.n.d ? 1 : 0, pd = i.done ? 1 : 0;
      if (kd !== pd) { if (kd !== l.d) { E.setze(i, { done: !!kd }); anders = true; } else texte.push([id, { d: pd }]); }
      stand[id] = bild(p, i);
    }
    // Punkt oder Datum entfernt: das offene To-do geht mit, Erledigtes bleibt als Rückblick stehen
    const weg = [];
    for (const [id, l] of waisen) {
      const i = S.items.find(x => x.id === l.id);
      if (i && !i.done && !(i.date !== l.date || i.text !== l.t)) weg.push(i);
      delete stand[id];
    }
    if (weg.length) { S.items = S.items.filter(x => !weg.includes(x)); weg.forEach(delItem); anders = true; }
    if (JSON.stringify(stand) !== vorher) localStorage.setItem(STAND, JSON.stringify(stand));
    if (texte.length) { const m = new Map(); for (const [k, a] of texte) m.set(k, { ...m.get(k), ...a }); M.aendere(m); } else if (neu.length) M.leiste();
    if (anders) render();
    laeuft = false;
    if (neu.length && frisch) {
      const wann = i => window.neu.tagName(i.date).replace(/^./, x => x.toUpperCase());
      toast(neu.length === 1 ? `Als To-do im Planer: ${neu[0].text.slice(0, 40)}, ${wann(neu[0])}` : `${neu.length} Punkte mit Datum stehen jetzt im Planer`, null);
    }
  }
  const bald = frisch => { clearTimeout(faden); faden = setTimeout(() => { try { abstimmen(frisch); } finally { laeuft = false; } }, 350); };
  addEventListener('mindmap', () => bald(true));
  new MutationObserver(() => bald(true)).observe(document.getElementById('week'), { childList: true });
  bald(true);
  // Für die Karte: gehört zu diesem Punkt ein Eintrag?
  window.karte = { finde, eintrag: n => { const l = lies()[n.i]; return l && S.items.find(x => x.id === l.id); } };
})();
