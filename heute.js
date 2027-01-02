// Die Seite „Heute“ aus Kacheln, dazu der Bearbeitungsmodus für alle Tabs.
// Liest den Zustand des Planers über window.planer (siehe build.mjs) und nutzt dessen
// Klick-Aktionen (data-a), damit Speichern und Rückgängig dort bleiben, wo sie sind.
(() => {
  const $ = id => document.getElementById(id);
  const { S, day, itemsOn, habitsDue, streak, saveItem, render, key, pk, addD, todayK, loadTrain, toast, delItem } = window.planer;
  const iv = window.intervals, app = window.app, parse = window.lies, E = window.eintrag;
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  const MON = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
  const monday = k => { const d = pk(k); return key(addD(d, -((d.getDay() + 6) % 7))); };
  const hm = s => Math.floor(s / 3600) + ':' + String(Math.round(s % 3600 / 60)).padStart(2, '0');
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const tick = '<svg viewBox="0 0 14 11" aria-hidden="true"><path d="m1 5 4 4 8-8"/></svg>';
  let eingabe = null, form = null, route = null, openId = '', month = '', monthFor = '';

  const VIEW = 'np:plan-ansicht';
  const strahl = () => localStorage.getItem(VIEW) !== '"liste"';
  const zeit = window.makeZeit({ S, plan, saveItem, render, repaint: force => { if (force) els.plan.last = null; paint(); }, todayK, pk, esc, toast });
  // Die Kachel bleibt beim Tageswechsel an ihrer Stelle, auch wenn sich darüber die Höhe ändert
  function hold(el, fn) {
    const seg = () => (el.querySelector('.seg') || el).getBoundingClientRect().top, y = seg();
    // Eingerastet: gleich wieder an den Anfang, ein Schubs würde sonst zur nächsten Kachel springen
    const fest = el.classList.contains('halt') && Math.abs(el.getBoundingClientRect().top - (parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0)) < 60;
    fn();
    paint();
    if (fest) el.scrollIntoView({ block: 'start', behavior: 'instant' });
    else scrollBy(0, seg() - y);
  }

  /* ---- Tagesplan: Termine, Training und Aufgaben in einer Liste ---- */
  // Geplantes Training bis heute lässt sich von Hand abhaken
  const haken = x => x.pid && S.view <= todayK() ? `<button class="ck" data-plan="${esc(x.pid)}" data-was="${x.done ? '' : 'ok'}" aria-label="${esc(x.text)} erledigt" aria-pressed="${!!x.done}">${tick}</button>` : '';
  // Erste Zeile der Notiz, solange der Eintrag zugeklappt ist
  const vor = x => x.notiz && x.id !== openId ? `<small class="vor">${esc(x.notiz.split('\n')[0])}</small>` : '';
  const bisUhr = id => { const i = S.items.find(x => x.id === id), d = pk(i.date); d.setHours(0, +i.time.slice(0, 2) * 60 + +i.time.slice(3, 5) + (i.dur || 30)); return d.toTimeString().slice(0, 5); };
  // matchMedia statt innerWidth: das erzwingt beim Zeichnen kein neues Vermessen der Seite
  const mTab = matchMedia('(min-width:700px) and (min-height:600px)'), mQuer = matchMedia('(min-width:1060px) and (min-height:600px)'), mHandy = matchMedia('(max-width:899.98px)');
  const tablet = () => mTab.matches, quer = () => mQuer.matches;
  function plan(k) {
    const cal = (window.kalender?.onDay(k) || []).map(e => ({ kind: 'cal', time: e.time, sort: e.time ? (e.time.startsWith('bis') ? '00:01' : e.time) : '00:00', text: e.t, sub: e.l || (e.time ? '' : 'Ganztägig'), color: e.color, c: e.c, s: e.s, e: e.e, ev: e }));
    const train = iv.itemsOn(k).map(t => ({ ...t, time: t.time || (t.done && !t.hand ? '' : zeit.trainTime(k, t.name)) })).map(t => ({ kind: 'train', id: zeit.tid(k, t.name), time: t.time, sort: t.time || '98', text: t.name, sub: [t.art !== t.name && t.art, iv.dur(t.secs)].filter(Boolean).join(', '), done: t.done, secs: t.secs, art: t.art, hand: t.hand, pid: t.done && !t.hand ? '' : t.id }));
    // Über mehrere Tage: ab dem zweiten Tag oben bei „Ganztägig“
    const items = itemsOn(k).map(i => i.date === k ? i : { ...i, time: '', todo: false, folgt: true, ...(i.time && i.bis === k ? { ende: true } : {}) }).map(i => ({ kind: 'item', id: i.id, folgt: i.folgt, al: i.al, sub: i.ende ? `bis ${bisUhr(i.id)}` : i.ort || '', time: i.time, sort: i.time || (E.istTodo(i) ? '99' : '00:01'), text: i.text, done: i.done, dur: i.dur, serie: i.serie, notiz: i.notiz, todo: E.istTodo(i), farbe: window.eintragen?.farbe(i.kal) }));
    return [...cal, ...train, ...items].sort((a, b) => a.sort.localeCompare(b.sort));
  }

  window.tagesplan = plan;
  window.strahl = zeit;
  // Aus dem Jahr in einen Monat. Ohne die Kachel „Monatskalender“ geht es zum Monatsersten
  window.zumMonat = m => {
    window.app.show('heute');
    if (els.monat?.offsetParent) { monthFor = S.view; month = m; paint(); els.monat.scrollIntoView({ block: 'start' }); }
    else { S.view = m === todayK().slice(0, 7) ? todayK() : m + '-01'; render(); loadTrain(); }
  };
  const { ZONES, zone, sign, form: calc } = window.fitness, F = x => x ? calc(...x) : null;

  /* ---- Karte „Als Nächstes“: erst das Besondere, dann das Nächste, dann der Rest ---- */
  const FEST = /^(heiligabend|silvester|neujahr|nikolaus|rosenmontag|aschermittwoch|karfreitag|oster\S+|pfingst\S+|christi himmelfahrt|fronleichnam|mariä himmelfahrt|reformationstag|allerheiligen|heilige drei könige|muttertag|vatertag|buß- und bettag|tag der .+|\d\. ?(advent|weihnachts(feier)?tag))$/i;
  const cut = t => t.length > 42 ? t.slice(0, 40).trimEnd() + '…' : t;
  const join = l => l.length < 2 ? l.join('') : l.slice(0, -1).join(', ') + ' und ' + l.at(-1);
  const dot = t => /[.!?…]$/.test(t) ? t : t + '.';
  function theme(list, k) {
    const all = list.filter(x => x.kind === 'cal' && !x.time), days = x => Math.round((pk(String(x.e).slice(0, 10)) - pk(String(x.s).slice(0, 10))) / 864e5);
    const fest = all.find(x => FEST.test(x.text.trim())), trip = all.filter(x => x !== fest).sort((a, b) => days(b) - days(a))[0];
    const n = trip ? days(trip) : 0, nth = trip ? Math.round((pk(k) - pk(String(trip.s).slice(0, 10))) / 864e5) + 1 : 0;
    return { fest, trip, tripText: trip && (n > 1 ? `${cut(trip.text)}, Tag\u00a0${nth}\u00a0von\u00a0${n}` : cut(trip.text)) };
  }
  const liegen = () => { const t = todayK(), ab = key(addD(pk(t), -7)); return S.items.filter(i => i.date && i.date < t && i.date >= ab && E.istTodo(i) && !i.done && !i.egal && !E.doppelt(i, t)).sort((a, b) => b.date.localeCompare(a.date)); };
  window.offenVonFrueher = liegen;
  // Tagesabschluss ab 18 Uhr: was heute noch offen ist, mit einem Tipp auf morgen
  const ABEND = 'planer:abend';
  const abends = () => { const t = todayK(), m = key(addD(pk(t), 1)); return new Date().getHours() < 18 || localStorage.getItem(ABEND) === t ? [] : S.items.filter(i => i.date === t && E.istTodo(i) && !i.done && !E.doppelt(i, m)); };
  function abschluss(morgen) {
    const l = abends(), m = key(addD(pk(todayK()), 1));
    if (!morgen) { localStorage.setItem(ABEND, todayK()); paint(); return toast('Bleibt für heute stehen', () => { localStorage.removeItem(ABEND); paint(); }); }
    const undo = l.map(i => E.setze(i, { date: m }));
    render(); paint();
    toast(`${plural(l.length, 'Aufgabe', 'Aufgaben')} auf morgen gelegt`, () => { undo.forEach(f => f()); paint(); });
  }
  function auffangen(heute) {
    const l = liegen(), t = todayK(), undo = l.map(i => E.setze(i, heute ? { date: t } : { egal: true }));
    render(); paint();
    toast(heute ? `${plural(l.length, 'Aufgabe', 'Aufgaben')} auf heute gelegt` : 'Bleibt am alten Tag stehen', () => { undo.forEach(f => f()); paint(); });
  }
  const festText = x => (/^(\d\.|tag der)/i.test(x.text) ? 'der ' : '') + x.text.trim();
  function headline() {
    const k = S.view, d = pk(k), list = plan(k), diff = Math.round((d - pk(todayK())) / 864e5), { fest, trip, tripText } = theme(list, k);
    const name = { 0: 'Heute', 1: 'Morgen', '-1': 'Gestern' }[diff] || WD[d.getDay()], rest = list.filter(x => x !== fest && x !== trip);
    const say = x => cut(x.text) + (x.kind === 'train' && x.secs && !x.done ? `, ${iv.dur(x.secs)}` : '');
    const others = used => { const l = rest.filter(x => x !== used && !x.done), n = l.slice(0, 3).map(x => cut(x.text)); return l.length ? `${used ? 'Außerdem' : 'Dazu'}: ${join(l.length > 3 ? [...n.slice(0, 2), l.length - 2 + ' weitere'] : n)}` : ''; };
    // Der Wochentag steht schon in der Kopfzeile
    let a = fest ? Math.abs(diff) > 1 ? dot(fest.text.trim()) : `${name} ${diff < 0 ? 'war' : 'ist'} ${festText(fest)}.` : trip ? dot(tripText) : '';
    const second = fest && trip ? dot(tripText) : '';

    const at = x => /^\d/.test(x.time || ''), mins = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), until = x => typeof x.e === 'number' && x.e < +addD(d, 1) ? 'bis ' + new Date(x.e).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) + ' Uhr' : '';
    const about = x => x.kind === 'cal' ? [x.sub, until(x)].filter(Boolean).join(', ') : x.was ? until(x) : x.kind === 'train' && x.secs ? iv.dur(x.secs) : '';
    const label = l => ({ top: fest || trip ? a.replace(/\.$/, '') : l, top2: second.replace(/\.$/, '') });
    if (diff < 0) {
      const done = rest.filter(x => x.done || x.kind === 'cal');
      return { ...label(name), title: done.length ? join(done.slice(0, 2).map(x => cut(x.text))) + (done.length > 2 ? ` und ${done.length - 2} mehr` : '') : rest.length ? 'Nichts erledigt' : 'Nichts eingetragen' };
    }
    if (diff > 0) {
      const next = rest.find(at) || rest[0], base = { ...label(name), haupt: next, more: others(next) };
      if (!next) return { ...base, title: a ? 'Sonst ist nichts geplant' : 'Noch nichts geplant' };
      return at(next) ? { ...base, big: next.time, unit: 'Uhr', title: cut(next.text), sub: about(next) } : { ...base, title: cut(next.text), sub: about(next) };
    }
    const D = new Date(), h = D.getHours(), now = String(h).padStart(2, '0') + ':' + String(D.getMinutes()).padStart(2, '0'), ms = Date.now(), min = n => n === 1 ? 'Minute' : 'Minuten';
    // Auch ein eigener Eintrag oder ein eingeplantes Training läuft, nicht nur ein Termin
    const lauf = x => { if (x.kind === 'cal' || x.done || !at(x)) return x; const a = new Date(+d); a.setHours(+x.time.slice(0, 2), +x.time.slice(3, 5)); return { ...x, s: +a, e: +a + (x.kind === 'train' ? x.secs / 60 || 30 : x.dur || 30) * 6e4, was: x }; };
    const live = rest.map(lauf).find(x => typeof x.s === 'number' && x.time && x.s <= ms && ms < x.e), next = rest.find(x => at(x) && x.time > now && !x.done);
    const open = rest.filter(x => x.kind !== 'cal' && !x.done), train = open.find(x => x.kind === 'train'), todo = open.filter(x => x.kind === 'item');
    const did = rest.filter(x => x.done), left = rest.filter(x => x !== live && x !== live?.was && (x.kind === 'cal' ? x.time > now && at(x) : !x.done));
    const more = used => { const l = left.filter(x => x !== used), n = l.slice(0, 3).map(x => (x.time && x.time > now && at(x) ? x.time + ' ' : '') + cut(x.text)); return l.length ? `Außerdem: ${join(l.length > 3 ? [...n.slice(0, 2), l.length - 2 + ' weitere'] : n)}` : ''; };
    if (live) {
      const n = Math.ceil((live.e - ms) / 6e4), t = { ...label('Läuft gerade'), pill: fest || trip ? 'Läuft gerade' : '', haupt: live.was || live, danach: live.e, title: cut(live.text), sub: about(live), more: more() };
      return n <= 120 ? { ...t, big: String(n), unit: `${min(n)} noch` } : t;
    }
    if (next) {
      const n = mins(next.time) - mins(now), t = { ...label('Als Nächstes'), haupt: next, danach: lauf(next).e || ms, title: cut(next.text), sub: about(next), more: more(next) };
      return n <= 120 ? { ...t, big: String(n), unit: min(n), pill: next.time + ' Uhr' } : { ...t, big: next.time, unit: 'Uhr', pill: `in ${Math.round(n / 60)} Std.` };
    }
    if (train) {
      const n = Math.round((train.secs || 0) / 60), t = { ...label('Offen ist noch'), haupt: train, pill: 'Training', title: cut(train.text), more: form?.now && zone(F(form.now)) === 0 ? 'Du bist stark belastet, geh es locker an.' : more(train) };
      return n ? { ...t, big: String(n), unit: min(n) } : t;
    }
    if (todo.length) return todo.length === 1 ? { ...label('Noch offen'), haupt: todo[0], title: cut(todo[0].text) } : { ...label('Noch offen'), big: String(todo.length), unit: 'Aufgaben', more: join(todo.slice(0, 3).map(x => cut(x.text))) + (todo.length > 3 ? ' …' : '') };
    // Heute ist durch, also ein Blick auf morgen
    const tk = key(addD(d, 1)), tl = plan(tk), tt = theme(tl, tk), tn = tl.filter(x => x !== tt.fest && x !== tt.trip);
    const ahead = [tt.fest && festText(tt.fest), tt.tripText, ...tn.slice(0, 2).map(x => (at(x) ? x.time + ' ' : '') + cut(x.text))].filter(Boolean);
    const title = did.length ? did.length === 1 ? `${cut(did[0].text)} ist geschafft` : 'Alles geschafft' : rest.length ? 'Für heute war es das' : 'Nichts geplant';
    return { ...label('Heute'), title, more: ahead.length ? `Morgen: ${join(ahead)}` : '' };
  }
  // Der Satz oben: was nach dem kommt, das die Karte darunter schon groß zeigt
  function gruss() {
    const k = S.view, d = pk(k), diff = Math.round((d - pk(todayK())) / 864e5), h = new Date().getHours(), nacht = !diff && h < 5, ms = Date.now(), list = plan(k), { fest, trip } = theme(list, k), rest = list.filter(x => x !== fest && x !== trip);
    const a = diff ? { 1: 'Morgen', '-1': 'Gestern' }[diff] || WD[d.getDay()] : nacht ? 'Gute Nacht' : h < 11 ? 'Guten Morgen' : h < 18 ? 'Guten Tag' : 'Guten Abend';
    // Was noch zählt: heute nur, was nicht vorbei ist
    const zaehlt = (rest, diff) => diff < 0 ? rest.filter(x => x.done || x.kind === 'cal') : rest.filter(x => x.kind === 'cal' ? diff > 0 || typeof x.e !== 'number' || x.e > ms : !x.done), l = zaehlt(rest, diff);
    // Beim Namen nennen: Training als Sportart, der genaue Titel steht in der Karte. Aufgaben zuletzt, sie fallen bei vollen Tagen zuerst weg
    const sport = t => ({ Rad: 'Radtraining', Rolle: 'Rollentraining', Gravel: 'Gravel fahren', MTB: 'Mountainbiken', Laufen: 'Lauftraining', Trailrun: 'Trailrunning', Kraft: 'Krafttraining', Freiwasser: 'Schwimmen', Gehen: 'Spaziergang' })[t] || (['Schwimmen', 'Wandern', 'Yoga', 'Rudern', 'Langlauf'].includes(t) ? t : 'Sport');
    const kurz = t => { t = t.trim().replace(/[.!,;:]+$/, ''); if (t.length <= 28) return t; const c = t.slice(0, 27), i = c.lastIndexOf(' '); return (i > 12 ? c.slice(0, i) : c).replace(/[\s,;:–-]+$/, '') + ' …'; };
    const nenne = l => { const alle = [...new Set([...l.filter(x => x.kind !== 'item'), ...l.filter(x => x.kind === 'item')].map(x => x.kind === 'train' ? sport(x.art || '') : kurz(x.text)))];
    return alle.length > 3 ? [...alle.slice(0, 2), `${alle.length - 2} weitere`] : alle; };
    const satz = t => t.endsWith('…') ? t : t + '.';
    const karte = diff < 0 || nacht || lay('heute').off.includes('satz') ? null : headline(), gleich = x => x.kind === karte.haupt.kind && x.text === karte.haupt.text && x.time === karte.haupt.time;
    if (karte?.haupt && l.some(gleich)) {
      const r = nenne(l.filter(x => !gleich(x)));
      if (r.length) return [a, satz(`${diff ? 'Dazu' : karte.danach ? 'Danach noch' : 'Außerdem noch'} ${diff ? 'kommt ' : ''}${join(r)}`)];
      const um = karte.danach && karte.danach < +addD(d, 1) ? new Date(karte.danach).getHours() : 24;
      return [a, diff ? 'Sonst ist noch alles frei.' : um < 21 ? `Danach gehört der ${um < 16 ? 'Tag' : 'Abend'} dir.` : 'Mehr steht heute nicht an.'];
    }
    const w = nenne(l);
    if (w.length) return [a, satz(diff < 0 ? `Das war ${join(w)}` : diff ? `Geplant: ${join(w)}` : nacht && l.length === rest.length ? `Der neue Tag bringt ${join(w)}` : `Heute ${l.length < rest.length ? 'noch ' : ''}${join(w)}`)];
    // Abends ist heute durch: dann zählt, was morgen kommt
    const mk = key(addD(d, 1)), ml = !diff && h >= 18 ? plan(mk) : [], mt = theme(ml, mk), m = nenne(zaehlt(ml.filter(x => x !== mt.fest && x !== mt.trip), 1));
    if (m.length) return [a, `${rest.length ? 'Alles geschafft. ' : ''}${satz(`Morgen: ${join(m)}`)}`];
    if (nacht && !rest.length) return [a, 'Der neue Tag ist noch frei.'];
    return [a, diff < 0 ? 'Hier ist nichts eingetragen.' : diff ? 'Noch ist alles frei.' : rest.length ? 'Für heute ist alles geschafft.' : `Der ${h < 18 ? 'Tag' : 'Abend'} gehört dir.`];
  }
  // Zahlen in Punktschrift, der Doppelpunkt wird gezeichnet
  // Große Zahlen aus feinen, offenen Ringen
  const GLYPH = { 0: 'ehhhhhe', 1: '4c4444e', 2: 'eh1248v', 3: 'eh161he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124488', 8: 'ehhehhe', 9: 'ehhf12c', '+': '044v440', '−': '000v000', '/': '01248g0' };
  const pts = t => {
    let x = 0, o = '';
    for (const c of String(t)) {
      if (c === ':') { o += `<circle cx="${x + .5}" cy="2.5" r=".33"/><circle cx="${x + .5}" cy="4.5" r=".33"/>`; x += 2; continue; }
      if (!GLYPH[c]) continue;
      [...GLYPH[c]].forEach((h, y) => { const bits = parseInt(h, 32); for (let b = 0; b < 5; b++) if (bits >> (4 - b) & 1) o += `<circle cx="${x + b + .5}" cy="${y + .5}" r=".33"/>`; });
      x += 6;
    }
    return `<svg class="ringe" viewBox="0 0 ${Math.max(1, x - 1)} 7" aria-hidden="true">${o}</svg>`;
  };
  const svg = p => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
  const ICON = {
    cal: svg('<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    item: svg('<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>'),
    rad: svg('<circle cx="6" cy="16" r="4"/><circle cx="18" cy="16" r="4"/><path d="m6 16 4-8h5l3 8M10 8l4 8M14 5h3"/>'),
    lauf: svg('<path d="M3 15.5V9l3.5 1.5L9 7l4 5 5.5 1.8A3.5 3.5 0 0 1 21 17v1.5H5a2 2 0 0 1-2-2zM11 11.5l1.5-1M13.5 13.5l1.3-1.3"/>'),
    sport: svg('<path d="M3 12h4l3-7 4 14 3-7h4"/>')
  };
  const icon = x => x.kind !== 'train' ? ICON[x.kind] : /rad|ride|bike/i.test(x.art) ? ICON.rad : /lauf|run|wander|geh/i.test(x.art) ? ICON.lauf : ICON.sport;

  /* ---- Kacheln ---- */
  const connect = t => `<p>${t}</p><button class="lk" data-go="einst" data-auf="intervals.icu">Mit intervals.icu verbinden</button>`;
  const hd = (t, s = '') => `<div class="h"><h2>${t}</h2><small>${s}</small></div>`;
  const TILES = {
    wetter: { name: 'Wetter', html: () => window.wetter.html() },
    gruss: { name: 'Begrüßung', html() { const [a, b] = gruss(); return `<p><b>${esc(a)}</b><span>${esc(b)}</span></p>`; } },
    // Nur Aufgaben ohne Uhrzeit: Was eine Uhrzeit hatte, gilt am nächsten Tag als vorbei
    rest: {
      name: 'Offen geblieben', html() {
        const h = S.view === todayK(), alt = h ? liegen() : [], abend = h && !alt.length, l = abend ? abends() : alt;
        if (!l.length) return '';
        const g = key(addD(pk(todayK()), -1)), n = plural(l.length, 'Aufgabe', 'Aufgaben');
        return hd(abend ? `${n} heute noch offen` : l.every(i => i.date === g) ? `${n} von gestern offen` : `${n} offen geblieben`) + '<ul>' + l.slice(0, 3).map(i => `<li class="it item flat"><span class="tx">${esc(i.text)}${abend || i.date === g ? '' : ` <small>${window.neu.kurz(i.date)}</small>`}</span><button class="ck" data-a="tog" data-id="${esc(i.id)}" aria-label="${esc(i.text)} ist erledigt"></button></li>`).join('') + '</ul>'
          + (l.length > 3 ? `<p class="mute">und ${l.length - 3} weitere</p>` : '') + (abend ? '<div class="rk"><button class="add" data-abend="morgen">Auf morgen</button><button class="pill" data-abend="lassen">Passt so</button></div>' : '<div class="rk"><button class="add" data-rest="heute">Auf heute</button><button class="pill" data-rest="weg">Weg damit</button></div>');
      }
    },
    tage: {
      name: 'Wochenleiste', html() {
        const mon = pk(monday(S.view));
        return [...Array(7)].map((_, i) => {
          const d = addD(mon, i), k = key(d), l = plan(k), over = k < todayK(), busy = l.some(x => x.kind === 'cal' ? !over : !x.done);
          return `<button data-a="go" data-k="${k}"${k === todayK() ? ' class="now"' : ''}${k === S.view ? ' aria-current="date"' : ''} aria-label="${WD[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]}, ${l.length ? plural(l.length, 'Eintrag', 'Einträge') : 'frei'}">${'MDMDFSS'[i]}<b>${d.getDate()}</b><i class="${busy ? 'an' : l.length ? 'ok' : ''}"></i></button>`;
        }).join('');
      }
    },
    satz: {
      name: 'Als Nächstes', html() {
        const x = headline();
        if (x.haupt && !lay('heute').off.includes('gruss') && /^(Außerdem|Dazu):/.test(x.more || '')) x.more = ''; // steht schon im Satz darüber
        return `<div class="nt"><p>${esc(x.top)}${x.top2 ? `<small>${esc(x.top2)}</small>` : ''}</p>${x.pill ? `<em>${esc(x.pill)}</em>` : ''}</div>`
          + (x.big ? `<p class="pt gz1" role="img" aria-label="${esc(x.big)}">${pts(x.big)}</p><p class="ng">${esc(x.unit)}</p>` : '')
          + (x.title ? `<h2${x.big ? '' : ' class="solo"'}>${esc(x.title)}</h2>` : '') + (x.sub ? `<p class="sub">${esc(x.sub)}</p>` : '') + (x.more ? `<p class="lead">${esc(x.more)}</p>` : '')
          + (S.view < todayK() || lay('heute').off.includes('plan') ? '' : '<button class="los" data-plan>Tag planen</button>');
      }
    },
    neu: { name: 'Schnelleingabe', once: true, html: () => '<form id="nForm"><input id="nIn" autocomplete="off" enterkeyhint="done" placeholder="Was steht an?" aria-label="Neuer Eintrag"><button aria-label="Eintragen">+</button></form>' + window.neu.chips() + '<p id="nMsg" role="status"></p>' },
    tag: {
      name: 'Tagesliste', off: true, html() {
        const l = plan(S.view), can = l.filter(x => x.kind !== 'cal'), isT = S.view === todayK(), ms = Date.now(), max = l.length > 6 ? 5 : 6;
        if (!l.length) return '';
        // Volle Tage beginnen beim Nächsten, nicht bei dem, was schon vorbei ist
        const jetzt = new Date().toTimeString().slice(0, 5), vorbei = x => x.done || (x.time && (x.kind === 'cal' ? x.e <= ms : x.time < jetzt)), erst = l.findIndex(x => !vorbei(x)), ab = isT && l.length > max ? Math.min(erst < 0 ? l.length : erst, l.length - max) : 0;
        const next = isT && l.find(x => x.kind === 'cal' && typeof x.s === 'number' && x.time && x.s > ms);
        const row = x => {
          const timed = x.kind === 'cal' && x.time, live = isT && timed && x.s <= ms && ms < x.e, over = timed && x.e <= ms, wait = x === next && Math.round((x.s - ms) / 6e4);
          const sub = timed ? `${x.time}${x.time.startsWith('bis') || x.e >= +addD(pk(S.view), 1) ? '' : ' bis ' + new Date(x.e).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}` : [x.time, x.kind === 'cal' ? 'Ganztägig' : x.kind === 'train' ? [iv.dur(x.secs), !x.done && !x.time && 'geplant'].filter(Boolean).join(' ') : x.todo ? 'To-do' : !x.time && 'Ganztägig', x.kind === 'item' && x.sub].filter(Boolean).join(', ');
          const text = `<b>${esc(x.text)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${vor(x)}`, c = x.kind === 'cal' ? x.color : x.kind === 'train' ? 'var(--train)' : x.farbe || '#a98be8';
          const right = x.kind === 'item' ? `<button class="ck" data-a="tog" data-id="${esc(x.id)}" aria-label="${esc(x.text)} erledigt" aria-pressed="${!!x.done}">${tick}</button>` : x.kind === 'train' && x.done && !x.hand ? `<span class="ck" role="img" aria-label="Absolviert">${tick}</span>` : haken(x) && !live && !wait ? haken(x) : live ? '<em>jetzt</em>' : wait ? `<em>in ${wait < 60 ? wait + ' min' : Math.floor(wait / 60) + ':' + String(wait % 60).padStart(2, '0') + ' h'}</em>` : '<span></span>';
          return `<li class="e ${x.kind}${x.todo ? ' todo' : ''}${x.done ? ' done' : ''}${over ? ' vorbei' : ''}"${x.kind === 'item' ? ` data-sw="${esc(x.id)}"` : ''} style="--c:${c}${x.kind === 'cal' ? `;--i:${window.kalender.inkOn(x.color)}` : x.kind === 'train' ? ';--i:var(--train-ink)' : ''}"><u>${icon(x)}</u>${x.kind === 'item' ? `<button class="tx" data-open="${esc(x.id)}">${text}</button>` : x.kind === 'train' ? `<button class="tx" data-einheit="${S.view}" data-name="${esc(x.text)}">${text}</button>` : `<button class="tx" data-ak="${esc(x.ev.ak)}" data-k="${S.view}">${text}</button>`}${right}${x.kind === 'item' && x.id === openId ? more(x.id, true) : ''}</li>`;
        };
        const v = pk(S.view), diff = Math.round((v - pk(todayK())) / 864e5);
        return hd({ 0: 'Heute', 1: 'Morgen', '-1': 'Gestern' }[diff] || WD[v.getDay()], can.length ? `${can.filter(x => x.done).length} von ${can.length} erledigt` : '') + '<ul>' + l.slice(ab, ab + max).map(row).join('') + '</ul>' + (l.length > max ? `<button class="lk" data-plan>${l.length - max} weitere im Tagesplan</button>` : '');
      }
    },
    erholung: {
      name: 'Erholung', off: true, html() {
        if (!iv.connected()) return hd('Erholung') + connect('Hier siehst du, wie frisch du bist.');
        if (!form) return hd('Erholung') + '<p>Noch keine Werte.</p>';
        const f = F(form.now), z = f != null ? zone(f) : -1, pos = Math.max(2, Math.min(98, (f + 45) / 85 * 100)), day = form.day.split('-'), all = [0, 1, 2, 3, 4];
        const val = (l, v) => v == null ? '' : `<div><b>${v}</b><span>${l}</span></div>`;
        return hd('Erholung', form.day === todayK() ? 'Heute' : `Stand ${+day[2]}.${+day[1]}.`) + (f == null ? '' : `<div class="fr"><b role="img" aria-label="${sign(f)}">${pts(sign(f))}</b><p>${ZONES[z].say}${form.prev ? ` Am Vortag: ${sign(F(form.prev))}.` : ''}</p></div>
          <div class="sc" role="img" aria-label="Form ${sign(f)}, ${ZONES[z].n}">${all.map(i => `<i${i === z ? ' class="on"' : ''}></i>`).join('')}<b style="left:${pos}%"></b></div>
          <div class="sl" aria-hidden="true">${all.map(i => `<span${i === z ? ' class="on"' : ''}>${ZONES[i].n}</span>`).join('')}</div><p class="src">Fitness ${Math.round(form.now[0])} minus Ermüdung ${Math.round(form.now[1])}, aus intervals.icu</p>`)
          + `<div class="tri">${val('HRV', form.hrv && Math.round(form.hrv.v) + ' ms')}${val('Schlaf', form.sleepSecs && iv.dur(form.sleepSecs.v))}${val('Ruhepuls', form.restingHR && Math.round(form.restingHR.v))}</div><button class="lk" data-go="koerper">Verlauf ansehen</button>`;
      }
    },
    verlauf: { name: 'Fitness und Form', off: true, html: () => iv.connected() && window.fitness.ready() ? hd('Fitness und Form') + window.fitness.html() : '' },
    training: {
      name: 'Training', half: 1.45, off: true, html() {
        if (!iv.connected()) return hd('Training') + connect('Deine Woche auf einen Blick.');
        const mon = monday(S.view), w = iv.weekOf(mon), days = w?.days || {};
        const all = [...Array(7)].map((_, i) => { const k = key(addD(pk(mon), i)); return { k, ...(days[k] || { done: 0, plan: 0 }) }; });
        const done = all.reduce((s, d) => s + d.done, 0), plan = all.reduce((s, d) => s + d.plan, 0), max = Math.max(3600, ...all.map(d => d.done + d.plan));
        return hd('Training', 'Woche') + `<p class="num pt"><span role="img" aria-label="${hm(done)}">${pts(hm(done))}</span> <small>${plan ? 'von ' + hm(done + plan) + ' h' : 'h'}</small></p>
          <div class="bars">${all.map((d, i) => `<button data-einheit="${d.k}"${d.k === todayK() ? ' class="now"' : ''} aria-label="${pk(d.k).toLocaleDateString('de-DE', { weekday: 'long' })}: ${[d.done && iv.dur(d.done) + ' geschafft', d.plan && iv.dur(d.plan) + ' geplant'].filter(Boolean).join(', ') || 'kein Training'}">${d.plan ? `<i class="p" style="height:${Math.max(6, d.plan / max * 58)}px"></i>` : ''}${d.done ? `<i style="height:${Math.max(6, d.done / max * 58)}px"></i>` : ''}${!d.plan && !d.done ? '<i style="height:3px"></i>' : ''}<span>${'MDMDFSS'[i]}</span></button>`).join('')}</div>`;
      }
    },
    wasser: {
      name: 'Wasser', half: 1, off: true, html() {
        const n = Math.min(8, day(S.view).water || 0), y = 88 - n / 8 * 76;
        return hd('Wasser', `<span role="img" aria-label="${n} von 8">${pts(n + '/8')}</span>`) + `<svg class="glass" viewBox="0 0 66 92" role="img" aria-label="${n} von 8 Gläsern"><clipPath id="gl"><path d="M5 4h56l-6 76a9 9 0 0 1-9 8H20a9 9 0 0 1-9-8z"/></clipPath><g clip-path="url(#gl)"><path d="M0 0h66v92H0z" fill="#fff"/>${n ? `<path d="M0 ${y}q16-6 33 0t33 0v92H0z" fill="#5aa2ee"/><path d="M0 ${y + 4}q16 6 33 0t33 0v92H0z" fill="#2c76c9"/>` : ''}</g></svg>
          <div class="wq"><button data-a="water" data-n="${n}" aria-label="Ein Glas weniger"${n ? '' : ' disabled'}>−</button><button data-a="water" data-n="${n + 1}" aria-label="Ein Glas mehr"${n < 8 ? '' : ' disabled'}>+</button></div>`;
      }
    },
    monat: {
      name: 'Monatskalender', html() {
        // Beim Wechsel des Tages springt das Raster in dessen Monat, sonst bleibt der geblätterte stehen
        if (monthFor !== S.view) { monthFor = S.view; month = S.view.slice(0, 7); }
        const first = pk(month + '-01'), from = pk(monday(key(first))), m = first.getMonth(), rows = Math.ceil(((first.getDay() + 6) % 7 + new Date(first.getFullYear(), m + 1, 0).getDate()) / 7);
        const end = key(addD(from, rows * 7));
        window.kalender?.ensureMonth(key(from), end);
        iv.ensureMonth(key(from), key(addD(from, rows * 7 - 1)));
        // Auf dem Telefon füllt der Monat den Bildschirm, dann passen mehr Einträge in einen Tag
        const cs = getComputedStyle(document.documentElement), fit = quer() ? Math.max(3, Math.floor(((innerHeight - 200) / rows - 30) / 17)) : innerWidth < 900 && !tablet() ? Math.max(3, Math.floor(((innerHeight - parseFloat(cs.scrollPaddingTop) - parseFloat(cs.scrollPaddingBottom) - 98) / rows - 30) / 17) || 3) : 3;
        const cells = [...Array(rows * 7)].map((_, i) => {
          const d = addD(from, i), k = key(d), l = plan(k), max = l.length > fit ? fit - 1 : fit;
          const chip = x => { const c = x.kind === 'cal' ? x.color : ''; return `<i class="${x.kind}${x.todo ? ' todo' : ''}${x.done ? ' done' : ''}"${c ? ` style="--c:${c};--i:${window.kalender.inkOn(c)}"` : ''}>${esc(x.text)}</i>`; };
          return `<button data-a="go" data-k="${k}" class="${d.getMonth() === m ? '' : 'out '}${k === todayK() ? 'now ' : ''}${k === S.view ? 'sel' : ''}" aria-label="${d.getDate()}. ${MON[d.getMonth()]}, ${l.length ? plural(l.length, 'Eintrag', 'Einträge') : 'frei'}"${k === S.view ? ' aria-current="date"' : ''}><b>${d.getDate()}</b>${l.slice(0, max).map(chip).join('')}${l.length > max ? `<small>+${l.length - max}</small>` : ''}</button>`;
        });
        return `<div class="h"><h2><button data-mt>${MON[m]}</button> <button data-jahr="${first.getFullYear()}" aria-label="Jahr ${first.getFullYear()} zeigen">${first.getFullYear()}</button></h2><div class="mn"><button data-m="-1" aria-label="Vorheriger Monat">‹</button><button data-m="1" aria-label="Nächster Monat">›</button></div></div>
          <div class="wh" aria-hidden="true">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(x => `<span>${x}</span>`).join('')}</div><div class="mg">${cells.join('')}</div>`;
      }
    },
    plan: {
      name: 'Tagesplan', html() {
        const l = plan(S.view), v = pk(S.view), diff = Math.round((v - pk(todayK())) / 864e5), near = { 0: 'Heute', 1: 'Morgen', '-1': 'Gestern' }[diff];
        const top = `<div class="pg"><button data-turn="-1" aria-label="Vorheriger Tag">‹</button><div><h2>${near ? near + ', ' : ''}${WD[v.getDay()].slice(0, near ? 2 : 20)} ${v.getDate()}. ${MON[v.getMonth()].slice(0, near ? 3 : 20)}</h2>${diff ? '<button class="lk back" data-turn="0">Zurück zu heute</button>' : ''}</div><button data-turn="1" aria-label="Nächster Tag">›</button></div>` + `<div class="seg" role="group" aria-label="Ansicht">${[['strahl', 'Zeitstrahl'], ['liste', 'Liste']].map(([v, n]) => `<button data-view="${v}" aria-pressed="${(v === 'strahl') === strahl()}">${n}</button>`).join('')}</div>`;
        if (strahl()) return top + zeit.html();
        return top + (l.length ? '<ul>' + l.map((x, n) => `${x.todo && !x.time && !(l[n - 1]?.todo && !l[n - 1].time) ? '<li class="tk">To-dos</li>' : ''}<li class="it ${x.kind}${x.todo ? ' todo' : ''}${x.done ? ' done' : ''}"${x.kind === 'item' ? ` data-sw="${esc(x.id)}"` : ''}${x.color || x.farbe ? ` style="--c:${x.color || x.farbe}"` : ''}><time>${x.time || (x.kind === 'train' ? 'offen' : '')}</time><i></i>${x.kind === 'item' ? `<button class="tx" data-open="${esc(x.id)}">${esc(x.text)}${!x.time && !x.todo ? '<small>Ganztägig</small>' : ''}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}${x.serie ? '<small>Wiederholt sich</small>' : ''}${vor(x)}</button>` : x.kind === 'cal' ? `<button class="tx" data-ak="${esc(x.ev.ak)}" data-k="${S.view}">${esc(x.text)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</button>` : `<span class="tx">${esc(x.text)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span>`}${x.kind === 'item' ? `<button class="ck" data-a="tog" data-id="${esc(x.id)}" aria-label="${esc(x.text)} erledigt" aria-pressed="${!!x.done}">${tick}</button>` : haken(x) || (x.done ? `<span class="ck" role="img" aria-label="Absolviert">${tick}</span>` : '<span></span>')}${x.id === openId ? more(x.id, true) : ''}</li>`).join('') + '</ul>' : '<p>Noch nichts geplant.</p>');
      }
    },
    route: {
      name: 'Letzte Strecke', off: true, html() {
        if (!iv.connected() || !route) return '';
        if (route.none) return hd('Letzte Strecke') + `<p>${route.strava ? 'Deine Einheiten kommen über Strava, das die Strecke hier nicht freigibt.' : 'In den letzten 30 Tagen gab es keine Einheit mit GPS.'}</p>`;
        const r = route, cos = Math.cos(r.pts[0][0] * Math.PI / 180), xs = r.pts.map(p => p[1] * cos), ys = r.pts.map(p => -p[0]);
        const x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, k = Math.min(300 / (w || 1e-6), 140 / (h || 1e-6)), ox = (330 - w * k) / 2, oy = (170 - h * k) / 2;
        const at = i => [(ox + (xs[i] - x0) * k).toFixed(1), (oy + (ys[i] - y0) * k).toFixed(1)], a = at(0), z = at(xs.length - 1), d = r.d.split('-');
        const val = (l, v) => v ? `<div><b>${v}</b><span>${l}</span></div>` : '', km = r.km.toLocaleString('de-DE', { maximumFractionDigits: 1 });
        return hd(esc(r.name), [r.art !== r.name && r.art, r.d === todayK() ? 'heute' : `${+d[2]}.${+d[1]}.`].filter(Boolean).join(', ')) + `<svg class="rt" viewBox="0 0 330 170" role="img" aria-label="Strecke, ${km} Kilometer"><path d="M${r.pts.map((_, i) => at(i).join(' ')).join('L')}"/><circle cx="${a[0]}" cy="${a[1]}" r="5"/><circle class="z" cx="${z[0]}" cy="${z[1]}" r="5"/></svg>
          <div class="tri">${val('Distanz', km + ' km')}${val('Zeit', hm(r.secs) + ' h')}${val('Anstieg', r.up ? Math.round(r.up) + ' m' : '')}${val(r.watt ? 'Watt (NP)' : 'Puls', r.watt || Math.round(r.hr || 0))}</div>`;
      }
    },
    liste: {
      name: 'Liste ohne Datum', html() {
        const l = S.items.filter(i => !i.date).sort((a, b) => a.done - b.done || (b.created || 0) - (a.created || 0));
        return l.length ? hd('Liste', plural(l.filter(i => !i.done).length, 'offen', 'offen')) + '<ul>' + l.map(i => `<li class="it item flat${i.done ? ' done' : ''}" data-sw="${esc(i.id)}"><button class="tx" data-open="${esc(i.id)}">${esc(i.text)}${vor(i)}</button><button class="ck" data-a="tog" data-id="${esc(i.id)}" aria-label="${esc(i.text)} erledigt" aria-pressed="${!!i.done}">${tick}</button>${i.id === openId ? more(i.id, false) : ''}</li>`).join('') + '</ul>' : '';
      }
    },
    gewohnheiten: {
      name: 'Gewohnheiten', html() {
        const k = S.view, l = habitsDue(k), on = h => !!day(k).hab[h.id];
        if (!S.habits.length) return hd('Gewohnheiten') + '<p>Noch keine angelegt.</p><button class="lk" data-go="ziele">Gewohnheit anlegen</button>';
        return hd('Gewohnheiten', l.length ? `${l.filter(on).length} von ${l.length}` : 'Heute keine fällig') + `<div class="hb">${l.map(h => { const s = streak(h); return `<button data-a="hab" data-id="${esc(h.id)}" data-k="${k}" aria-pressed="${on(h)}"><i>${tick}</i><span>${esc(h.name)}</span><small>${s ? s + '× in Folge' : 'Starte heute'}</small></button>`; }).join('')}</div>`;
      }
    },
    stimmung: {
      name: 'Stimmung und Energie', off: true, html() {
        const d = day(S.view), row = (f, l) => `<div class="mo"><span>${l}</span>${[1, 2, 3, 4, 5].map(n => `<button data-a="${f}" data-n="${n}" aria-label="${l} ${n} von 5" aria-pressed="${d[f] === n}">${n}</button>`).join('')}</div>`;
        return hd('Wie geht es dir?') + row('mood', 'Stimmung') + row('energy', 'Energie');
      }
    },
    ziele: {
      name: 'Ziele', off: true, html() {
        if (!S.goals.length) return hd('Ziele') + '<p>Noch kein Ziel angelegt.</p><button class="lk" data-go="ziele">Ziel anlegen</button>';
        return hd('Ziele') + S.goals.map(g => { const s = g.steps || [], p = s.length ? Math.round(s.filter(x => x.done).length / s.length * 100) : 0; return `<div class="gz"><span>${esc(g.title)}</span><b>${p} %</b><i><u style="width:${p}%"></u></i></div>`; }).join('');
      }
    }
  };
  // Text, Tag und Uhrzeit eines Eintrags ändern
  const more = (id, dated) => `<div class="more">${E.notiz(S.items.find(i => i.id === id)?.notiz)}${E.mehr(S.items.find(i => i.id === id))}<button data-ae="${esc(id)}">Ändern</button><button data-mv="${dated ? 'morgen' : 'heute'}" data-id="${esc(id)}">${dated ? 'Einen Tag später' : 'Auf diesen Tag legen'}</button>${dated ? `<button data-mv="liste" data-id="${esc(id)}">Ohne Datum</button>` : ''}<button data-a="del" data-id="${esc(id)}">Löschen</button></div>`;

  const root = document.createElement('section');
  root.id = 'heute';
  document.querySelector('main').before(root);
  const els = Object.fromEntries(Object.keys(TILES).map(id => { const e = document.createElement('section'); e.className = 'tile t-' + id; return [id, e]; }));

  /* ---- Anordnung ---- */
  const LAY = 'np:layout'; // „np:“, damit die Anordnung mit ins Backup kommt
  const ORDER = ['wetter', 'gruss', 'rest', 'tage', 'satz', 'neu', 'monat', 'plan', 'tag', 'liste', 'gewohnheiten', 'erholung', 'verlauf', 'wasser', 'training', 'route', 'stimmung', 'ziele'];
  const FIXED = ['cConnect', 'cData', 'cKacheln']; // nicht ausblendbar, sonst käme man nicht mehr heran
  const readLay = () => { try { return JSON.parse(localStorage.getItem(LAY)) || {}; } catch { return {}; } };
  const ranks = app.TABS.flatMap(x => x[2]), rank = id => { const i = ranks.indexOf(id); return i < 0 ? 99 : i; };
  const cards = t => [...document.querySelectorAll('main .card')].filter(c => app.tabOf(c.id) === t).sort((a, b) => rank(a.id) - rank(b.id));
  // Gespeicherte Reihenfolge; neue Kacheln landen dort, wo sie in der Vorgabe stehen
  function lay(t) {
    const saved = readLay()[t], ids = t === 'heute' ? ORDER : cards(t).map(c => c.id);
    const off = saved ? saved.off : ids.filter(i => TILES[i]?.off);
    const order = (saved?.order || []).slice();
    ids.forEach((id, i) => { if (!order.includes(id)) { const before = order.indexOf(ids[i - 1]); order.splice(i ? before + 1 : 0, 0, id); if (saved && TILES[id]?.off) off.push(id); } });
    return { order: order.filter(i => ids.includes(i)), off: off.filter(i => !FIXED.includes(i)) };
  }
  const saveLay = (t, v) => localStorage.setItem(LAY, JSON.stringify({ ...readLay(), [t]: v }));

  // Einmalig bei eigener Anordnung: Training und Strecke nach „Körper“, Tagesplan direkt hinter den Kalender
  { const l = readLay(); if (l.heute && !l.koerperTraining) { l.heute.off = [...new Set([...(l.heute.off || []), 'training', 'route'])]; const o = l.heute.order; if (o?.includes('monat') && o.includes('plan')) { o.splice(o.indexOf('plan'), 1); o.splice(o.indexOf('monat') + 1, 0, 'plan'); } l.koerperTraining = true; localStorage.setItem(LAY, JSON.stringify(l)); } }
  // Einmalig: „Heute“ zeigt nichts mehr doppelt. Erholung und Wasser stehen unter „Körper“, die Tagesliste steckt im Tagesplan
  { const l = readLay(); if (!l.kurz) { if (l.heute) { const o = l.heute.off || []; l.heute.off = [...new Set([...o, 'erholung', 'wasser', ...(o.includes('plan') ? [] : ['tag'])])]; } l.kurz = l.koerperTraining = true; localStorage.setItem(LAY, JSON.stringify(l)); } }
  const body = { erholung: 'cErh', training: 'cTrain', route: 'cRoute' };
  for (const [id, card] of Object.entries(body)) {
    const c = document.createElement('section');
    c.className = 'card tile t-' + id;
    c.id = card;
    document.querySelector('main').append(c);
  }
  function paintBody() {
    for (const [id, card] of Object.entries(body)) { const c = $(card), h = id === 'erholung' && !iv.connected() ? '' : TILES[id].html(); if (c.last !== h) { c.last = h; c.innerHTML = h; } }
  }

  /* ---- Einrasten: immer so viele Kacheln je Bildschirm, wie ganz hineinpassen ---- */
  function pages() {
    const doc = document.documentElement, phone = app.tab() === 'heute' && mHandy.matches && !tablet() && !document.body.classList.contains('editing');
    doc.classList.toggle('rasten', phone);
    if (!phone) return;
    if (document.activeElement?.matches('input,textarea')) return; // Tastatur offen: nichts verschieben
    // Echte Bildschirmhöhe von der Leiste unten ablesen, das iPhone meldet als Web-App eine zu kleine
    const bar = $('tabs'), V = Math.round(bar.getBoundingClientRect().bottom + parseFloat(getComputedStyle(bar).bottom));
    if (doc.style.getPropertyValue('--hoch') !== V + 'px') doc.style.setProperty('--hoch', V + 'px');
    const cs = getComputedStyle(doc), top = parseFloat(cs.scrollPaddingTop) || 0, bottom = parseFloat(cs.scrollPaddingBottom) || 0, H = V - top - bottom;
    const gap = parseFloat(getComputedStyle(root).rowGap) || 0, own = g => g === els.plan || g === els.monat;
    const begin = root.getBoundingClientRect().top + scrollY;
    const edge = (g, k) => parseFloat(getComputedStyle(g)[k]) || 0; // eigene Ränder der Kacheln mitrechnen
    const tall = l => l.reduce((n, g) => n + g.offsetHeight + gap + edge(g, 'marginTop') + edge(g, 'marginBottom'), -gap);
    // Kacheln auf Seiten verteilen, Kalender und Tagesplan bekommen je eine eigene
    let list = [[]];
    for (const g of root.children) {
      if (!g.offsetHeight) continue;
      const l = list.at(-1), room = list.length > 1 ? H : V - bottom - begin;
      if (l.length && (own(g) || own(l[0]) || tall([...l, g]) > room + 1)) list.push([g]); else l.push(g);
    }
    // Eine einzelne flache Kachel bekommt keine eigene Seite
    list = list.reduce((r, l) => { const p = r.at(-1); if (p && !own(p[0]) && !own(l[0]) && tall(l) < 130) p.push(...l); else r.push(l); return r; }, []);
    list.forEach((l, n) => l.forEach((g, i) => {
      g.classList.toggle('halt', !!n && !i && own(g));
    }));
  }
  // Ändert eine Kachel ihre Größe, verschieben sich auch die Seiten
  let later = 0;
  const messen = () => { cancelAnimationFrame(later); later = requestAnimationFrame(() => { pages(); lock(); }); };
  const sizes = new ResizeObserver(messen);
  const pad = () => { const cs = getComputedStyle(document.documentElement); return [parseFloat(cs.scrollPaddingTop) || 0, parseFloat(cs.scrollPaddingBottom) || 0]; };
  function lock() {
    const s = els.plan.querySelector('.zs');
    if (!s?.clientHeight) return;
    const r = s.getBoundingClientRect(), [top, bottom] = pad(), V = parseFloat(document.documentElement.style.getPropertyValue('--hoch')) || innerHeight;
    els.plan.classList.toggle('zu', r.height < V - top - bottom && (r.top < top - 24 || r.bottom > V - bottom + 24));
  }
  // Nach dem Scrollen gleitet eine fast erreichte Seite an ihren Platz, aber nur in Scrollrichtung, nie zurück
  let lastY = scrollY, way = 0, hand = false, touch = false, rest = 0;
  function dock() {
    lock();
    if (touch) return;
    const own = hand; // gilt nur für die Geste, die gerade zu Ende ging
    hand = false;
    if (!own || !way || !document.documentElement.classList.contains('rasten') || document.activeElement?.matches('input,textarea')) return;
    const [top] = pad();
    for (const g of root.querySelectorAll('.halt')) {
      const d = g.getBoundingClientRect().top - top;
      if (d * way > 1 && Math.abs(d) < 130) return scrollTo({ top: scrollY + d, behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth' });
    }
  }
  const quiet = () => { clearTimeout(rest); rest = setTimeout(dock, 120); };
  addEventListener('scroll', () => { if (scrollY !== lastY) { way = Math.sign(scrollY - lastY); lastY = scrollY; } quiet(); }, { passive: true });
  addEventListener('touchstart', () => { touch = hand = true; way = 0; }, { passive: true });
  for (const t of ['touchend', 'touchcancel']) addEventListener(t, e => { touch = e.touches.length > 0; quiet(); }, { passive: true });
  for (const e of Object.values(els)) sizes.observe(e);
  addEventListener('focusout', messen);
  addEventListener('resize', () => { if (!document.activeElement?.matches('input,textarea')) soon(); });

  let shape = '';
  function paint() {
    if (zeit.busy()) return;
    iv.ensureWeek(monday(S.view));
    const { order, off } = lay('heute');
    for (const id of ['plan', 'monat']) root.classList.toggle('mit' + id, !off.includes(id)); // auf dem Tablet bekommen sie eigene Spalten
    const shown = order.filter(id => {
      if (off.includes(id)) return false;
      const e = els[id], h = TILES[id].once && e.innerHTML ? e.last : TILES[id].html();
      if (h !== e.last) {
        const box = e.querySelector('.zs')?.scrollTop, act = e.contains(document.activeElement) && document.activeElement.id, val = [...e.querySelectorAll('input[id],select[id]')].map(i => [i.id, i.type === 'checkbox' ? 'checked' : 'value', i.type === 'checkbox' ? i.checked : i.value]);
        if (e.querySelector('.zs')?.clientHeight === 0) zeit.recenter(); // unsichtbar geht das Scrollen verloren
        e.last = h;
        e.innerHTML = h;
        if (box != null && e.querySelector('.zs')) e.querySelector('.zs').scrollTop = box;
        for (const [i, f, v] of val) { const n = e.querySelector('#' + i); if (n) n[f] = v; }
        if (act) $(act)?.focus();
      }
      return !!h;
    });
    // Zwei schmale Kacheln nebeneinander, eine einzelne wird breit
    const groups = [];
    for (let i = 0; i < shown.length; i++) {
      const a = TILES[shown[i]], b = TILES[shown[i + 1]];
      groups.push(a.half && b?.half ? [shown[i], shown[++i]] : [shown[i]]);
    }
    const sig = JSON.stringify(groups);
    if (sig !== shape) {
      shape = sig;
      const strahl = els.plan.querySelector('.zs'), at = strahl?.scrollTop; // Umhängen setzt das Scrollen zurück
      root.replaceChildren(...groups.map(g => {
        if (g.length === 1) return els[g[0]];
        const p = document.createElement('div');
        p.className = 'pair';
        p.style.gridTemplateColumns = g.map(id => `minmax(0,${TILES[id].half}fr)`).join(' ');
        p.append(...g.map(id => els[id]));
        return p;
      }));
      if (strahl) strahl.scrollTop = at;
    }
    head();
    messen(); // einmal je Bild, auch wenn mehrmals gezeichnet wird
    paintBody();
    zeit.after(els.plan);
    if (els.verlauf.isConnected && !els.verlauf.querySelector('.fd')?.textContent) window.fitness.settle();
  }
  function head() {
    const d = pk(S.view), t = app.tab(), isT = S.view === todayK();
    document.querySelector('header h1').textContent = t === 'heute' ? `${WD[d.getDay()]}, ${d.getDate()}. ${MON[d.getMonth()]}` : app.TABS.find(x => x[0] === t)[1];
    $('todayBtn').hidden = isT;
    document.body.dataset.tab = t;
    for (const id of ['prev', 'next']) $(id).hidden = true; // geblättert wird in den Karten und durch Wischen
    $('editBtn').hidden = ed.hidden; // Anpassen beginnt in den Einstellungen, hier schließt man es nur
  }
  function arrange(t) {
    if (t === 'heute') return;
    const { order, off } = lay(t);
    cards(t).forEach(c => { c.style.order = order.indexOf(c.id); c.classList.toggle('off', off.includes(c.id)); });
  }

  /* ---- Bearbeitungsmodus ---- */
  const ed = document.createElement('section');
  ed.id = 'edit';
  ed.hidden = true;
  root.before(ed);
  const eb = document.createElement('button');
  eb.id = 'editBtn';
  eb.className = 'ib';
  eb.setAttribute('aria-label', 'Anpassen beenden');
  eb.hidden = true;
  eb.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></svg>';
  document.querySelector('header .nav').append(eb);
  eb.onclick = () => ed.hidden ? openEdit() : closeEdit();
  const title = id => TILES[id]?.name || $(id)?.querySelector('h2')?.textContent || id;
  function openEdit(focus) {
    const t = app.tab(), { order, off } = lay(t);
    ed.innerHTML = `<div class="eh"><h2>Kacheln anpassen</h2><button class="done" id="edDone">Fertig</button></div>
      <p>Zum Verschieben am Griff ziehen. Mit dem Schalter blendest du Kacheln ein oder aus.</p>
      <ul>${order.map(id => `<li data-id="${id}" class="e-${id}${off.includes(id) ? ' off' : ''}"><button class="grip" aria-label="${esc(title(id))} verschieben, Pfeiltasten hoch und runter"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9h14M5 15h14"/></svg></button><span>${esc(title(id))}</span>${FIXED.includes(id) ? '<small>immer sichtbar</small>' : `<button class="sw" role="switch" aria-checked="${!off.includes(id)}" aria-label="${esc(title(id))} anzeigen"></button>`}</li>`).join('')}</ul>
      <button class="lk" id="edReset">Standard wiederherstellen</button>`;
    ed.hidden = false;
    head();
    document.body.classList.add('editing');
    pages();
    scrollTo(0, 0);
    if (focus) ed.querySelector(`[data-id="${focus}"] .grip`)?.focus();
  }
  function closeEdit() {
    if (ed.hidden) return;
    ed.hidden = true;
    document.body.classList.remove('editing');
    head();
    paint();
    arrange(app.tab());
  }
  function store() {
    const li = [...ed.querySelectorAll('li')];
    saveLay(app.tab(), { order: li.map(l => l.dataset.id), off: li.filter(l => l.classList.contains('off')).map(l => l.dataset.id) });
  }
  ed.onclick = e => {
    if (e.target.id === 'edDone') return closeEdit();
    if (e.target.id === 'edReset') { const l = readLay(); delete l[app.tab()]; localStorage.setItem(LAY, JSON.stringify(l)); cards(app.tab()).forEach(c => { c.style.order = ''; }); return openEdit(); }
    const s = e.target.closest('.sw');
    if (s) { const on = s.getAttribute('aria-checked') !== 'true'; s.setAttribute('aria-checked', on); s.closest('li').classList.toggle('off', !on); store(); }
  };
  ed.onkeydown = e => {
    const li = e.target.closest('.grip')?.closest('li'), up = e.key === 'ArrowUp';
    if (!li || (!up && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const n = up ? li.previousElementSibling : li.nextElementSibling;
    if (n) { up ? n.before(li) : n.after(li); store(); e.target.focus(); }
  };
  ed.addEventListener('pointerdown', e => {
    const g = e.target.closest('.grip');
    if (!g || e.button) return;
    e.preventDefault();
    const li = g.closest('li');
    let y = e.clientY;
    li.classList.add('drag');
    const move = ev => {
      let dy = ev.clientY - y;
      const p = li.previousElementSibling, n = li.nextElementSibling;
      // Position ohne die eigene Verschiebung messen
      const mid = li.offsetTop + li.offsetHeight / 2 + dy;
      if (p && mid < p.offsetTop + p.offsetHeight / 2) { const o = li.offsetTop; p.before(li); y += li.offsetTop - o; }
      else if (n && mid > n.offsetTop + n.offsetHeight / 2) { const o = li.offsetTop; n.after(li); y += li.offsetTop - o; }
      dy = ev.clientY - y;
      li.style.transform = `translateY(${dy}px)`;
    };
    const end = () => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      li.classList.remove('drag');
      li.style.transform = '';
      store();
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });

  /* ---- Bedienung ---- */
  root.addEventListener('submit', e => {
    e.preventDefault();
    const r = eingabe.rein();
    if (!r) return;
    if ($('nMsg')) $('nMsg').textContent = r.wo;
    clearTimeout(root.msg);
    root.msg = setTimeout(() => { if ($('nMsg')) $('nMsg').textContent = ''; }, 4000);
  });
  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.rest) return auffangen(b.dataset.rest === 'heute');
    if (b.dataset.abend) return abschluss(b.dataset.abend === 'morgen');
    if (b.dataset.plan != null && b.dataset.was == null) { els.plan.scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'start' }); return; }
    if (b.dataset.turn) { turn(+b.dataset.turn); return; }
    if (b.dataset.view) { localStorage.setItem(VIEW, JSON.stringify(b.dataset.view)); paint(); return; }
    if (els.plan.contains(b)) zeit.click(els.plan, e);
    if (b.dataset.mt != null) { month = S.view.slice(0, 7); paint(); return; } // zurück zum Monat des gewählten Tages
    if (b.dataset.jahr) return window.zumJahr(+b.dataset.jahr);
    if (b.dataset.m) { turn(+b.dataset.m, els.monat); return; }
    if (b.dataset.a === 'go') setTimeout(loadTrain); // Woche im Tab „Woche“ nachladen
    if (b.dataset.ae) return E.oeffne(b.dataset.ae, b.dataset.nz != null);
    if (b.dataset.open) { openId = openId === b.dataset.open ? '' : b.dataset.open; paint(); }
    if (b.dataset.mv) {
      const i = S.items.find(x => x.id === b.dataset.id);
      if (!i) return;
      const undo = E.setze(i, b.dataset.mv === 'morgen' ? { date: key(addD(pk(i.date), 1)) } : b.dataset.mv === 'heute' ? { date: S.view } : { date: null, time: '' });
      openId = '';
      render();
      toast(i.date ? `Auf ${window.neu.tagName(i.date)} verschoben` : 'Liegt jetzt auf deiner Liste', undo);
    }
  });

  // Der Planer zeichnet nach jeder Änderung seine Karten neu, dann ziehen wir nach
  // Höchstens einmal je Bild, beim Start kommen die Daten sonst in einem Dutzend Schritten
  let queued = 0;
  const soon = () => { queued ||= requestAnimationFrame(() => { queued = 0; paint(); }); };
  // Nach einem Tipp sofort, sonst träfe ein schneller zweiter Tipp noch den alten Knopf
  let gestartet = false, dran = false;
  addEventListener('load', () => setTimeout(() => { gestartet = true; }, 800));
  const gleich = () => { if (!gestartet) return soon(); if (!dran) { dran = true; queueMicrotask(() => { dran = false; paint(); }); } };
  const mo = new MutationObserver(gleich);
  ['tList', 'inbox', 'week', 'habits', 'body', 'energy', 'goals'].forEach(id => mo.observe($(id), { childList: true }));
  addEventListener('intervals', soon);
  addEventListener('kalender', soon);
  let davor = '';
  addEventListener('tab', e => {
    const neu = e.detail !== davor;
    davor = e.detail;
    closeEdit();
    arrange(e.detail);
    head();
    if (e.detail !== 'heute') return messen();
    if (!els.plan.querySelector('.zs')?.scrollTop) zeit.recenter();
    neu && document.readyState !== 'loading' ? paint() : soon(); // beim Start und ohne Wechsel reicht einmal je Bild
  });
  if (iv.connected()) iv.form().then(f => { if (f) form = f; soon(); });
  if (iv.connected()) iv.route().then(r => { route = r; soon(); });
  if (iv.connected()) addEventListener('auffrischen', () => {
    iv.form().then(f => { if (f) { form = f; dispatchEvent(new CustomEvent('form', { detail: f })); soon(); } });
    iv.route().then(r => { if (r) { route = r; soon(); } });
  });
  /* ---- Wischen: Seite umblättern oder Aufgabe löschen ---- */
  const calm = matchMedia('(prefers-reduced-motion:reduce)');
  function flip(dir) { const d = pk(month + '-01'); month = key(new Date(d.getFullYear(), d.getMonth() + dir, 1)).slice(0, 7); paint(); }
  // Die Wochenleiste blättert um sieben Tage
  const woche = dir => document.querySelector(`.t-tage [data-k]`) && (() => { const b = els.tage.firstElementChild; b.dataset.k = key(addD(pk(S.view), dir * 7)); b.click(); })();
  function turn(dir, el = els.plan) {
    const go = () => el === els.monat ? flip(dir) : el === els.tage ? woche(dir) : hold(el, () => $(dir > 0 ? 'next' : dir < 0 ? 'prev' : 'todayBtn').click());
    if (!dir || calm.matches) { el.style.transform = ''; go(); return; }
    const from = el.style.transform || 'none', away = `perspective(900px) translateX(${-dir * 60}%) rotateY(${dir * 28}deg)`;
    el.animate([{ transform: from, opacity: 1 }, { transform: away, opacity: 0 }], { duration: 130, easing: 'cubic-bezier(.3,.5,.7,1)' }).finished.then(() => {
      el.style.transform = '';
      go();
      el.animate([{ transform: `perspective(900px) translateX(${dir * 40}%) rotateY(${-dir * 18}deg)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' });
    });
  }
  function remove(id) {
    const i = S.items.find(x => x.id === id);
    if (!i) return;
    S.items = S.items.filter(x => x !== i);
    delItem(i);
    openId = '';
    render();
    toast('Gelöscht: ' + i.text.slice(0, 40), () => { S.items.push(i); saveItem(i); render(); });
  }
  root.addEventListener('pointerdown', e => {
    const tile = e.target.closest('.t-plan,.t-liste,.t-monat,.t-tag,.t-tage');
    if (!tile || e.pointerType === 'mouse' || e.target.closest('input,.zb.sel:not(.fix)')) return;
    const own = e.target.closest('[data-sw],.zb.item'), id = own?.dataset.sw || own?.dataset.b, x0 = e.clientX, y0 = e.clientY, t0 = Date.now();
    let mode = '', dx = 0, red = null, OW = 0, OL = 0; // Maße nur einmal lesen, nicht bei jeder Bewegung
    // Die rote Fläche füllt genau die Lücke, die der Eintrag freigibt
    const show = way => {
      const w = Math.max(0, Math.min(OW, way - 8));
      Object.assign(red.style, { left: OL + OW - w + 'px', width: w + 'px' });
      red.classList.toggle('weit', w > 120);
    };
    const move = ev => {
      if (ev.pointerId !== e.pointerId) return;
      dx = ev.clientX - x0;
      if (!mode) {
        if (Math.abs(ev.clientY - y0) > 10 && Math.abs(ev.clientY - y0) > Math.abs(dx)) return end(ev);
        if (Math.abs(dx) < 12) return;
        mode = own && dx < 0 ? 'del' : tile !== els.liste ? 'page' : 'none';
        if (mode === 'del') {
          OW = own.offsetWidth; OL = own.offsetLeft;
          red = document.createElement('div');
          red.className = 'swdel';
          red.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg><span>Löschen</span>';
          Object.assign(red.style, { top: own.offsetTop + 'px', height: own.offsetHeight + 'px' });
          own.before(red);
          own.classList.add('swiping');
        }
      }
      if (mode === 'del') { own.style.transform = `translateX(${Math.min(0, dx)}px)`; show(-dx); red.classList.toggle('ab', -dx > OW * .35); }
      if (mode === 'page') tile.style.transform = `perspective(900px) translateX(${dx * .8}px) rotateY(${-dx * .05}deg)`;
    };
    const end = ev => {
      if (ev.pointerId !== e.pointerId) return;
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      if (!mode) return;
      const fast = Math.abs(dx) / (Date.now() - t0) > .5 && Math.abs(dx) > 40, up = ev.type === 'pointerup';
      // Der Klick nach dem Wischen soll nichts auslösen
      const stop = c => { c.stopPropagation(); c.preventDefault(); };
      addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', stop, { capture: true }), 60);
      if (mode === 'page') {
        if (up && (fast || Math.abs(dx) > tile.offsetWidth * .25)) return turn(dx < 0 ? 1 : -1, tile);
        if (!calm.matches) tile.animate([{ transform: tile.style.transform }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' });
        tile.style.transform = '';
      }
      if (mode === 'del') {
        const gone = up && (fast || -dx > OW * .35), from = Math.max(0, -dx), to = gone ? innerWidth : 0, t = performance.now(), ms = calm.matches ? 0 : 200;
        const done = () => {
          red.remove();
          own.classList.remove('swiping');
          own.style.transform = '';
          if (!gone) return;
          // Die Einträge darunter rücken weich nach
          const list = own.matches('li') && own.parentElement, n = list ? [...list.children].indexOf(own) : 0, gap = own.offsetHeight + (list && parseFloat(getComputedStyle(list).rowGap) || 0);
          remove(id);
          if (list && ms) [...tile.querySelectorAll('ul>li')].slice(n).forEach(l => l.animate([{ transform: `translateY(${gap}px)` }, { transform: 'none' }], { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' }));
        };
        const step = now => {
          if (!own.isConnected) return gone ? remove(id) : undefined;
          const p = ms ? Math.min(1, Math.max(0, now - t) / ms) : 1, way = from + (to - from) * (1 - (1 - p) ** 3);
          own.style.transform = `translateX(${-way}px)`;
          show(way);
          p < 1 ? requestAnimationFrame(step) : done();
        };
        step(t);
      }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  });
  // Minuten und „jetzt“ laufen mit
  // Einträge mit Uhrzeit haken sich ab, sobald sie vorbei sind. Wer den Haken wieder wegnimmt, behält recht, bis sich die Zeit ändert
  function vorbei() {
    if (document.querySelector('.wz')) return; // gerade wird gezogen
    const ab = key(addD(pk(todayK()), -7)), jetzt = Date.now(), neu = S.items.filter(i => {
      if (!i.date || !/^\d\d:\d\d$/.test(i.time || '') || i.done || i.todo || i.date < ab || i.auto === marke(i)) return false;
      const e = pk(i.date);
      e.setHours(+i.time.slice(0, 2), +i.time.slice(3) + (i.dur || 30));
      return +e <= jetzt;
    });
    neu.forEach(i => { i.done = true; i.auto = marke(i); saveItem(i); });
    if (neu.length) { render(); soon(); }
  }
  const marke = E.marke;
  vorbei();
  setInterval(() => { if (document.visibilityState === 'visible') vorbei(); }, 20e3);
  setInterval(() => { if (document.visibilityState === 'visible' && app.tab() === 'heute') paint(); }, 20e3);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { vorbei(); paint(); } });
  addEventListener('wetter', soon);
  addEventListener('fitness', () => { soon(); window.fitness.settle(); });
  addEventListener('zurueck', () => { zeit.recenter(); paint(); });
  zeit.bind(els.plan);
  arrange(app.tab());
  paint();
  // Die Kachel zur Eingabe wird nur einmal gezeichnet, auch wenn sie ausgeblendet ist
  if (!els.neu.innerHTML) { els.neu.innerHTML = els.neu.last = TILES.neu.html(); }
  eingabe = window.neu.wire(els.neu, () => S.view > todayK() ? S.view : todayK());
  document.addEventListener('click', e => { const k = e.target.closest?.('[data-kacheln]'); if (k) { app.show(k.dataset.kacheln); openEdit(); } });
})();
