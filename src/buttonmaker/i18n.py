"""UI translations (English and German) and locale selection."""

from flask import Request

LANGUAGES: tuple[str, ...] = ("en", "de")
DEFAULT_LANGUAGE = "en"
COOKIE_NAME = "lang"

# Placeholders use {name}; the same strings are formatted in Python and JavaScript.
TRANSLATIONS: dict[str, dict[str, str]] = {
    "en": {
        "brand": "Button Designer",
        "notice_test": "For testing only, not for production use!",
        "notice_privacy": (
            "Your image is never uploaded; your last design stays only in this browser."
        ),
        "language": "Language",
        "size": "Size",
        "size_label": "{mm} mm button",
        "guide": "Guide",
        "guide_title": "Guide",
        "to_editor": "Open editor",
        "clear": "Clear canvas",
        "sec_sheet": "A4 sheet",
        "sheet_qty": "Quantity",
        "sheet_add": "Add design",
        "sheet_clear": "Empty list",
        "sheet_remove": "Remove",
        "sheet_summary": "A4 sheets: {n} buttons on {pages} pages",
        "hint_sheet": (
            "Collect designs in any size; A4 sheet (PDF) then prints the whole list,"
            " each size on its own pages. With an empty list it fills one page with"
            " the current design."
        ),
        "warn_low_dpi": (
            "Low image resolution ({dpi} dpi): the print may look blurry."
            " Aim for at least {min} dpi, i.e. enlarge the image less."
        ),
        "warn_text_outside": (
            "Text reaches beyond the safe zone (blue dotted line) and may end up"
            " on the button edge."
        ),
        "undo": "Undo",
        "undo_title": "Undo (Ctrl+Z)",
        "redo": "Redo",
        "redo_title": "Redo (Ctrl+Shift+Z)",
        "restored": "Your last design was restored from this browser.",
        "download_pdf": "A4 sheet (PDF)",
        "download_png": "Download PNG",
        "sec_image": "Image",
        "choose_image": "Choose image",
        "or_drop": "or drop it here",
        "fill": "Fill",
        "fill_title": "Image covers the whole paper insert",
        "contain": "Show all",
        "contain_title": "Whole image inside the max. motif circle",
        "rotate90": "Rotate 90°",
        "image_size": "Size",
        "hint_image": (
            "Drag to move; it snaps to the centre (hold Alt to place freely)."
            " Resize with the slider, the mouse wheel, any handle or two fingers."
        ),
        "adjust": "Adjust",
        "grayscale": "Black and white",
        "brightness": "Brightness",
        "contrast": "Contrast",
        "reset_adjust": "Reset",
        "sec_text": "Text",
        "text_placeholder": "Your text",
        "text_color": "Text colour",
        "text_size": "Size",
        "text_shape": "Text shape",
        "shape_straight": "Straight",
        "shape_top": "Arc top",
        "shape_bottom": "Arc bottom",
        "curve_radius": "Radius",
        "curve_position": "Position",
        "curve_spacing": "Spacing",
        "hint_curved": "Drag curved text on the canvas to rotate it around the centre.",
        "add_text": "Add text",
        "default_text": "Text",
        "sec_background": "Background",
        "bg_color": "Background colour",
        "transparent": "Transparent",
        "sec_selection": "Selection",
        "forward": "Bring forward",
        "backward": "Send backward",
        "delete": "Delete",
        "guides": "Guides",
        "legend_paper": "Paper insert",
        "legend_outer": "Outer edge",
        "legend_motif": "Max. motif",
        "legend_safe": "Text/safe zone",
        "sec_preview": "Preview",
        "preview_alt": "Preview of the finished button",
        "export_info": "Export: {px} x {px} px, {dpi} dpi",
        "sheet_info": "A4 sheet: {n} buttons",
    },
    "de": {
        "brand": "Button-Designer",
        "notice_test": "Nur für Test-Zwecke, kein Produktivbetrieb!",
        "notice_privacy": (
            "Dein Bild wird nicht hochgeladen; die letzte Gestaltung bleibt nur in"
            " diesem Browser."
        ),
        "language": "Sprache",
        "size": "Größe",
        "size_label": "{mm} mm Button",
        "guide": "Anleitung",
        "guide_title": "Anleitung",
        "to_editor": "Zum Editor",
        "clear": "Leinwand leeren",
        "sec_sheet": "A4-Bogen",
        "sheet_qty": "Anzahl",
        "sheet_add": "Motiv hinzufügen",
        "sheet_clear": "Liste leeren",
        "sheet_remove": "Entfernen",
        "sheet_summary": "A4-Bögen: {n} Buttons auf {pages} Seiten",
        "hint_sheet": (
            "Sammle Motive in beliebigen Größen; A4-Bogen (PDF) druckt dann die ganze"
            " Liste, jede Größe auf eigenen Seiten. Ist die Liste leer, füllt er eine"
            " Seite mit dem aktuellen Motiv."
        ),
        "warn_low_dpi": (
            "Geringe Bildauflösung ({dpi} dpi): Der Druck kann unscharf werden."
            " Mindestens {min} dpi anstreben, also das Bild weniger vergrößern."
        ),
        "warn_text_outside": (
            "Text ragt über die Sicherheitszone (blau gepunktet) hinaus und kann"
            " auf der Button-Kante landen."
        ),
        "undo": "Rückgängig",
        "undo_title": "Rückgängig (Strg+Z)",
        "redo": "Wiederholen",
        "redo_title": "Wiederholen (Strg+Umschalt+Z)",
        "restored": "Deine letzte Gestaltung wurde aus diesem Browser wiederhergestellt.",
        "download_pdf": "A4-Bogen (PDF)",
        "download_png": "PNG herunterladen",
        "sec_image": "Bild",
        "choose_image": "Bild wählen",
        "or_drop": "oder hierher ziehen",
        "fill": "Füllen",
        "fill_title": "Bild bedeckt die ganze Papiereinlage",
        "contain": "Ganz zeigen",
        "contain_title": "Ganzes Bild im Kreis Max. Motiv",
        "rotate90": "90° drehen",
        "image_size": "Größe",
        "hint_image": (
            "Ziehen zum Verschieben; rastet in der Mitte ein (Alt gedrückt halten"
            " für freie Lage). Größe über den Regler, das Mausrad, jeden Anfasser"
            " oder zwei Finger."
        ),
        "adjust": "Anpassen",
        "grayscale": "Schwarz-Weiß",
        "brightness": "Helligkeit",
        "contrast": "Kontrast",
        "reset_adjust": "Zurücksetzen",
        "sec_text": "Text",
        "text_placeholder": "Dein Text",
        "text_color": "Textfarbe",
        "text_size": "Größe",
        "text_shape": "Textform",
        "shape_straight": "Gerade",
        "shape_top": "Bogen oben",
        "shape_bottom": "Bogen unten",
        "curve_radius": "Radius",
        "curve_position": "Position",
        "curve_spacing": "Abstand",
        "hint_curved": "Bogentext auf der Fläche ziehen, um ihn um die Mitte zu drehen.",
        "add_text": "Text hinzufügen",
        "default_text": "Text",
        "sec_background": "Hintergrund",
        "bg_color": "Hintergrundfarbe",
        "transparent": "Transparent",
        "sec_selection": "Auswahl",
        "forward": "Nach vorne",
        "backward": "Nach hinten",
        "delete": "Löschen",
        "guides": "Hilfslinien",
        "legend_paper": "Papiereinlage",
        "legend_outer": "Außenkante",
        "legend_motif": "Max. Motiv",
        "legend_safe": "Text/Sicherheit",
        "sec_preview": "Vorschau",
        "preview_alt": "Vorschau des fertigen Buttons",
        "export_info": "Export: {px} x {px} px, {dpi} dpi",
        "sheet_info": "A4-Bogen: {n} Buttons",
    },
}

# Strings the browser needs; handed to the page as JSON.
CLIENT_KEYS: tuple[str, ...] = (
    "size_label",
    "default_text",
    "export_info",
    "sheet_info",
    "restored",
    "warn_low_dpi",
    "warn_text_outside",
    "sheet_qty",
    "sheet_remove",
    "sheet_summary",
)


def select_locale(request: Request) -> str:
    """Explicit choice (query, then cookie) wins over the browser's preference."""
    for candidate in (request.args.get("lang"), request.cookies.get(COOKIE_NAME)):
        if candidate in LANGUAGES:
            return candidate
    return request.accept_languages.best_match(LANGUAGES, default=DEFAULT_LANGUAGE)


def translate(locale: str, key: str, **params: object) -> str:
    text = TRANSLATIONS[locale][key]
    return text.format(**params) if params else text


def client_strings(locale: str) -> dict[str, str]:
    return {key: TRANSLATIONS[locale][key] for key in CLIENT_KEYS}
