# Button-Designer

[![CI](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml/badge.svg)](https://github.com/jvanvinkenroye/buttonMaker/actions/workflows/ci.yml)
![Status](https://img.shields.io/badge/stand-nur_Test-yellow)
![Python](https://img.shields.io/badge/python-3.12-3776ab?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/flask-3-000000?logo=flask&logoColor=white)
![Fabric.js](https://img.shields.io/badge/fabric.js-6.9.1-e34f26)
![uv](https://img.shields.io/badge/uv-managed-de5fe9?logo=uv&logoColor=white)
![Ruff](https://img.shields.io/badge/code_style-ruff-d7ff64?logo=ruff&logoColor=black)
![mypy](https://img.shields.io/badge/mypy-strict-2a6db2)
[![Lizenz: MIT](https://img.shields.io/badge/lizenz-MIT-green)](LICENSE)

> **Hinweis:** Nur für Test-Zwecke, kein Produktivbetrieb!

![Editor mit Foto, Bogentext oben und unten und runder Vorschau](src/buttonmaker/static/tutorial/04-bogentext.png)

## Zweck

Ein schlanker Ersatz für Online-Designer wie den von Badgematic: Wer Anstecker
(Buttons) mit einer Buttonmaschine presst, braucht ein rundes Motiv in exakt der
richtigen Größe, mit Beschnitt für den umgeklappten Rand. Der Button-Designer erledigt
genau das und nicht mehr:

- Bild hochladen, im Kreis verschieben, zoomen und drehen
- Text gerade oder im Bogen oben/unten um die Mitte, dazu eine Hintergrundfarbe
- Hilfslinien für Papiereinlage, Außenkante, maximales Motiv und Sicherheitszone
- Download als druckfertiges PNG (300 dpi) oder als platzoptimierter DIN-A4-Bogen (PDF)
- Bedienbar mit Maus und auf dem Handy (zwei Finger zoomen und drehen)

Bewusst nicht enthalten: Benutzerkonten, Speichern von Entwürfen, Bestellung oder
Bezahlung. Eine bebilderte Anleitung liegt unter `/anleitung`.

## Architektur

Die ganze Bildbearbeitung läuft im Browser. Der Server liefert nur statische Dateien
und die Größentabelle aus; hochgeladene Bilder verlassen das Gerät nie, und nichts wird
gespeichert.

```
Browser                                         Flask (gunicorn)
┌────────────────────────────────────────┐      ┌──────────────────────────────┐
│ tools.js        UI-Verdrahtung, Upload │ GET  │ /            Editor          │
│ editor.js       Fabric-Canvas, Clip,   │◄─────│ /anleitung   Anleitung       │
│                 Hilfslinien, Gesten    │      │ /api/sizes   Größen (JSON)   │
│ curved-text.js  Bogentext              │      │ /healthz     Healthcheck     │
│ export.js       PNG 300 dpi            │      │ /static/     JS, CSS, Bilder │
│ sheet.js        A4-Layout + PDF-Writer │      └──────────────────────────────┘
└────────────────────────────────────────┘
        │ Bild per Blob-URL, nur lokal
        ▼
   Download: PNG / PDF
```

### Server (`src/buttonmaker/`)

| Datei | Aufgabe |
| --- | --- |
| `__init__.py` | `create_app()`, App-Factory |
| `app.py` | Routen `/`, `/anleitung`, `/api/sizes`, `/healthz` |
| `sizes.py` | `ButtonSize`-Tabelle: einzige Quelle für alle Maße |
| `templates/` | `index.html` (Editor), `anleitung.html` |

### Client (`src/buttonmaker/static/js/`)

| Modul | Aufgabe |
| --- | --- |
| `editor.js` | `ButtonEditor`: Arbeitsfläche 520 px = Papiereinlage, kreisförmiger `clipPath`, Hilfslinien als nicht exportierte Objekte, Größenwechsel, Mausrad- und Pinch-Zoom, proportionales Skalieren um die Bildmitte |
| `curved-text.js` | Bogentext: jedes Zeichen ein eigenes Textobjekt in einer Gruppe, auf dem Kreis um die Buttonmitte platziert |
| `tools.js` | Bedienelemente, Upload und Drag-and-Drop, Live-Vorschau, responsive Skalierung |
| `export.js` | PNG-Export in 300 dpi; der `pHYs`-Chunk wird von Hand gesetzt, damit Druckprogramme die Größe in mm kennen |
| `sheet.js` | A4-Bogen: probiert Raster und versetzte Wabenanordnung quer und hochkant und nimmt die mit den meisten Kreisen (5 mm Rand, 2 mm Abstand). Schreibt das PDF selbst: Motiv einmal als verlustfreies 300-dpi-Bild, je Platz über einen Kreis-Clip gesetzt, dazu eine Schnittlinie |

Die wichtigsten Entscheidungen:

- **Kein Server-Upload:** Datenschutz und Einfachheit. Der Server bleibt zustandslos, und
  die fly.io-Maschine kann im Leerlauf schlafen.
- **Arbeitsfläche = Papiereinlage:** Was auf dem Canvas liegt, ist exakt das Druckbild.
  Der Export rechnet nur mit einem Multiplikator auf 300 dpi hoch.
- **PDF ohne Bibliothek:** Ein Bogen braucht nur ein Bild, Kreis-Clips und Linien. Dafür
  reichen gut 100 Zeilen statt einer zusätzlichen Abhängigkeit im Browser.

### Maße

`sizes.py`:

| Button | Papiereinlage | Außenkante | Max. Motiv | Sicherheitszone | A4-Bogen |
| --- | --- | --- | --- | --- | --- |
| 32 mm | 41,4 mm | 32 mm | 30 mm | 28 mm | 30 Stück |
| 38 mm | 51,0 mm | 37 mm | 35 mm | 33 mm | 18 Stück |
| 50 mm | 61,1 mm | 49,5 mm | 46 mm | 44 mm | 13 Stück |
| 59 mm | 69,8 mm | 57,7 mm | 55 mm | 53 mm | 11 Stück |

Eine weitere Größe braucht nur einen Eintrag in `SIZES`.

## Stack

| Bereich | Werkzeug |
| --- | --- |
| Backend | Python 3.12, Flask 3, gunicorn |
| Frontend | Vanilla JavaScript (ES-Module), Fabric.js 6.9.1 vendored unter `static/vendor/`, kein Build-Schritt |
| Projekt und Abhängigkeiten | uv (`pyproject.toml`, `uv.lock`) |
| Qualität | pytest, ruff (Zeilenlänge 88), mypy strict |
| Anleitung | shot-scraper erzeugt die Screenshots aus `docs/tutorial/shots.yml` |
| Container | Multi-Stage-Dockerfile: uv im Builder, `python:3.12.16-slim-trixie` zur Laufzeit, User `app` statt root |
| Hosting | fly.io, Region `fra`, 256 MB, Auto-Stop/-Start, Healthcheck `/healthz` |

## Betrieb und Entwicklung

```bash
uv sync
uv run flask --app buttonmaker run          # http://127.0.0.1:5000

uv run pytest
uv run ruff check && uv run ruff format --check
uv run mypy src tests
```

Jeder Push auf `main` läuft durch GitHub Actions (`.github/workflows/ci.yml`): erst
ruff, mypy und pytest, und nur wenn alles grün ist, `flyctl deploy`. Dafür braucht das
Repo das Secret `FLY_API_TOKEN`, ein auf diese App beschränktes Deploy-Token
(`fly tokens create deploy`).

Container lokal und manuelles Deployment:

```bash
docker build -t buttonmaker . && docker run --rm -p 8080:8080 buttonmaker
fly deploy                                   # App-Name in fly.toml muss global frei sein
```

Screenshots der Anleitung nach Änderungen an der Oberfläche neu erzeugen. `shots.yml`
startet dafür `docs/tutorial/serve.py` auf Port 5099, das vor jedem Bild ein
Beispielmotiv setzt:

```bash
uvx shot-scraper install                     # einmalig
uvx shot-scraper multi docs/tutorial/shots.yml --retina
```

## Lizenz

[MIT](LICENSE). Fabric.js (`static/vendor/fabric.min.js`) steht ebenfalls unter MIT.
