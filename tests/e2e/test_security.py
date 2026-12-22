"""The Content-Security-Policy must not block anything the app does."""

from pathlib import Path

import pytest
from playwright.sync_api import Page

from tests.e2e.conftest import upload

pytestmark = pytest.mark.e2e

COLLECT_VIOLATIONS = """
window.__cspViolations = [];
document.addEventListener("securitypolicyviolation", (e) => {
  window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`);
});
"""


def test_no_csp_violations_in_editor(page: Page, base_url: str, photo: Path) -> None:
    page.add_init_script(COLLECT_VIOLATIONS)
    page.goto(f"{base_url}/?lang=en")
    page.wait_for_function("window.buttonEditor")
    upload(page, photo)
    page.check('input[name="text-shape"][value="top"]', force=True)
    page.fill("#text-value", "CSP CHECK")
    page.click("#add-text")
    for selector in ("#download", "#download-pdf"):
        with page.expect_download():
            page.click(selector)
    # The preview image is a data: URL that has to load under img-src.
    page.wait_for_function("document.getElementById('preview').naturalWidth > 0")
    assert page.evaluate("window.__cspViolations") == []


@pytest.mark.parametrize("lang", ["en", "de"])
def test_no_csp_violations_in_guide(page: Page, base_url: str, lang: str) -> None:
    page.add_init_script(COLLECT_VIOLATIONS)
    page.goto(f"{base_url}/guide?lang={lang}")
    # Screenshots are lazy-loaded; scroll so all of them are requested.
    page.evaluate("window.scrollTo(0, document.body.scrollHeight)")
    page.wait_for_load_state("networkidle")
    assert page.evaluate("window.__cspViolations") == []
