// Versteht kurze Eingaben wie „Zahnarzt Freitag 14:30“, „Kino 3. Januar 20 Uhr“ oder „Sport 18-19:30 Uhr“.
// Liefert { text, date: 'YYYY-MM-DD' | null, time: 'HH:MM' | '', dur: Minuten | 0 }.
window.lies = (roh, jetzt = new Date()) => {
  const WD = ['montag', 'dienstag', 'mittwoch', 'donnerstag', 'freitag', 'samstag', 'sonntag'], KURZ = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const MON = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
  const two = n => String(n).padStart(2, '0'), key = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const heute = new Date(jetzt.getFullYear(), jetzt.getMonth(), jetzt.getDate()), plus = n => key(new Date(heute.getFullYear(), heute.getMonth(), heute.getDate() + n));
  let t = ' ' + roh.trim().replace(/\s+/g, ' ') + ' ', date = null, time = '', dur = 0;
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
  const am = '(?:am |den |ab )?';
  take(new RegExp(`\\s${am}(\\d{1,2})\\.(\\d{1,2})\\.(\\d{4}|\\d{2}(?![:.]?\\d| ?uhr))?(?=[\\s,])`, 'i'), m => tag(m[1], +m[2], m[3]))
    || take(new RegExp(`\\s${am}(\\d{1,2})\\. ?(jan|feb|mär|maerz|apr|mai|jun|jul|aug|sep|okt|nov|dez)[a-zä]*\\.?(?: (\\d{4}))?(?=[\\s,])`, 'i'), m => tag(m[1], MON.indexOf(m[2].toLowerCase().replace('maerz', 'mär')) + 1, m[3]))
    || take(/\sin (\d{1,3}|einem|einer|zwei|drei) (tag|woche)(?:en|n)?(?=[\s,])/i, m => { const n = { einem: 1, einer: 1, zwei: 2, drei: 3 }[m[1].toLowerCase()] ?? +m[1]; date = plus(n * (/^w/i.test(m[2]) ? 7 : 1)); })
    // „Montag morgen“ meint den Montag, nicht morgen
    || take(new RegExp(`\\s${am}(nächsten |nächste |kommenden )?(${WD.join('|')})(?=[\\s,])`, 'i'), m => { let n = (WD.indexOf(m[2].toLowerCase()) - (heute.getDay() + 6) % 7 + 7) % 7; if (m[1] && !n) n = 7; date = plus(n); })
    || take(/\s(übermorgen|uebermorgen|heute|(?<!guten )morgen)(?=[\s,])/i, m => { const w = m[1].toLowerCase(); date = plus(w === 'heute' ? 0 : w === 'morgen' ? 1 : 2); })
    // Kürzel nur, wenn danach kein kleines Wort kommt: „So Brunch“ ja, „So viel zu tun“ nein
    || take(/\s(am )?(Mo|Di|Mi|Do|Fr|Sa|So)(\.?)(?=[\s,](?! ?$)|\s$)/, m => {
      const danach = t.slice(m.index + m[0].length).trim();
      if (!m[1] && !m[3] && /^\p{Ll}/u.test(danach) && !/^(um|ab|von|früh|abend|mittag|halb)\b/.test(danach)) return false;
      date = plus((KURZ.indexOf(m[2]) - (heute.getDay() + 6) % 7 + 7) % 7);
    });

  const min = (h, m) => +h < 24 && +(m || 0) < 60 ? +h * 60 + +(m || 0) : null, hm = m => two(Math.floor(m / 60)) + ':' + two(m % 60);
  const Z = '(\\d{1,2})(?:[:.](\\d{2}))?';
  const spanne = m => { const a = min(m[1], m[2]); let b = m[3] === '24' && !+(m[4] || 0) ? 1440 : min(m[3], m[4]); if (a == null || b == null || a === b) return false; if (b < a) b += 1440; time = hm(a); dur = b - a; };
  const ab = m => { const a = min(m[1], m[2]); if (a == null) return false; time = hm(a); };
  take(new RegExp(`\\s(?:um |von )?${Z} ?(?:-|–|bis) ?${Z} ?(?:uhr|h)(?=[\\s,])`, 'i'), spanne)
    || take(/\s(?:um |von )?(\d{1,2}):(\d{2}) ?(?:uhr )?(?:-|–|bis) ?(\d{1,2})(?::(\d{2}))?(?=[\s,])/i, spanne)
    || take(/\s(?:um )?halb (\d{1,2})(?: uhr)?(?=[\s,])/i, m => { if (!(+m[1] >= 1 && +m[1] <= 24)) return false; time = hm(+m[1] * 60 - 30); })
    || take(new RegExp(`\\s(?:um |ab )?${Z} ?uhr(?=[\\s,])`, 'i'), ab)
    || take(/\s(?:um |ab )?(\d{1,2}):(\d{2})(?=[\s,])/i, ab)
    || take(/\sum (\d{1,2})(?=[\s,])/i, ab);
  // Eine Dauer verschwindet nur dann aus dem Text, wenn auch eine Uhrzeit dabei ist
  const d = t.match(/\s(?:für )?(\d{1,3}(?:[.,]\d)?) ?(h|std\.?|stunden?|min\.?|minuten?)(?=[\s,])/i);
  if (d && !dur) {
    const n = Math.round(parseFloat(d[1].replace(',', '.')) * (/^m/i.test(d[2]) ? 1 : 60));
    if (n >= 5 && n <= 1440) { dur = n; if (time) t = t.replace(d[0], ' '); }
  }
  const text = t.replace(/\s+,/g, ',').replace(/\s+/g, ' ').trim().replace(/^[,\s]+|[,\s]+$/g, '');
  return { text: text || roh.trim(), date, time, dur };
};
