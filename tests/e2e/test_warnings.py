"""Print warnings under the preview."""

from pathlib import Path

import pytest
from playwright.sync_api import Page, expect

from tests.e2e.conftest import _png, upload

pytestmark = pytest.mark.e2e


@pytest.fixture(scope="module")
def small_photo(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("small") / "small.png"
    path.write_bytes(_png(400, 300))
    return path


def warnings(page: Page) -> list[str]:
    result: list[str] = page.evaluate(
        "[...document.querySelectorAll('#warnings li')].map((li) => li.dataset.warning)"
    )
    return result


def set_range(page: Page, selector: str, value: int) -> None:
    page.eval_on_selector(
        selector,
        "(el, v) => { el.value = v; el.dispatchEvent(new Event('input')); }",
        value,
    )


def test_low_resolution_warning(editor: Page, small_photo: Path) -> None:
    upload(editor, small_photo)
    editor.wait_for_timeout(100)
    assert warnings(editor) == []  # 400x300 filling a 32 mm button is ~184 dpi

    set_range(editor, "#image-scale", 200)
    expect(editor.locator('[data-warning="warn_low_dpi"]')).to_contain_text("92 dpi")

    editor.click("#fit-image")
    expect(editor.locator("#warnings li")).to_have_count(0)


def test_text_outside_safe_zone(editor: Page) -> None:
    editor.fill("#text-value", "Summer")
    editor.click("#add-text")
    editor.wait_for_timeout(100)
    assert warnings(editor) == []  # 40 px text in the middle

    set_range(editor, "#text-size", 120)
    expect(editor.locator('[data-warning="warn_text_outside"]')).to_be_visible()


def test_curved_text_outside_safe_zone(editor: Page) -> None:
    editor.check('input[name="text-shape"][value="top"]', force=True)
    editor.fill("#text-value", "ARC")
    editor.click("#add-text")
    editor.wait_for_timeout(100)
    assert warnings(editor) == []

    set_range(editor, "#curve-radius", 110)
    expect(editor.locator('[data-warning="warn_text_outside"]')).to_be_visible()


def test_warnings_are_translated(page: Page, base_url: str, small_photo: Path) -> None:
    page.goto(f"{base_url}/?lang=de")
    page.locator("html[data-ready]").wait_for(state="attached")
    upload(page, small_photo)
    set_range(page, "#image-scale", 200)
    expect(page.locator("#warnings li")).to_contain_text("Geringe Bildauflösung")
