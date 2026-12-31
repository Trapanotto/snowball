# Technik

Kurzer Wegweiser für alle, die eine Szene, ein Modell oder eine Regel ändern wollen. Die Kommentare im Code sind englisch und erklären jeweils das Warum.

## Maße und Achsen

- Meter, Sekunden, Y zeigt nach oben. Talwärts (Blickrichtung) ist **−Z**, rechts ist **+X**. Streckenmeter `s = −z`.
- In einer Szene: `q` = Meter seit Szenenbeginn, `u` = Meter seitlich von der Mittellinie.
- Modelle stehen mit dem Boden auf y = 0, vorne ist −Z. Figuren drehen dem Betrachter bei `yaw = 0` den Rücken zu.
- Farben im Code sind linear. Richtwerte: Schnee im Flutlicht etwa 0,40, Schnee im blauen Schatten (0,034 / 0,148 / 0,362), dunkle Fichten (0,003 / 0,006 / 0,03).

## Eine Szene (`src/world/sections`)

Jede Szene erbt von `Section` und wird in `src/world/director.js` eingetragen. `?scenes=wald,huette` spielt nur diese Szenen.

| Methode | Aufgabe |
| --- | --- |
| `plan(R, lap)` | Aufbau festlegen, bevor das Gelände entsteht; `R` ist der Zufallsgenerator der Szene |
| `height`, `surface` | Geländeform und Schneeart `[gewalzt, zerfahren, Pulver, blank]` |
| `light` | Lichtplan `[Flutlicht 0…2, Farbton 0 gelb … 1 neutral, Himmel, Wärme]` |
| `tree`, `treeSize`, `treeKind` | Dichte, Größe und Art der Bäume |
| `spawn` mit `at(q, fn)` | Inhalt aufstellen, sobald der Ball in die Nähe kommt |
| `shot(q, ball, o)` | Kameraregie, jedes Bild aufgerufen |
| `enter`, `leave`, `update`, `thrown`, `takeoff` | Ereignisse |

Felder, die Spiel und Bild lesen: `exposure, sat, white, dome, amb` (Bildstimmung), `ballLit, ballAmb, ballFill, ballSide` (Licht auf dem Ball: Flutlicht, Himmel, übrige Lampen, und wie viel heller es von rechts und von oben kommt), `key` (Richtung des Flutlichts: `[Azimut, Höhe]`, Azimut 0 von vorn, π/2 von rechts), `wake, shade, loose` (aufgewirbelter Schnee), `eye` (Tempo der Belichtung), `shutter` (Bewegungsunschärfe), `moon`, `sink`, `edge` (Übergang zur vorigen Szene), `churn` (0 bis 1: wie zerrissen die Spur des Balls aussieht), `firm` (0 bis 1: so fest gewalzt, dass kaum eine Spur bleibt), `grow`, `pace`, `film` (hält sich an die Reihenfolge des Films), `prev`, `next` (Namen der Nachbarszenen).

Kamerawerte in `shot`: `zoom` Abstand, `rise` Höhenwinkel, `lean` Bildneigung (größer 0 hebt die rechte Seite), `pan` Schwenk (größer 0 nach rechts), `tilt` nach oben, `kick` Froschperspektive beim Absprung, `rate` Tempo der Übergänge, `aim`, `aimK`, `room` hält einen Punkt im Bild, `stay`, `top` begrenzen den Kamerastandort.

Die ferne Bergkette lässt sich je Szene verändern: `W.A.mountains.own = { tip, clear }` kippt sie nach unten und hellt ihre Lichtungen auf.

Geländeteile stehen in `src/world/features.js`: `kicker, island, drift, berm, ruts, rollers, funnel`.

## Schwierigkeit

- Die erste Runde folgt dem Film und verzeiht viel. Ab der zweiten baut `src/world/gates.js` Reihen aus Netzen, Matten, Ballen oder Felsen quer über die Bahn, jede mit einer Lücke um die sichere Linie (`sec.line`). Abstand und Breite der Lücken hängen von `diff` ab, das mit jeder Runde steigt. Direkt hinter Kuppen und Schanzen steht nie eine Reihe, damit man sie rechtzeitig sieht. Alle Reihen stehen in `W.rows`; Fahrer nehmen dieselbe Lücke.
- `lap(n)` in `src/game/player.js` legt fest, was der Schnee hergibt: gewalzte Piste nährt den Ball nur in den ersten Runden, danach zählen die Tiefschnee-Felder. `hard` macht Treffer mit jeder Runde teurer.
- Neue Hindernisse brauchen einen freien Weg. `__dev.fuzz(läufe, sekunden, zufall)` spielt selbst und meldet, wo es klemmt.

