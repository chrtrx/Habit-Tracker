// Versteht kurze Eingaben wie „Zahnarzt Freitag 14:30“, „Kino 3. Januar 20 Uhr“ oder „Sport 18-19:30 Uhr“.
// Auch „Müll jeden Montag“, „Sport werktags 7 Uhr“ oder „Anruf in 2 Stunden“.
// Liefert { text, date: 'YYYY-MM-DD' | null, time: 'HH:MM' | '', dur: Minuten | 0, reg: Wiederholung | null (siehe eintrag.js) }.
window.lies = (roh, jetzt = new Date()) => {
  const WD = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'], KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
  const two = n => String(n).padStart(2, '0'), key = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()), plus = n => key(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + n));
  let t = ' ' + roh.trim().replace(/\s+/g, ' ') + ' ', date = null, time = '', dur = 0, reg = null, zwoelf = 0;
  // Trefferstelle nur entfernen, wenn sie wirklich etwas ergibt
  const take = (re, use) => { const m = t.match(re); if (!m || use(m) === false) return false; t = t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length); return true; };
  // Gibt es den Tag nicht (31.2.), bleibt der Text stehen. Ohne Jahr zählt der nächste solche Tag.
  const tag = (d, m, y) => {
    const real = j => { const x = new Date(j, m - 1, d); return x.getMonth() === m - 1 && x.getDate() === +d ? x : null; };
    let x = y ? real(+y < 100 ? 2000 + +y : +y) : null;
    if (!y) for (let i = 0; i < 9 && !x; i++) { const c = real(heute.getFullYear() + i); if (c && c >= heute) x = c; }
    if (!x) return false;
    date = key(x);
  };
  const am = '(?:bis zum |bis |am |den |ab )?', dow = d => (d.getDay() + 6) % 7;
  /* Wiederholungen zuerst, sonst bliebe „jeden“ übrig */
  const TAG = `${WD.map(w => w + 's?').join('|')}|mo|di|mi|do|fr|sa|so`, nr = x => { x = x.toLowerCase(); return KURZ.findIndex(k => x.startsWith(k.toLowerCase())); };
  const ab = tage => { for (let i = 0; i < 7; i++) if (tage.includes((dow(heute) + i) % 7)) return plus(i); };
  const woche = (tage, n) => { reg = { art: 'woche', tage: [...new Set(tage)].sort(), ...(n > 1 ? { n } : {}) }; date = ab(reg.tage); };
  const liste = `(${TAG})((?:(?:, ?| und | & | ?\\+ ?)(?:jeden )?(?:${TAG}))*)`, alleTage = m => (m[1] + m[2]).split(/, ?| und | & | ?\+ ?/i).map(x => nr(x.replace(/^jeden /i, '')));
  take(/\s(?:täglich|jeden tag)(?=[\s,])/i, () => woche([0, 1, 2, 3, 4, 5, 6]))
    || take(/\s(?:werktags|jeden werktag|wochentags|mo(?:ntag)?(?: ?- ?| ?– ?| bis )fr(?:eitag)?)(?=[\s,])/i, () => woche([0, 1, 2, 3, 4]))
    || take(/\s(?:am wochenende jeweils|jedes wochenende)(?=[\s,])/i, () => woche([5, 6]))
    || take(new RegExp(`\\s(?:alle (?:2|zwei) wochen|jeden zweiten|alle 14 tage)(?: am| immer)? (${TAG})(?=[\\s,])`, 'i'), m => woche([nr(m[1])], 2))
    || take(/\s(?:alle (?:2|zwei) wochen|alle 14 tage)(?=[\s,])/i, () => { woche([dow(heute)], 2); })
    || take(new RegExp(`\\sjeden ${liste}(?=[\\s,])`, 'i'), m => woche(alleTage(m)))
    || take(new RegExp(`\\s(?:immer )?(${WD.map(w => w + 's').join('|')})((?:(?:, ?| und )(?:${WD.map(w => w + 's').join('|')}))*)(?=[\\s,])`, 'i'), m => woche(alleTage(m)))
    || take(/\s(?:wöchentlich|jede woche)(?=[\s,])/i, () => { reg = { art: 'woche', tage: null }; })
    || take(/\s(?:monatlich|jeden monat)(?: am (\d{1,2})\.)?(?=[\s,])/i, m => { if (m[1] && !(+m[1] >= 1 && +m[1] <= 31)) return false; reg = { art: 'monat', tag: +m[1] || 0 }; })
    || take(/\s(?:jährlich|jedes jahr)(?=[\s,])/i, () => { reg = { art: 'jahr' }; });
  // „in 2 Stunden“ ist eine Uhrzeit, keine Dauer
  take(/\sin (\d{1,3}|einer|einem|zwei|drei|einer halben|einer dreiviertel) ?(stunden?|std\.?|h|minuten?|min\.?)(?=[\s,])/i, m => {
    const w = m[1].toLowerCase(), n = { einer: 1, einem: 1, zwei: 2, drei: 3, 'einer halben': .5, 'einer dreiviertel': .75 }[w] ?? +w, x = new Date(+jetzt + n * (/^m/i.test(m[2]) ? 1 : 60) * 6e4);
    date = key(x); time = two(x.getHours()) + ':' + two(x.getMinutes());
  });
  if (!date) take(new RegExp(`\\s${am}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2}(?![:.]?\\d| ?uhr))?(?=[\\s,])`, 'i'), m => tag(m[1], +m[2], m[3]))
    || take(new RegExp(`\\s${am}(\\d{1,2})\\. ?(jan|feb|mär|maerz|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zä]*\\.?(?: (\\d{4}))?(?=[\\s,])`, 'i'), m => tag(m[1], MON.indexOf(m[2].toLowerCase().replace('maerz', 'mär')) + 1, m[3]))
    || take(/\sin (\d{1,3}|einem|einer|zwei|drei) (tag|woche)(?:en|n)?(?=[\s,])/i, m => { const n = { einem: 1, einer: 1, zwei: 2, drei: 3 }[m[1].toLowerCase()] ?? +m[1]; date = plus(n * (/^w/i.test(m[2]) ? 7 : 1)); })
    // „Montag morgen“ meint den Montag, nicht morgen
    || take(new RegExp(`\\s${am}(nächsten |nächste |kommenden )?(${WD.join('|')})(?=[\\s,])`, 'i'), m => { let n = (WD.indexOf(m[2].toLowerCase()) - (heute.getDay() + 6) % 7 + 7) % 7; if (m[1] && !n) n = 7; date = plus(n); })
    || take(/\s(übermorgen|uebermorgen|heute|(?<!guten )morgen)(?=[\s,])/i, m => { const w = m[1].toLowerCase(); date = plus(w === 'heute' ? 0 : w === 'morgen' ? 1 : 2); })
    // Kürzel nur, wenn danach kein kleines Wort kommt: „So Brunch“ ja, „So viel zu tun“ nein
    || take(/\s(am )?(Mo|Di|Mi|Do|Fr|Sa|So)(\.?)(?=[\s,](?! ?$)|\s$)/, m => {
      const danach = t.slice(m.index + m[0].length).trim();
      if (m[2] === 'Fr' && m[3] && !m[1] && /^\p{Lu}[\p{L}-]+( \p{Ll}[\p{L}]*)* \p{Ll}+(en|ern|eln)$/u.test(danach)) return false; // „Fr. Müller anrufen“ ist eine Frau, kein Freitag
      if (!m[1] && !m[3] && /^\p{Ll}/u.test(danach) && !/^(um|ab|von|früh|abend|mittag|halb)\b/.test(danach)) return false;
      date = plus((KURZ.indexOf(m[2]) - (heute.getDay() + 6) % 7 + 7) % 7);
    });

  // „heute Abend“, „um 8 abends“, „3 Uhr nachmittags“: Zahlen bis 11 meinen dann die zweite Tageshälfte
  const spaet = t.match(/\s(abends?|nachmittags?|nachts)(?=[\s,])/i);
  if (spaet && (date || /\d/.test(t))) zwoelf = /^nacht/i.test(spaet[1]) ? 0 : 1;

  const min = (h, m) => +h < 24 && +(m || 0) < 60 ? +h * 60 + +(m || 0) : null, hm = m => two(Math.floor(m / 60)) + ':' + two(m % 60);
  const Z = '(\\d{1,2})(?:[:.](\\d{2}))?';
  const spanne = m => { const a = min(m[1], m[2]); let b = m[3] === '24' && !+(m[4] || 0) ? 1440 : min(m[3], m[4]); if (a == null || b == null || a === b) return false; if (b < a) b += 1440; time = hm(a); dur = b - a; };
  const um = m => { const a = min(m[1], m[2]); if (a == null) return false; time = hm(a); };
  if (!time) take(new RegExp(`\\s(?:um |von )?${Z} ?(?:-|–|bis) ?${Z} ?(?:uhr|h)(?=[\\s,])`, 'i'), spanne)
    || take(/\s(?:um |von )?(\d{1,2}):(\d{2}) ?(?:uhr )?(?:-|–|bis) ?(\d{1,2})(?::(\d{2}))?(?=[\s,])/i, spanne)
    || take(/\s(?:um )?halb (\d{1,2})(?: uhr)?(?=[\s,])/i, m => { if (!(+m[1] >= 1 && +m[1] <= 24)) return false; time = hm(+m[1] * 60 - 30); })
    || take(new RegExp(`\\s(?:um |ab )?${Z} ?uhr(?=[\\s,])`, 'i'), um)
    || take(/\s(?:um |ab )?(\d{1,2}):(\d{2})(?=[\s,])/i, um)
    // „14h“ ist eine Uhrzeit, „2h“ eine Dauer
    || take(/\s(?:um |ab )?(1[3-9]|2[0-3])(?::(\d{2}))?h(?=[\s,])/i, um)
    || take(/\sum (\d{1,2})(?=[\s,])/i, um);
  if (zwoelf && time && +time.slice(0, 2) < 12 && +time.slice(0, 2) > 0) time = two(+time.slice(0, 2) + 12) + time.slice(2);
  if (time && spaet) t = t.replace(spaet[0], ' ');
  // Eine Dauer verschwindet nur dann aus dem Text, wenn auch eine Uhrzeit dabei ist
  const d = t.match(/\s(?:für )?(\d{1,3}(?:[.,]\d)?) ?(h|std\.?|stunden?|min\.?|minuten?)(?=[\s,])/i);
  if (d && !dur) {
    const n = Math.round(parseFloat(d[1].replace(',', '.')) * (/^m/i.test(d[2]) ? 1 : 60));
    if (n >= 5 && n <= 1440) { dur = n; if (time) t = t.replace(d[0], ' '); }
  }
  // Wiederholung ohne Tag beginnt am genannten Datum, sonst heute
  if (reg) {
    const d = date ? new Date(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8)) : heute;
    if (reg.art === 'woche') reg.tage ||= [dow(d)];
    else if (reg.art === 'jahr') Object.assign(reg, { tag: d.getDate(), monat: d.getMonth() + 1 });
    else if (!reg.tag) reg.tag = d.getDate();
    else if (!date) for (let i = 0; i < 62 && !date; i++) { const x = plus(i); if (+x.slice(8) === reg.tag) date = x; }
    date ||= key(heute);
  }
  const text = t.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim().replace(/^[,\s]+|[,\s]+$/g, '');
  return { text: text || roh.trim(), date, time, dur, reg };
};
