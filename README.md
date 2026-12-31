# Snowball

Ein geworfener Schneeball rollt durch die blaue Stunde ins Tal: Piste, Pistenbully, Funpark, Wald, Hütte, zugefrorener See, Bauernhof, Schneemann. Er wächst in frischem Schnee. Wer etwas rammt, verliert Schnee; wer groß genug ist, räumt es ab.

**[Jetzt spielen](https://trapanotto.github.io/snowball/)**: direkt im Browser, ohne Installation.

Gebaut mit three.js (WebGPU). Bäume, Figuren, Gebäude, Berge, Schnee und Geräusche entstehen aus eigenem Code. Nur fünf Oberflächen stammen aus Fotos. Das ganze Spiel lädt rund 8,5 MB und ist nach wenigen Sekunden spielbar.

## Auf dem eigenen Rechner starten

Nötig ist [Node.js](https://nodejs.org) ab Version 22.12.

```bash
npm install
```

```bash
npm run dev
```

Danach <http://localhost:5199> öffnen. Nötig ist ein Browser mit WebGPU. Geprüft ist das Spiel in Microsoft Edge auf einem Mac mit M4-Chip; Chrome arbeitet mit derselben Technik. Safari (ab 26) und Firefox bringen WebGPU ebenfalls mit, sind aber nicht geprüft.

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
| P oder Esc | Pause |
| M | Ton an / aus |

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
