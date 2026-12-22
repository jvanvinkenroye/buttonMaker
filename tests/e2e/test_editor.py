"""Browser tests: export formats, curved text and touch gestures."""

import io
import struct
from pathlib import Path
from typing import cast

import pytest
from playwright.sync_api import Browser, Page, expect
from pypdf import PdfReader
from pypdf.generic import DictionaryObject, NumberObject

from tests.e2e.conftest import upload, wait_ready

pytestmark = pytest.mark.e2e

PT_PER_MM = 72 / 25.4


def png_chunks(data: bytes) -> dict[bytes, bytes]:
    assert data[:8] == b"\x89PNG\r\n\x1a\n"
    chunks: dict[bytes, bytes] = {}
    pos = 8
    while pos < len(data):
        (length,) = struct.unpack(">I", data[pos : pos + 4])
        kind = data[pos + 4 : pos + 8]
        chunks.setdefault(kind, data[pos + 8 : pos + 8 + length])
        pos += 12 + length
    return chunks


def download_bytes(page: Page, selector: str) -> tuple[str, bytes]:
    with page.expect_download() as info:
        page.click(selector)
    download = info.value
    path = download.path()
    return download.suggested_filename, Path(path).read_bytes()


@pytest.mark.parametrize(("size", "pixels"), [("32", 489), ("50", 722)])
def test_png_export_has_size_and_dpi(
    editor: Page, photo: Path, size: str, pixels: int
) -> None:
    upload(editor, photo)
    editor.select_option("#size", size)
    name, data = download_bytes(editor, "#download")
    assert name == f"button-{size}mm-300dpi.png"

    chunks = png_chunks(data)
    width, height = struct.unpack(">II", chunks[b"IHDR"][:8])
    assert (width, height) == (pixels, pixels)
    ppm_x, ppm_y, unit = struct.unpack(">IIB", chunks[b"pHYs"])
    assert ppm_x == ppm_y == round(300 / 0.0254)
    assert unit == 1


