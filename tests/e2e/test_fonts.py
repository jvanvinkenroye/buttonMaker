"""Bundled fonts are loaded before text is measured."""

import pytest
from playwright.sync_api import Page

pytestmark = pytest.mark.e2e

FAMILIES = ["Inter", "Source Serif 4", "Bebas Neue", "Pacifico"]


@pytest.mark.parametrize("family", FAMILIES)
def test_font_is_loaded_at_startup(editor: Page, family: str) -> None:
    assert editor.evaluate(f"document.fonts.check('40px \"{family}\"')")
    loaded = editor.evaluate(
        "[...document.fonts].filter((f) => f.status === 'loaded')"
        ".map((f) => f.family.replaceAll('\"', ''))"
    )
    assert family in loaded


def test_text_uses_bundled_font_metrics(editor: Page) -> None:
    widths = {}
    for option in ("Inter, Arial, sans-serif", "'Bebas Neue', Impact, sans-serif"):
        editor.select_option("#font", option)
        editor.evaluate("window.buttonEditor.canvas.discardActiveObject()")
        editor.fill("#text-value", "BUTTONS")
        editor.click("#add-text")
        widths[option] = editor.evaluate(
            "window.buttonEditor.canvas.getActiveObject().width"
        )
    # Bebas Neue is a condensed face: much narrower than Inter at the same size.
    assert (
        widths["'Bebas Neue', Impact, sans-serif"]
        < 0.8 * widths["Inter, Arial, sans-serif"]
    )
