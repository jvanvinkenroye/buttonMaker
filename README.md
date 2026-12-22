# Button-Designer

> **Hinweis:** Nur für Test-Zwecke, kein Produktivbetrieb!

Schlanker Browser-Editor für runde Button-Motive: Bild hochladen, im Kreis zoomen,
verschieben und drehen, Text und Hintergrundfarbe ergänzen, als druckfertiges PNG
(300 dpi) oder als platzoptimierten DIN-A4-Bogen (PDF) herunterladen.

- Text gerade oder als Bogen oben/unten um die Buttonmitte (Radius, Position, Abstand);
  Bogentext lässt sich durch Ziehen um die Mitte drehen.
- Läuft auch auf dem Handy: Layout untereinander, Arbeitsfläche skaliert mit,
  zwei Finger zoomen und drehen das ausgewählte Objekt.

## Anleitung

Bebilderte Anleitung unter `/anleitung` (lokal <http://127.0.0.1:5000/anleitung>).
Die Screenshots erzeugt [shot-scraper](https://shot-scraper.datasette.io/) aus
`docs/tutorial/shots.yml`; nach Änderungen an der Oberfläche neu erzeugen:

```bash
uvx shot-scraper install                      # einmalig: Browser laden
uvx shot-scraper multi docs/tutorial/shots.yml --retina
```

`shots.yml` startet dafür `docs/tutorial/serve.py` (App plus `helper.js`, das vor jedem
Bild Beispielmotiv und Texte setzt) auf Port 5099.

## Start

```bash
uv sync
uv run flask --app buttonmaker run
```

Dann <http://127.0.0.1:5000> öffnen.

## Container

```bash
docker build -t buttonmaker .
docker run --rm -p 8080:8080 buttonmaker
```

Multi-Stage-Build (uv im Builder, schlankes `python:3.12.16-slim-trixie` zur Laufzeit),
läuft als User `app` mit gunicorn auf Port `$PORT` (Default 8080). Healthcheck: `/healthz`.

## Deployment auf fly.io

```bash
fly launch --no-deploy --copy-config   # einmalig: App anlegen, Name ggf. ändern
fly deploy
```

`fly.toml`: Region `fra`, 256 MB, Maschine stoppt bei Leerlauf und startet bei Bedarf.
Der App-Name `buttonmaker` muss global frei sein, sonst in `fly.toml` ändern.
Es werden keine Secrets benötigt.

## Funktionsweise

- Flask liefert nur die Seite und die Größentabelle (`/api/sizes`) aus.
- Die Bearbeitung läuft komplett im Browser mit Fabric.js 6.9.1
  (`static/vendor/fabric.min.js`); Bilder verlassen den Rechner nicht.
- Die Arbeitsfläche entspricht der Papiereinlage; ein kreisförmiger `clipPath`
  schneidet alles außerhalb ab. Der Export ist ein quadratisches PNG mit transparenten
  Ecken, 300 dpi und gesetztem `pHYs`-Chunk, damit Druckprogramme die Größe in mm kennen.
- Der A4-Bogen (`static/js/sheet.js`) probiert Raster und versetzte Wabenanordnung,
  jeweils quer und hochkant, und nimmt die mit den meisten Kreisen (5 mm Rand, 2 mm
  Abstand; 32 mm: 30, 38 mm: 18, 50 mm: 13, 59 mm: 11 Stück). Das PDF wird im Browser
  geschrieben: das Motiv steckt einmal als verlustfreies 300-dpi-Bild drin und wird
  pro Platz über einen Kreis-Clip platziert, dazu eine graue Haarlinie als Schnittkante.

## Größen

Maße aus den Badgematic-Datenblättern `Druckvorlagen-<n>-mm-Buttons.pdf`
(`src/buttonmaker/sizes.py`):

| Button | Papiereinlage | Außenkante | Max. Motiv | Sicherheitszone |
|---|---|---|---|---|
| 32 mm | 41,4 mm | 32 mm | 30 mm | 28 mm |
| 38 mm | 51,0 mm | 37 mm | 35 mm | 33 mm |
| 50 mm | 61,1 mm | 49,5 mm | 46 mm | 44 mm |
| 59 mm | 69,8 mm | 57,7 mm | 55 mm | 53 mm |

Weitere Größen: Eintrag in `SIZES` ergänzen.

## Entwicklung

```bash
uv run pytest
uv run ruff check && uv run ruff format --check
uv run mypy src tests
```
