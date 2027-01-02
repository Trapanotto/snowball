# Snowball

Ein geworfener Schneeball rollt durch die blaue Stunde ins Tal: Piste, Pistenbully, Funpark, Wald, Hütte, zugefrorener See, Bauernhof, Schneemann. Er wächst in frischem Schnee. Wer etwas rammt, verliert Schnee; wer groß genug ist, räumt es ab.

**[Jetzt spielen](https://trapanotto.github.io/snowball/)**: direkt im Browser, ohne Installation.

## Grafik und Ton

Der Einstieg lädt genau eine Spielvariante. Auf Mobilgeräten und bei integrierter oder unbekannter Grafik startet die WebGL-2-Variante. Auf erkannten leistungsstarken Desktop-GPUs mit WebGPU startet Ultra. Oben links lässt sich die Auswahl auf dem Titelbild ändern. Der Browser speichert sie für den nächsten Besuch.

- [Schnellstart](https://trapanotto.github.io/snowball/?q=fast) erzeugt die Modelle direkt im Browser. Vier Detailstufen regeln Auflösung, Baumdichte, Partikel und Schatten. Zum Testen fixiert `?q=0` bis `?q=3` eine Stufe.
- [Ultra](https://trapanotto.github.io/snowball/?q=ultra) nutzt die detaillierte Landschaft und die animierten Figuren aus Version 1.0 mit three.js und WebGPU. Die Auflösung folgt der GPU-Zeit.
- Die Varianten teilen Bedienkonzept, Rekord, Ergebnisanzeige und Ton. Die leichtere Strecke hat vereinfachte Gebäude, Figuren, Kollisionen und Sprünge. Die Fahrten sind deshalb nicht direkt vergleichbar.
- Die Windschleife wurde mit Sound generiert. Web Audio erzeugt Rollgeräusche, Sprünge und Treffer zur Laufzeit. Der Wind wird erst mit der ersten Eingabe geladen.

## Auf dem eigenen Rechner starten

Nötig ist [Node.js](https://nodejs.org) ab Version 22.12.

```bash
npm install
```

```bash
npm run dev
```

Danach <http://localhost:5199> öffnen. Ein Browser mit WebGL 2 genügt für den Schnellstart. `npm test` prüft Rundenfolge, Kollisionsschutz, Neustart und simulierte Fahrten.

Fertige Fassung bauen und ansehen:

```bash
npm run build
```

```bash
npm run preview
```

Der Ordner `dist` läuft danach auf jedem Webserver, auch in einem Unterordner. Die öffentliche Seite entsteht genauso: Nach jedem Push auf `main` baut GitHub das Spiel und stellt es online (`.github/workflows/pages.yml`). `npm run page` legt zusätzlich `dist-page` an: dieselbe Fassung mit WebP-Bildern und Modellen als Text, für Seiten, die andere Dateiarten nicht ausliefern.

## Steuerung

| Eingabe | Wirkung |
| --- | --- |
| Leertaste, Klick oder Tippen | werfen, später hüpfen |
| A / D, Pfeiltasten, Maus oder Finger | lenken |
| P, Esc oder Pausensymbol | Pause |
| M oder Lautsprechersymbol | Ton an / aus |

Ein Gamepad geht auch: Stick oder Steuerkreuz lenkt, jede der vier Tasten rechts wirft und hüpft, Start macht Pause.

## Regeln

- **Frischer Schnee macht groß.** Am meisten bringen die aufgehäuften Tiefschnee-Felder auf der Piste. Dielen und Eis lassen den Ball schrumpfen.
- **Treffer machen klein.** Ein Zusammenstoß kostet höchstens die Hälfte des Balls. Wird er zu klein, blinkt der Ring oben rechts orange.
- **Groß genug räumt ab.** Zäune, Möbel, Jungbäume und Felsen geben nach, wenn der Ball groß genug ist.
- **Menschen und der Bär** purzeln, kleben kurz am Ball und stehen wieder auf.
- Gezählt werden die Meter. Am Ende jeder Runde trifft der Ball den Schneemann, fällt zurück in die Hand und bringt Bonusmeter für seine Größe. Dann beginnt die nächste, neu gemischte und etwas schwerere Runde.

## Aufbau

| Ordner | Inhalt |
| --- | --- |
| `src/boot.js` | Geräteauswahl und Wechsel zwischen den Varianten |
| `src/fast` | WebGL 2, Modellbau, Runden, Physik und adaptive Grafik |
| `src/core` | Renderer, Hochskalierung, Bewegungsunschärfe, Texturen, Modell-Lader |
| `src/env` | Himmel, Licht, weiche Schatten, Berge |
| `src/terrain` | Strecke, Schneeoberfläche, Spuren im Schnee |
| `src/ball`, `src/fx` | Schneeball und Pulverschnee |
| `src/actors`, `src/props` | Figuren, Bär, Pistenbully, Hütte, Dorf, Bäume, See |
| `src/world` | die einzelnen Szenen und ihre Reihenfolge |
| `src/game`, `src/audio`, `src/ui` | Spielregeln, Kamera, Ton, Anzeige |
| `tools` | Hilfsprogramme zum Erzeugen der Modelle und für Kontrollbilder |

[docs/TECHNIK.md](docs/TECHNIK.md) beschreibt, wie eine neue Szene oder ein neues Modell eingebunden wird.

## Fremde Bausteine

[three.js](https://threejs.org) und der Modell-Entpacker aus [meshoptimizer](https://github.com/zeux/meshoptimizer) stehen unter der MIT-Lizenz. Die Texte liegen in [public/licenses.txt](public/licenses.txt) und damit auch auf der Seite.

Die Fototexturen sind alle von [Poly Haven](https://polyhaven.com), Lizenz CC0 (frei verwendbar, keine Nennung nötig). `tools/fetch-tex.mjs` lädt und verkleinert sie neu.

| Im Spiel | Poly-Haven-Name |
| --- | --- |
| Holz an Scheune, Schuppen und Pistenzaun | `weathered_brown_planks` |
| Rinde | `pine_bark` |
| Putz | `white_plaster_rough_01` |
| Fels | `rock_face_03` |
| Leder an Handschuh und Stiefeln | `brown_leather` |
