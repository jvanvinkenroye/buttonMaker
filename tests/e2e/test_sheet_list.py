"""Mixed and multi-page A4 sheets from the sheet list."""

import io
from pathlib import Path
from typing import cast

import pytest
from playwright.sync_api import Page, expect
from pypdf import PdfReader
from pypdf.generic import DictionaryObject

from tests.e2e.conftest import upload, wait_ready
from tests.e2e.test_editor import download_bytes

pytestmark = pytest.mark.e2e


def add_to_sheet(page: Page, qty: int) -> None:
    before = page.locator("#sheet-list li").count()
    page.fill("#sheet-qty", str(qty))
    page.click("#sheet-add")
    expect(page.locator("#sheet-list li")).to_have_count(before + 1)


def page_images(page: object) -> dict[str, tuple[int, int, int]]:
    """XObject name -> (width, height, placements) for one PDF page."""
    pdf_page = cast(DictionaryObject, page)
    resources = cast(DictionaryObject, pdf_page["/Resources"])
    xobjects = cast(DictionaryObject, resources["/XObject"])
    content = pdf_page.get_contents()  # type: ignore[attr-defined]
    data = content.get_data() if content is not None else b""
    result = {}
    for name, ref in xobjects.items():
        image = cast(DictionaryObject, ref.get_object())
        result[name] = (
            int(cast(int, image["/Width"])),
            int(cast(int, image["/Height"])),
            data.count(f"{name} Do".encode()),
        )
    return result


def test_mixed_sizes_make_a_multi_page_pdf(editor: Page, photo: Path) -> None:
    upload(editor, photo)
    expect(editor.locator("#sheet-qty")).to_have_value("30")  # one full page
    add_to_sheet(editor, 31)
    editor.select_option("#size", "50")
    add_to_sheet(editor, 2)
    expect(editor.locator("#sheet-info")).to_have_text(
        "A4 sheets: 33 buttons on 3 pages"
    )

    name, data = download_bytes(editor, "#download-pdf")
    assert name == "buttons-a4-33x-3p.pdf"
    reader = PdfReader(io.BytesIO(data))
    assert len(reader.pages) == 3
    pages = [page_images(p) for p in reader.pages]
    # 32 mm (489 px) fills one page of 30, then 1; 50 mm (722 px) gets its own page.
    assert pages[0]["/Im1"] == (489, 489, 30)
    assert pages[1]["/Im1"] == (489, 489, 1)
    assert pages[2]["/Im2"] == (722, 722, 2)
    assert pages[0]["/Im2"][2] == 0


def test_sheet_list_survives_reload_and_can_be_edited(
    editor: Page, photo: Path
) -> None:
    upload(editor, photo)
    add_to_sheet(editor, 5)
    add_to_sheet(editor, 7)
    editor.wait_for_timeout(300)
    editor.reload()
    wait_ready(editor)
    expect(editor.locator("#sheet-list li")).to_have_count(2)
    expect(editor.locator("#sheet-info")).to_have_text("A4 sheet: 12 buttons")

    qty = editor.locator("#sheet-list li").nth(1).locator("input")
    qty.fill("40")
    qty.dispatch_event("change")
    expect(editor.locator("#sheet-info")).to_have_text(
        "A4 sheets: 45 buttons on 2 pages"
    )

    editor.locator("#sheet-list li").first.get_by_role("button").click()
    expect(editor.locator("#sheet-list li")).to_have_count(1)
    editor.click("#sheet-clear")
    expect(editor.locator("#sheet-list li")).to_have_count(0)
    # An empty list falls back to one page of the current design.
    expect(editor.locator("#sheet-info")).to_have_text("A4 sheet: 30 buttons")
    name, _ = download_bytes(editor, "#download-pdf")
    assert name == "buttons-32mm-a4-30x.pdf"


def test_sheet_list_is_translated(page: Page, base_url: str, photo: Path) -> None:
    page.goto(f"{base_url}/?lang=de")
    wait_ready(page)
    upload(page, photo)
    add_to_sheet(page, 31)
    expect(page.locator("#sheet-info")).to_have_text(
        "A4-Bögen: 31 Buttons auf 2 Seiten"
    )
    expect(page.locator("#sheet-list li span")).to_have_text("32 mm Button")
