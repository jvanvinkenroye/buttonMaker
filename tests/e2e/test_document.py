"""Undo/redo, autosave in IndexedDB and image downscaling."""

from pathlib import Path

import pytest
from playwright.sync_api import Page, expect

from tests.e2e.conftest import _png, upload, wait_ready

pytestmark = pytest.mark.e2e

CONTENT = """() => window.buttonEditor.contentObjects().map((o) =>
    o.curvedText ? "curved:" + o.curvedText.text : o.type + ":" + (o.text ?? ""))"""


def content(page: Page) -> list[str]:
    result: list[str] = page.evaluate(CONTENT)
    return result


def add_text(page: Page, text: str) -> None:
    # With a selection, typing would edit the selected text instead.
    page.evaluate("window.buttonEditor.canvas.discardActiveObject()")
    page.fill("#text-value", text)
    page.click("#add-text")
    # The undo step is recorded after a short pause.
    expect(page.locator("#undo")).to_be_enabled()


def test_undo_and_redo(editor: Page) -> None:
    expect(editor.locator("#undo")).to_be_disabled()
    add_text(editor, "First")
    editor.wait_for_timeout(400)
    add_text(editor, "Second")
    editor.wait_for_timeout(400)
    assert content(editor) == ["i-text:First", "i-text:Second"]

    editor.click("#undo")
    editor.wait_for_timeout(100)
    assert content(editor) == ["i-text:First"]
    editor.keyboard.press("ControlOrMeta+z")
    editor.wait_for_timeout(100)
    assert content(editor) == []
    expect(editor.locator("#undo")).to_be_disabled()

    editor.keyboard.press("ControlOrMeta+Shift+z")
    editor.wait_for_timeout(100)
    assert content(editor) == ["i-text:First"]
    editor.click("#redo")
    editor.wait_for_timeout(100)
    assert content(editor) == ["i-text:First", "i-text:Second"]
    expect(editor.locator("#redo")).to_be_disabled()


def test_undo_restores_size_and_image(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    editor.wait_for_timeout(400)
    before = editor.evaluate("window.buttonEditor.contentObjects()[0].scaleX")
    editor.select_option("#size", "50")
    editor.wait_for_timeout(400)
    editor.click("#undo")
    editor.wait_for_timeout(200)
    assert editor.input_value("#size") == "32"
    assert editor.evaluate("window.buttonEditor.size.key") == "32"
    restored = editor.evaluate("window.buttonEditor.contentObjects()[0].scaleX")
    assert restored == pytest.approx(before, abs=1e-3)


def test_design_survives_reload(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    editor.check('input[name="text-shape"][value="top"]', force=True)
    add_text(editor, "KEEP ME")
    editor.select_option("#size", "38")
    editor.wait_for_timeout(1000)  # record and save debounce

    editor.reload()
    wait_ready(editor)
    expect(editor.locator("#restored")).to_be_visible()
    expect(editor.locator("#size")).to_have_value("38")
    assert content(editor) == ["image:", "curved:KEEP ME"]

    # Clearing also empties the stored design.
    editor.click("#clear")
    editor.wait_for_timeout(1000)
    editor.reload()
    wait_ready(editor)
    expect(editor.locator("#restored")).to_be_hidden()
    assert content(editor) == []
    assert (
        editor.evaluate(
            """() => new Promise((resolve) => {
            const open = indexedDB.open("buttonmaker");
            open.onsuccess = () => {
                const req = open.result.transaction("images")
                    .objectStore("images").count();
                req.onsuccess = () => resolve(req.result);
            };
        })"""
        )
        == 0
    )


def test_large_images_are_scaled_down(
    editor: Page, tmp_path_factory: pytest.TempPathFactory
) -> None:
    path = tmp_path_factory.mktemp("big") / "wide.png"
    path.write_bytes(_png(4000, 1000))
    upload(editor, path)
    size = editor.evaluate(
        "(() => { const o = window.buttonEditor.contentObjects()[0];"
        " return [o.width, o.height]; })()"
    )
    assert size == [3000, 750]
