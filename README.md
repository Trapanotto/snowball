# Snowball

Ein Schneeball rollt ins Tal, vom Abendrot durch die Nacht mit Nordlicht bis in den Morgen. Frischer Schnee macht ihn gross, Treffer machen ihn klein. Wie weit kommst du?

**[Jetzt spielen](https://trapanotto.github.io/snowball/)**: direkt im Browser, auf Handy, Tablet und Computer.

Das ganze Spiel ist eine einzige Datei mit rund 35 KB (gepackt). Es lädt keine Bilder, Modelle oder Töne nach und braucht keine fremde Bibliothek: Landschaft, Figuren, Licht und Geräusche entstehen beim Start aus eigenem Code (WebGL 2).

## Steuerung

| | Lenken | Werfen und springen | Pause |
| --- | --- | --- | --- |
| Finger | ziehen | tippen, nach oben wischen oder zweiter Finger | Knopf oben rechts |
| Maus und Tasten | Maus, A / D oder Pfeile | Klick oder Leertaste | P oder Esc |
| Gamepad | Stick oder Steuerkreuz | eine der vier Tasten rechts | Start |

M schaltet den Ton aus und ein.

## Regeln

- **Schneehaufen und Tiefschnee am Rand** lassen den Ball wachsen, Tore geben einen kleinen Schub. Eis lässt ihn schrumpfen.
- **Treffer** kosten Schnee und Tempo. Wird der Ball zu klein, ist die Fahrt vorbei; der Balken oben wird vorher orange.
- **Gross genug räumt ab:** erst Schneemänner, Skifahrer und Zäune, dann Baumstämme, Felsen und der Bär, zuletzt ganze Tannen und die Pistenraupe. Nur Häuser und Liftmasten halten immer stand.

## Grafik nach Gerät

Vier Stufen, automatisch gewählt. Im Betrieb regelt das Spiel zuerst die Auflösung und erst dann die Stufe nach.

| Stufe | Gedacht für | Bild |
| --- | --- | --- |
| 0 | alte Handys, sehr schwache Grafik | bis 0,55 Megapixel, einfache Schatten |
| 1 | Handys, Büro-Laptops | bis 1,1 Megapixel, Lampenlicht, Nordlicht |
| 2 | starke Handys, Tablets, Computer | HDR, Glühen, weiche Schatten, Glitzern |
| 3 | starke Computer | bis 6 Megapixel, Lichtstrahlen, dichter Wald, viel Pulverschnee |

Mit `?q=0` bis `?q=3` hinter der Adresse lässt sich eine Stufe fest einstellen.

## Auf dem eigenen Rechner

Nötig ist [Node.js](https://nodejs.org) ab Version 22.12.

```bash
npm install
```

```bash
npm run dev
```

Danach <http://localhost:5199> öffnen. `npm run build` legt die fertige Datei in `dist` ab. Nach jedem Push auf `main` baut GitHub das Spiel und stellt es online.

## Aufbau

| Datei | Inhalt |
| --- | --- |
| `src/main.js` | Start, Eingabe, Anzeige, Bildtakt |
| `src/game.js` | Regeln, Bewegung, Kamera, Effekte |
| `src/world.js` | Abschnitte, Hindernisse, Wald |
| `src/terrain.js` | Form des Hangs (dieselbe Formel steht in `shaders.js`) |
| `src/sky.js` | Tageszeiten |
| `src/render.js`, `src/gl.js`, `src/shaders.js` | Zeichnen |
| `src/mesh.js`, `src/models.js` | Baukasten und Modelle |
| `src/quality.js` | Qualitätsstufen und Regelung |
| `src/audio.js` | Geräusche |
| `tools` | Tests im echten Browser (Microsoft Edge auf dem Mac) |

Die frühere Fassung mit three.js liegt unter der Marke `v1.0.0` in der Historie.