## Ein Modell (`src/props`, `src/actors`)

- `create…(ctx)` ist asynchron, hängt alles Nötige in `ctx.scene` oder `ctx.fxScene` und gibt eine kleine Schnittstelle zurück (`kinds`, `place`, `update`).
- `ctx.scene` ist undurchsichtig: keine transparenten Materialien, denn der Durchgang schreibt auch Normalen, Tiefe und Bewegung. Dunst, Glas und Glühen gehören in `ctx.fxScene` (`fxMaterial` aus `src/core/glow.js`).
- Hindernisse sind reine Daten: `{ type: 'box' | 'cyl' | 'sphere', c, h, r, hh, yaw, tag, smash }`. `smash` ist der Ballradius, ab dem das Teil zerbricht.
- Geformte Modelle entstehen offline in `tools/sculpt/*.mjs` (Abstandsfunktionen, Netz, Verdeckung, Gewichte) und landen gepackt in `public/mesh`.
- Gemeinsame Bausteine: `materials.js`, `geo.js`, `instances.js`, `meshio.js`, `skin.js` (bis 64 Knochen je Figur).

## Tempo

- Ziel sind 60 Bilder pro Sekunde bei 2560 × 1440 auf einem Apple M4. `src/core/pace.js` misst dafür die Grafikzeit und regelt zwei Größen: die innere Auflösung (50 bis 86 Prozent, `taau.js` rechnet sie hoch) und die Zeichenfläche. Bevor die innere Auflösung unter 62 Prozent fällt, wird die Zeichenfläche kleiner, und der Browser streckt sie auf das Fenster. Was die Startszene braucht, merkt sie sich für den nächsten Rundenwechsel. `?scale=0.7` schaltet die Regelung ab.
- Ferne Bäume richten sich nach der inneren Auflösung: weniger Bildpunkte, einfachere Bäume (`coarse` in `src/props/forest.js`).
- **Grafikprogramme** übersetzt der Treiber einmalig, je 0,1 bis 0,6 Sekunden. `src/core/programs.js` bestellt sie nebeneinander im Hintergrund, während das Spiel schon läuft: erst alle für die ersten Szenen, danach höchstens drei zugleich, damit das Bild dabei nicht stehen bleibt. Einmalige Rechenarbeit gehört in `once(run, after)`.
- Wenige Materialien anlegen und mehrfach verwenden. Jede **Art** von Textur in einem Programm kostet beim ersten Besuch 75 bis 170 ms.
- In `update` nichts Neues anlegen. Was später auftaucht, wird vorher erzeugt und über `prewarm.js` einmal unsichtbar gezeichnet.
- Neue Teile der Anzeige müssen in `hud.warm` einmal gezeichnet werden, sonst ruckelt ihr erster Auftritt.

## Schalter am Material (`material.userData`)

| Schalter | Wirkung |
| --- | --- |
| `aoMask` | Zahl oder Knoten 0…1: wie stark die Verdeckung aus dem Bild wirkt (Ball: 0) |
| `staticAO` | eingebackene Verdeckung |
| `fineShadow` | schärferer Schatten für kleine Teile |

## Veröffentlichen

- Jeder Push auf `main` startet `.github/workflows/pages.yml`: GitHub installiert, baut und stellt `dist` nach ein bis zwei Minuten auf <https://trapanotto.github.io/snowball/>.
- Die Seite liegt in einem Unterordner. Dateien deshalb nie mit `/` am Anfang laden, sondern über `import.meta.env.BASE_URL`.
- Der Browser behält Dateien bis zu zehn Minuten. Direkt nach einer Änderung hilft einmal Neuladen.
- Kommt fremder Code oder Bildmaterial dazu, gehört dessen Lizenz in `public/licenses.txt`.

## Prüfen

- `?dev` legt `window.__dev` an: `to('wald', 60, .8)` springt in eine Szene (Meter, Ballradius), `advance(sek, bilder)` rechnet weiter, `untilHit()`, `fuzz(läufe, sekunden)`, `play(sek)`, `info()`.
- `?freeze` hält das Spiel an, `?auto` und `?hunt` steuern selbst (ausweichen, rammen), `?seed=`, `?lap=`, `?scale=` legen Zufall, Runde und Auflösung fest.
- `/dev.html?m=<modell>&cam=<ansicht>&flood=1` zeigt ein einzelnes Modell (`src/dev/*.dev.js`).
- `node tools/browser.mjs` startet einen Browser ohne Fenster. Danach machen `tools/shot.mjs` und `tools/look.mjs` Kontrollbilder, `tools/passes.mjs` misst die Grafikzeit je Durchgang, `tools/lap.mjs` spielt in Echtzeit und misst Bilder pro Sekunde.
