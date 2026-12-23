# Planer 2027

Tages-, Wochen- und Jahresplaner als Homescreen-App (PWA), gehostet über GitHub Pages.

- `index.html` wird erzeugt, nicht von Hand ändern: `node build.mjs <artifact.html>`
- `app.css`, `app.js`, `sw.js`: App-Schicht (Tabs, Backup, Offline)
- `dunkel.css`, `modus.js`: dunkles Aussehen, automatisch wie das Gerät oder fest eingestellt
- `wetter.js`: Wetter als Laufschrift, Daten vom DWD über Bright Sky, Ortssuche über Open-Meteo, Schrift Doto (`doto.woff2`, Lizenz in `doto-LICENSE.txt`)
- `fitness.js`: Diagramm Fitness, Ermüdung und Form
- `heute.js`: Kacheln der Seite „Heute“ mit Einrasten beim Scrollen, Bearbeitungsmodus, Training und Strecke unter „Körper“
- `zeitstrahl.js`: Tag planen im Tagesplan, mit Bausteinen und Uhrzeit-Linie
- `koerper.js`: Verlauf von Schlaf, Schlafphasen, HRV und Ruhepuls
- `mindmap.js`: Gedankenraum als Karte mit Suche und Fortschritt, Inhalte liegen nur auf dem Gerät
- `intervals.js`: Training und Form aus intervals.icu, der Schlüssel bleibt auf dem Gerät
- `kalender.js`: Termine und Farben aus Apple-Kalender und Abo-Links, geholt über die Supabase-Funktion `supabase/functions/planer-kalender` (speichert nichts)
- `eintragen.js`: schreibt eigene Blöcke in den Apple-Kalender, nur Einträge mit der Kennung `planer-…`
- `fernweh.html`: der frühere Urlaubsplaner, weiterhin erreichbar
- Daten liegen im `localStorage` des Geräts, Schlüssel beginnen mit `np:`
