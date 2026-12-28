# Planer 2027

Tages-, Wochen- und Jahresplaner als Homescreen-App (PWA), gehostet über GitHub Pages.

- `index.html` wird erzeugt, nicht von Hand ändern: `node build.mjs <artifact.html>`
- `app.css`, `app.js`, `sw.js`: App-Schicht (Tabs, Backup, Offline)
- `dunkel.css`, `modus.js`: dunkles Aussehen mit leuchtenden Karten (Standard), dazu hell oder automatisch wie das Gerät
- `eingabe.js`: versteht kurze Eingaben wie „Zahnarzt Freitag 14:30“ oder „Müll jeden Montag“ (Datum, Uhrzeit, Dauer, Wiederholung)
- `wetter.js`: Wetter als Laufschrift, Daten vom DWD über Bright Sky, Ortssuche über Open-Meteo, Schrift Doto (`doto.woff2`, Lizenz in `doto-LICENSE.txt`)
- `fitness.js`: Diagramm Fitness, Ermüdung und Form
- `eintrag.js`: ein einzelner Eintrag: ändern (Tag, Uhrzeit, Dauer, Wiederholung, Notiz), Wiederholungen (Regeln in `np:serien`, die Einträge selbst stehen einige Wochen voraus als gewöhnliche Einträge im Plan), Suche, dazu Gewohnheiten und Ziele bearbeiten und Gewohnheiten aussetzen (`pause` am Tag)
- `termin.js`: Termine aus dem Apple-Kalender ansehen, ändern und löschen. Zeigt Änderungen sofort, schickt sie dann an Apple und nimmt sie zurück, wenn Apple ablehnt oder jemand schneller war
- `neu.js`: Eintragen von jeder Seite (+ neben der Leiste) mit Vorschlägen für Tag und Uhrzeit
- `heute.js`: Kacheln der Seite „Heute“ mit Einrasten beim Scrollen, Bearbeitungsmodus, liegen gebliebene Aufgaben, Abhaken nach Ablauf, Erholung, Training und Strecke unter „Körper“
- `woche.js`: Einträge und geplantes Training in der Woche auf einen anderen Tag ziehen (Training wird in intervals.icu verschoben)
- `einheit.js`: ein Trainingstag im Detail nach Tippen auf einen Balken oder eine Einheit, Werte aus intervals.icu
- `zeitstrahl.js`: Tag planen im Tagesplan, mit Uhrzeit-Linie; die Bausteine stehen im Blatt „Neu“ (`neu.js`)
- `bereit.js`: Bereitschaft von 0 bis 100 aus HRV, Schlaf und Training
- `koerper.js`: Verlauf von Schlaf, Schlafphasen, HRV und Ruhepuls
- `mindmap.js`: Gedankenraum als Schmierblatt (Canvas): leuchtende Blasen, die ineinanderfließen (immer dunkel, Emojis werden ausgeblendet), Punkte an Linien, freie Blasen, Stift, Suche. Je weiter man hineinzoomt, desto mehr steht da. Inhalte liegen auf dem Gerät und, wenn eingeschaltet, verschlüsselt im Abgleich
- `brett.js`: freie Dinge auf dem Schmierblatt: Zettel, Text, Formen, Pfeile, die an Blasen hängen bleiben, und Fotos (groß nur auf dem Gerät, im Abgleich und in der Sicherung nur eine kleine Vorschau). Lasso, Größe ziehen, Hilfslinien, Ausrichten, Ebene, Sperren. Pfeile weichen Blasen aus, Zettel werden zu To-dos oder Blasen
- `intervals.js`: Training und Form aus intervals.icu, geplante Einheiten lassen sich von Hand abhaken oder ausblenden (nur im Planer), der Schlüssel bleibt auf dem Gerät
- `kalender.js`: Termine und Farben aus Apple-Kalender und Abo-Links, geholt über die Supabase-Funktion `supabase/functions/planer-kalender` (speichert nichts)
- **Mindmap und Planer:** `karte.js` macht aus jedem Punkt mit einem echten Datum („10.01.2027“, „24. Januar“) ein To-do; Haken, Text, Tag und Uhrzeit gelten auf beiden Seiten. Zeiträume („12.-14.3.“) werden ganztägige Termine, Punkte unter einem reinen Datum erben es, Vergangenes wird nicht angelegt
- **Tablet:** ab 700 × 600 px steht der Tagesplan fest neben dem Rest, ab 1060 px bekommt auch der Monat eine eigene Spalte (Regeln am Ende von `app.css`)
- **Ansichten:** `ansichten.js` zeichnet die Woche als Zeitraster (Telefon drei Tage, ab 700 px sieben, Ziehen und Halten wie im Tagesplan) und das Jahr mit zwölf Monaten; Standard sind die Tageskarten, das Raster ist die zweite Ansicht
- **Felder am Eintrag:** `ort`, `url`, `al` (Erinnerung in Minuten vorher, `null` keine, ohne Angabe wie eingestellt), `bis` (letzter Tag, wenn er über mehrere Tage geht; mit Uhrzeit folgt er aus `dur`)
- **Abgleich:** Bei offener App alle 90 Sekunden und beim Herunterziehen. Ändert jemand einen übertragenen Eintrag in Apple, übernimmt ihn der Planer (`abgleich()`). Wird er dort gelöscht, verschwindet er auch hier, mit Rückgängig.
- **To-dos** (`todo`) haben einen Ring zum Abhaken, brauchen keinen Tag und stehen in Apple mit ○ vor dem Titel, erledigt mit ✓. Im Zeitstrahl legt Gedrückthalten einen Termin an.
- **iPhone und iPad:** `geraete.js` hält Einträge, Tage, Gewohnheiten, Ziele und Serien auf allen Geräten gleich, Feld für Feld zusammengeführt und verschlüsselt über `planer-blatt`. Ein Code verbindet, die Mindmap läuft mit. Nur das Hauptgerät schreibt in Apple Kalender und Erinnerungen.
- **Apple Erinnerungen:** `aufgaben.js` gleicht To-dos mit einer eigenen Liste auf dem Server ab (`supabase/functions/planer-erinnerungen`), die das iPhone als CalDAV-Account einbindet. Abhaken, Ändern, Anlegen und Löschen gelten auf beiden Seiten. Der Inhalt liegt dort lesbar, geschützt durch ein Zufallspasswort. Danach lassen sich die ○-Einträge aus dem Kalender nehmen.
- `eintragen.js`: schreibt eigene Blöcke samt Notiz in den Apple-Kalender, auf Wunsch je Eintrag in einen anderen (`kal`), nur Einträge mit der Kennung `planer-…`
- `erinnern.js`: Push-Mitteilungen vor jedem Eintrag mit Uhrzeit und ein Briefing am Morgen (Schlaf, Ruhepuls und Form ergänzt `sw.js` beim Eintreffen direkt von intervals.icu). Verschlüsselt den Text für das Gerät, `supabase/functions/planer-push` stellt ihn zur rechten Minute zu (`supabase/migrations/planer_push.sql`)
- `abgleich.js`: gleicht das Schmierblatt nach dem Einschalten verschlüsselt zwischen den eigenen Geräten ab und führt Änderungen Punkt für Punkt zusammen (`supabase/functions/planer-blatt`, Code nur auf den Geräten)
- `claude.js`: legt nach dem Einschalten einen verschlüsselten Auszug ab, den Claude über einen persönlichen Link liest (`supabase/functions/planer-claude`, MCP, nur lesend, ohne JWT-Prüfung einspielen)
- `widget.js`: schickt nach dem Einschalten einen verschlüsselten Auszug (heute, morgen, Gewohnheiten, Ziele, Wetterort, Schlaf und Form) an `supabase/functions/planer-widget`
- `widget-skript.js`: das Homescreen-Widget samt Tagesbriefing (Parameter `briefing`), läuft in der App Scriptable und wird von dem dort eingefügten Startskript geladen
- `geheim.js`: ChaCha20-Poly1305 für beide Seiten, der Server sieht nur verschlüsselten Text
- `fernweh.html`: der frühere Urlaubsplaner, weiterhin erreichbar
- Daten liegen im `localStorage` des Geräts, Schlüssel beginnen mit `np:`
