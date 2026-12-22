"""Snapping to the centre and image filters."""

from pathlib import Path

import pytest
from playwright.sync_api import Page

from tests.e2e.conftest import upload, wait_ready

pytestmark = pytest.mark.e2e

CENTRE_PIXEL = """() => {
    const c = window.buttonEditor.render();
    const [r, g, b] = c.getContext("2d").getImageData(c.width / 2, c.height / 2, 1, 1).data;
    return [r, g, b];
}"""


def drag_selected_by(
    page: Page, dx: float, dy: float, alt: bool = False
) -> list[float]:
    """Drags the selected object by (dx, dy) canvas px; returns its new centre."""
    box = page.locator(".upper-canvas").bounding_box()
    assert box
    k = box["width"] / 520
    x, y = box["x"] + 260 * k, box["y"] + 260 * k
    if alt:
        page.keyboard.down("Alt")
    page.mouse.move(x, y)
    page.mouse.down()
    steps = 5
    for i in range(1, steps + 1):
        page.mouse.move(x + dx * k * i / steps, y + dy * k * i / steps)
    page.mouse.up()
    if alt:
        page.keyboard.up("Alt")
    centre: list[float] = page.evaluate(
        "(() => { const c = window.buttonEditor.canvas.getActiveObject()"
        ".getCenterPoint(); return [c.x, c.y]; })()"
    )
    return centre


def test_moving_snaps_to_centre(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    assert drag_selected_by(editor, 4, -3) == pytest.approx([260, 260], abs=0.01)
    moved = drag_selected_by(editor, 40, 0)
    assert moved[0] == pytest.approx(300, abs=1)
    assert moved[1] == pytest.approx(260, abs=0.01)
    # Back near the centre, but with Alt held: no snapping.
    free = drag_selected_by(editor, -37, 4, alt=True)
    assert free[0] == pytest.approx(263, abs=1)
    assert free[1] == pytest.approx(264, abs=1)


def test_snap_lines_are_not_exported(editor: Page) -> None:
    assert editor.evaluate(
        "window.buttonEditor.canvas.getObjects().filter((o) => o.type === 'line')"
        ".every((o) => o.isGuide)"
    )


def test_grayscale_and_reset(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    r, g, b = editor.evaluate(CENTRE_PIXEL)
    assert b - g > 40  # the test image is bluish

    editor.check("#grayscale")
    r, g, b = editor.evaluate(CENTRE_PIXEL)
    assert max(r, g, b) - min(r, g, b) <= 2

    editor.click("#reset-adjust")
    r, g, b = editor.evaluate(CENTRE_PIXEL)
    assert b - g > 40
    assert not editor.is_checked("#grayscale")


def test_adjustments_survive_reload(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    editor.eval_on_selector(
        "#brightness", "el => { el.value = 30; el.dispatchEvent(new Event('input')); }"
    )
    before = editor.evaluate(CENTRE_PIXEL)
    editor.wait_for_timeout(1000)  # record and save debounce
    editor.reload()
    wait_ready(editor)
    assert (
        editor.evaluate("window.buttonEditor.contentObjects()[0].adjust.brightness")
        == 30
    )
    assert editor.evaluate(CENTRE_PIXEL) == before
    editor.evaluate(
        "window.buttonEditor.canvas.setActiveObject("
        "window.buttonEditor.contentObjects()[0])"
    )
    editor.evaluate("window.buttonEditor.canvas.fire('selection:created', {})")
    assert editor.input_value("#brightness") == "30"
