import re
from pathlib import Path

import pytest
from flask.testing import FlaskClient

from buttonmaker import create_app
from buttonmaker.assets import static_version
from buttonmaker.i18n import CLIENT_KEYS, LANGUAGES, TRANSLATIONS
from buttonmaker.sizes import DEFAULT_SIZE, SIZES


@pytest.fixture
def client() -> FlaskClient:
    app = create_app()
    app.config["TESTING"] = True
    return app.test_client()


def test_index_renders_editor(client: FlaskClient) -> None:
    resp = client.get("/")
    assert resp.status_code == 200
    assert b'id="editor"' in resp.data
    assert b"fabric.min.js" in resp.data


def test_sizes_api(client: FlaskClient) -> None:
    data = client.get("/api/sizes").get_json()
    assert data["default"] == DEFAULT_SIZE
    assert [s["key"] for s in data["sizes"]] == [s.key for s in SIZES]


@pytest.mark.parametrize("size", SIZES, ids=lambda s: s.key)
def test_size_rings_are_nested(size) -> None:  # type: ignore[no-untyped-def]
    assert size.paper_mm > size.outer_mm > size.motif_mm > size.safe_mm > 0


def test_default_size_exists() -> None:
    assert DEFAULT_SIZE in {s.key for s in SIZES}


def test_healthz(client: FlaskClient) -> None:
    resp = client.get("/healthz")
    assert resp.status_code == 200
    assert resp.get_json() == {"status": "ok"}


# --- Languages ---------------------------------------------------------------


def test_translations_have_identical_keys() -> None:
    keys = {lang: set(table) for lang, table in TRANSLATIONS.items()}
    assert set(keys) == set(LANGUAGES)
    assert keys["en"] == keys["de"]
    assert set(CLIENT_KEYS) <= keys["en"]


def test_english_is_the_default(client: FlaskClient) -> None:
    html = client.get("/").get_data(as_text=True)
    assert '<html lang="en">' in html
    assert "Download PNG" in html


def test_accept_language_selects_german(client: FlaskClient) -> None:
    html = client.get("/", headers={"Accept-Language": "de-DE,de;q=0.9"}).get_data(
        as_text=True
    )
    assert '<html lang="de">' in html
    assert "PNG herunterladen" in html


def test_query_wins_and_is_remembered(client: FlaskClient) -> None:
    resp = client.get("/?lang=de", headers={"Accept-Language": "en"})
    assert '<html lang="de">' in resp.get_data(as_text=True)
    assert "lang=de" in resp.headers["Set-Cookie"]
    # The cookie now overrides the browser preference.
    again = client.get("/", headers={"Accept-Language": "en"})
    assert '<html lang="de">' in again.get_data(as_text=True)


def test_unknown_language_falls_back(client: FlaskClient) -> None:
    resp = client.get("/?lang=xx")
    assert '<html lang="en">' in resp.get_data(as_text=True)
    assert "Set-Cookie" not in resp.headers


def test_html_varies_by_language(client: FlaskClient) -> None:
    vary = client.get("/").headers["Vary"]
    assert "Accept-Language" in vary and "Cookie" in vary


def test_client_strings_are_embedded(client: FlaskClient) -> None:
    html = client.get("/?lang=de").get_data(as_text=True)
    assert '<script type="application/json" id="i18n">' in html
    assert "A4-Bogen: {n} Buttons" in html


# --- Guide -------------------------------------------------------------------


@pytest.mark.parametrize("lang", LANGUAGES)
def test_guide_links_existing_screenshots(client: FlaskClient, lang: str) -> None:
    resp = client.get(f"/guide?lang={lang}")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    assert f'<html lang="{lang}">' in html
    images = re.findall(r'src="(/assets/[^"]+/tutorial/[^"]+)"', html)
    assert len(images) == 9
    for src in images:
        assert f"/tutorial/{lang}/" in src
        assert client.get(src).status_code == 200, src


def test_old_german_guide_url_redirects(client: FlaskClient) -> None:
    resp = client.get("/anleitung")
    assert resp.status_code == 301
    assert resp.headers["Location"].endswith("/guide?lang=de")


def test_editor_links_guide(client: FlaskClient) -> None:
    assert b'href="/guide"' in client.get("/").data


