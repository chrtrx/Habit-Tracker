// Baut index.html aus dem Planer-Artifact: node build.mjs <pfad/zur/artifact.html>
// Der Planer selbst bleibt unverändert, die App-Schicht liegt in app.css / app.js.
import { readFileSync, writeFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) { console.error('Aufruf: node build.mjs <artifact.html>'); process.exit(1); }
let html = readFileSync(src, 'utf8');

function swap(re, to, name) {
  if (!re.test(html)) throw new Error('Nicht gefunden: ' + name + ' (Planer-Aufbau geändert?)');
  html = html.replace(re, () => to);
}

swap(/<meta name="viewport"[^>]*>/, '<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">', 'viewport');
swap(/<\/head>/, `<meta name="theme-color" content="#060507">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<meta name="apple-mobile-web-app-title" content="Planer">
<link rel="manifest" href="manifest.json">
<link rel="icon" href="icon-192.png">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="stylesheet" href="app.css">
<link rel="stylesheet" href="dunkel.css" id="dunkel">
<script src="modus.js"></script>
<script src="intervals.js"></script>
</head>`, 'head');
swap(/<\/body>/, '<script src="eingabe.js"></script>\n<script src="wetter.js"></script>\n<script src="fitness.js"></script>\n<script src="app.js"></script>\n<script src="koerper.js"></script>\n<script src="bereit.js"></script>\n<script src="kalender.js"></script>\n<script src="eintragen.js"></script>\n<script src="eintrag.js"></script>\n<script src="termin.js"></script>\n<script src="zeitstrahl.js"></script>\n<script src="neu.js"></script>\n<script src="heute.js"></script>\n<script src="woche.js"></script>\n<script src="ansichten.js"></script>\n<script src="einheit.js"></script>\n<script src="brett.js"></script>\n<script src="mindmap.js"></script>\n<script src="karte.js"></script>\n<script src="erinnern.js"></script>\n<script src="briefing.js"></script>\n<script src="geheim.js"></script>\n<script src="widget.js"></script>\n<script src="claude.js"></script>\n<script src="abgleich.js"></script>\n<script src="aufgaben.js"></script>\n<script src="geraete.js"></script>\n</body>', 'body');
// Speichern wartet kurz auf weitere Änderungen; beim Verlassen der App sofort schreiben
swap(/function save\(p,obj\)\{clearTimeout\(timers\[p\]\);timers\[p\]=setTimeout\(\(\)=>\{/, 'const offen=new Map();\nfor(const e of["pagehide","visibilitychange"])addEventListener(e,()=>{if(e==="pagehide"||document.hidden)for(const f of[...offen.values()])f()},true);\nfunction save(p,obj){clearTimeout(timers[p]);const jetzt=()=>{clearTimeout(timers[p]);offen.delete(p);', 'save');
swap(/neu laden'\)\)\},300\)\}/, "neu laden'))};offen.set(p,jetzt);timers[p]=setTimeout(jetzt,300)}", 'save, Ende');
swap(/function del\(p\)\{clearTimeout\(timers\[p\]\);/, 'function del(p){clearTimeout(timers[p]);offen.delete(p);', 'del');
// Meldungen ohne Rückweg zeigen auch keinen Knopf dafür
swap(/function toast\(msg,fn\)\{undoFn=fn;/, "function toast(msg,fn){undoFn=fn;$('undo').hidden=!fn;", 'toast');
// Wochen über den Monatswechsel nennen beide Monate
swap(/\$\('wTitle'\)\.textContent=`Woche \$\{kw\} · \$\{mon\.getDate\(\)\}\.–\$\{sun\.getDate\(\)\}\. \$\{MON\[sun\.getMonth\(\)\]\}`;/, "$('wTitle').textContent=`Woche ${kw} · ${mon.getDate()}.${mon.getMonth()===sun.getMonth()?'–':' '+MON[mon.getMonth()]+' – '}${sun.getDate()}. ${MON[sun.getMonth()]}`;", 'Wochentitel');
// Voller Speicher darf nicht stillschweigend Einträge verlieren
swap(/async function dset\(p,v\)\{if\(db\)return db\.doc\(p\)\.set\(v\);try\{localStorage\.setItem\(LS\+p,JSON\.stringify\(v\)\)\}catch\(e\)\{\}\}/, "async function dset(p,v){if(db)return db.doc(p).set(v);localStorage.setItem(LS+p,JSON.stringify(v));dispatchEvent(new Event('gespeichert'))}", 'dset');
swap(/function status\(m\)\{/, "function status(m){if(m)toast(m,null);", 'status');
// Ausgesetzte Gewohnheiten sind nicht fällig und halten die Serie an
swap(/return S\.habits\.filter\(h=>\(h\.days\|\|\[\]\)\.includes\(d\)\)\}/, "return S.habits.filter(h=>(h.days||[]).includes(d)&&!S.days[k]?.pause?.[h.id])}", 'habitsDue');
swap(/for\(let i=0;i<730;i\+\+\)\{if\(\(h\.days\|\|\[\]\)\.includes\(dow\(d\)\)\)\{/, "for(let i=0;i<730;i++){if((h.days||[]).includes(dow(d))&&!S.days[key(d)]?.pause?.[h.id]){", 'streak');
// heute.js braucht Zugriff auf Zustand und Funktionen des Planers
swap(/const p=parse\(v\);const it=\{id:uid\(\),text:p\.text,date:p\.date,time:p\.time,done:false,created:Date\.now\(\)\};/, 'const p=window.lies(v);const it={id:uid(),text:p.text,date:p.date||(p.time?todayK():null),time:p.time,...(p.dur?{dur:p.dur}:{}),done:false,created:Date.now()};', 'Eingabe');
// Einträge über mehrere Tage stehen an jedem davon
swap(/i=>i\.date===k\)\.sort/, 'i=>i.date===k||i.bis>=k&&i.date<k).sort');
swap(/\$\{it\.time\?(?=`<time>\$\{esc\(it\.time\)\}<\/time>`:''\}\$\{esc\(it\.text\)\}<\/button>`\)\.join)/, '${it.time&&it.date===k?');
swap(/S\.items=it;S\.days=\{\};/, 'S.items=it;S.da=true;S.days={};', 'geladen');
swap(/const hot=window\.claude\?\.hot;\n(?=hot\?\.ready)/, 'window.planer={S,day,itemsOn,habitsDue,streak,saveItem,saveHabit,saveGoal,saveDay,render,key,pk,addD,todayK,loadTrain,toast,delItem:i=>del(P.items()+"/"+i.id),\n  // Für den Abgleich der Geräte: alles Offene schreiben, alles neu zeichnen\n  fertig:async()=>{for(const f of[...offen.values()])f();await Promise.all(Object.values(chain))},neu(){render();if(!$("sliders").contains(document.activeElement))rSliders()}};\nconst hot=window.claude?.hot;\n', 'Start');
// Das Repo ist öffentlich: keine privaten Notion-IDs veröffentlichen
html = html.replace(/<meta name="claude:search"[^>]*>\n?/, '')
  .replace(/collection:\/\/[0-9a-f-]{36}/g, '');

writeFileSync(new URL('index.html', import.meta.url), html);
console.log('index.html gebaut');