def test_pdf_sheet_is_a4_with_300_dpi_image(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    name, data = download_bytes(editor, "#download-pdf")
    assert name == "buttons-32mm-a4-30x.pdf"

    reader = PdfReader(io.BytesIO(data))
    assert len(reader.pages) == 1
    page = reader.pages[0]
    assert float(page.mediabox.width) == pytest.approx(210 * PT_PER_MM, abs=0.1)
    assert float(page.mediabox.height) == pytest.approx(297 * PT_PER_MM, abs=0.1)

    resources = cast(DictionaryObject, page["/Resources"])
    xobjects = cast(DictionaryObject, resources["/XObject"])
    assert list(xobjects) == ["/Im1"]
    image = cast(DictionaryObject, xobjects["/Im1"].get_object())
    assert (image["/Width"], image["/Height"]) == (NumberObject(489), NumberObject(489))
    content = page.get_contents()
    assert content is not None
    assert content.get_data().count(b"/Im1 Do") == 30


def test_curved_text_has_one_object_per_character(editor: Page) -> None:
    editor.check('input[name="text-shape"][value="top"]', force=True)
    editor.fill("#text-value", "HELLO WORLD")
    editor.click("#add-text")
    spec = editor.evaluate(
        """() => {
            const obj = window.buttonEditor.canvas.getActiveObject();
            return { text: obj.curvedText.text, side: obj.curvedText.side,
                     glyphs: obj.getObjects().length };
        }"""
    )
    assert spec == {"text": "HELLO WORLD", "side": "top", "glyphs": len("HELLO WORLD")}


def test_switching_shape_converts_selected_text(editor: Page) -> None:
    editor.fill("#text-value", "Badge")
    editor.click("#add-text")
    editor.check('input[name="text-shape"][value="bottom"]', force=True)
    side = editor.evaluate(
        "() => window.buttonEditor.canvas.getActiveObject().curvedText?.side"
    )
    assert side == "bottom"


def test_pinch_scales_and_rotates_selection(
    browser: Browser, base_url: str, photo: Path
) -> None:
    # Touch events only reach the page in a context that reports touch support.
    context = browser.new_context(has_touch=True)
    editor = context.new_page()
    editor.goto(f"{base_url}/?lang=en")
    wait_ready(editor)
    # An image, because a tap on selected text makes Fabric start editing it.
    upload(editor, photo)
    result = editor.evaluate(
        """() => {
            const ed = window.buttonEditor;
            const obj = ed.canvas.getActiveObject();
            const before = { scale: obj.scaleX, angle: obj.angle };
            const el = ed.canvas.upperCanvasEl;
            const touch = (id, x, y) => new Touch({ identifier: id, target: el,
                                                    clientX: x, clientY: y });
            const fire = (type, touches) => el.dispatchEvent(new TouchEvent(type, {
                touches, targetTouches: touches, changedTouches: touches,
                bubbles: true, cancelable: true }));
            // Fingers on the object, in client coordinates.
            const rect = el.getBoundingClientRect();
            const k = rect.width / ed.canvas.width;
            const c = obj.getCenterPoint();
            const x = rect.left + c.x * k;
            const y = rect.top + c.y * k;
            fire("touchstart", [touch(1, x - 20, y), touch(2, x + 20, y)]);
            // Twice the distance and a quarter turn.
            fire("touchmove", [touch(1, x, y - 40), touch(2, x, y + 40)]);
            fire("touchend", []);
            return { before, after: { scale: obj.scaleX, angle: obj.angle },
                     unlocked: !obj.lockMovementX && !obj.lockMovementY };
        }"""
    )
    assert result["after"]["scale"] == pytest.approx(result["before"]["scale"] * 2)
    assert result["after"]["angle"] == pytest.approx(result["before"]["angle"] + 90)
    assert result["unlocked"]
    context.close()


def test_language_switch_translates_client_strings(editor: Page) -> None:
    assert editor.text_content("#sheet-info") == "A4 sheet: 30 buttons"
    editor.click('.lang-switch a[hreflang="de"]')
    # Locator assertions poll without eval, which the CSP would block.
    expect(editor.locator("#sheet-info")).to_have_text("A4-Bogen: 30 Buttons")
    expect(editor.locator(".legend")).to_contain_text("41,4 mm")


PINCH_SELECTED = """() => {
    const ed = window.buttonEditor;
    const obj = ed.canvas.getActiveObject();
    const el = ed.canvas.upperCanvasEl;
    const rect = el.getBoundingClientRect();
    const k = rect.width / ed.canvas.width;
    const c = obj.getCenterPoint();
    const x = rect.left + c.x * k;
    const y = rect.top + c.y * k;
    const touch = (id, tx, ty) => new Touch({ identifier: id, target: el,
                                              clientX: tx, clientY: ty });
    const fire = (type, touches, changed) => el.dispatchEvent(new TouchEvent(type, {
        touches, targetTouches: touches, changedTouches: changed ?? touches,
        bubbles: true, cancelable: true }));
    const a = touch(1, x - 20, y);
    const b = touch(2, x + 20, y);
    fire("touchstart", [a, b]);
    const a2 = touch(1, x - 40, y);
    const b2 = touch(2, x + 40, y);
    fire("touchmove", [a2, b2]);
    fire("touchend", [b2], [a2]);
    fire("touchend", [], [b2]);
    const now = ed.canvas.getActiveObject();
    return { editing: now.isEditing, scale: now.scaleX,
             locked: now.lockMovementX || now.lockMovementY };
}"""


def test_pinch_on_selected_text_does_not_start_editing(
    browser: Browser, base_url: str
) -> None:
    context = browser.new_context(has_touch=True)
    page = context.new_page()
    page.goto(f"{base_url}/?lang=en")
    wait_ready(page)
    page.fill("#text-value", "Pinch me")
    page.click("#add-text")
    result = page.evaluate(PINCH_SELECTED)
    assert result["scale"] == pytest.approx(2)
    assert not result["editing"]  # no keyboard popping up on phones
    assert not result["locked"]
    # A plain tap on the selected text still starts editing.
    box = page.locator(".upper-canvas").bounding_box()
    assert box
    page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(100)
    assert page.evaluate("window.buttonEditor.canvas.getActiveObject().isEditing")
    context.close()