def test_editor_offers_a4_sheet(client: FlaskClient) -> None:
    data = client.get("/").data
    assert b'id="download-pdf"' in data
    assert client.get("/static/js/sheet.js").status_code == 200
    assert "js/tools.js" in data.decode()


@pytest.mark.parametrize(
    ("lang", "editor_text", "guide_text"),
    [
        ("en", "only in this browser", "never sent to the server"),
        ("de", "nur in diesem Browser", "nicht an den Server"),
    ],
)
def test_pages_explain_images_stay_local(
    client: FlaskClient, lang: str, editor_text: str, guide_text: str
) -> None:
    assert editor_text in client.get(f"/?lang={lang}").get_data(as_text=True)
    assert guide_text in client.get(f"/guide?lang={lang}").get_data(as_text=True)


# --- Security headers --------------------------------------------------------


@pytest.mark.parametrize(
    "path", ["/", "/guide", "/api/sizes", "/healthz", "/static/js/tools.js"]
)
def test_security_headers_on_every_response(client: FlaskClient, path: str) -> None:
    headers = client.get(path).headers
    csp = headers["Content-Security-Policy"]
    assert "default-src 'self'" in csp
    assert "script-src 'self'" in csp
    assert "'unsafe-inline'" not in csp
    assert "frame-ancestors 'none'" in csp
    assert headers["X-Content-Type-Options"] == "nosniff"
    assert headers["Referrer-Policy"] == "no-referrer"
    assert "camera=()" in headers["Permissions-Policy"]


def test_hsts_only_over_https(client: FlaskClient) -> None:
    assert "Strict-Transport-Security" not in client.get("/").headers
    forwarded = client.get("/", headers={"X-Forwarded-Proto": "https"})
    assert forwarded.headers["Strict-Transport-Security"].startswith("max-age=")


def test_language_cookie_is_secure_behind_https_proxy(client: FlaskClient) -> None:
    resp = client.get("/?lang=de", headers={"X-Forwarded-Proto": "https"})
    assert "Secure" in resp.headers["Set-Cookie"]


# --- Asset caching -----------------------------------------------------------


def asset_urls(html: str) -> list[str]:
    return re.findall(r'(?:src|href)="(/assets/[^"]+)"', html)


def test_pages_use_versioned_assets(client: FlaskClient) -> None:
    urls = asset_urls(client.get("/").get_data(as_text=True))
    assert {u.rsplit("/", 2)[-2] + "/" + u.rsplit("/", 1)[-1] for u in urls} >= {
        "css/app.css",
        "js/tools.js",
        "vendor/fabric.min.js",
    }
    assert len({u.split("/")[2] for u in urls}) == 1  # one version for all


def test_versioned_assets_are_immutable(client: FlaskClient) -> None:
    url = asset_urls(client.get("/").get_data(as_text=True))[0]
    cache = client.get(url).headers["Cache-Control"]
    assert "immutable" in cache and "max-age=31536000" in cache


def test_outdated_version_is_not_cached(client: FlaskClient) -> None:
    resp = client.get("/assets/0000outdated/js/tools.js")
    assert resp.status_code == 200
    assert "no-cache" in resp.headers["Cache-Control"]
    assert client.get("/assets/0000outdated/js/missing.js").status_code == 404


def test_version_changes_with_content(tmp_path: Path) -> None:
    (tmp_path / "a.js").write_text("one")
    before = static_version(tmp_path)
    assert static_version(tmp_path) == before
    (tmp_path / "a.js").write_text("two")
    assert static_version(tmp_path) != before


# --- Fonts -------------------------------------------------------------------


def test_every_bundled_font_has_a_file_and_license() -> None:
    static = Path(create_app().static_folder or "")
    css = (static / "css/fonts.css").read_text()
    files = re.findall(r'url\("\.\./fonts/([^"]+)"\)', css)
    assert len(files) == 4
    for name in files:
        assert (static / "fonts" / name).stat().st_size > 1000
    licenses = list((static / "fonts").glob("OFL-*.txt"))
    assert len(licenses) == len(files)
    for license_file in licenses:
        text = license_file.read_text()
        assert "SIL Open Font License, Version 1.1" in text
        assert "with Reserved Font Name" not in text
