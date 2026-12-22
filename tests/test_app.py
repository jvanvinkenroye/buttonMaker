import re

import pytest
from flask.testing import FlaskClient

from buttonmaker import create_app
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


def test_anleitung_links_existing_screenshots(client: FlaskClient) -> None:
    resp = client.get("/anleitung")
    assert resp.status_code == 200
    html = resp.get_data(as_text=True)
    images = re.findall(r'src="(/static/tutorial/[^"]+)"', html)
    assert len(images) == 9
    for src in images:
        assert client.get(src).status_code == 200, src


def test_editor_links_anleitung(client: FlaskClient) -> None:
    assert b'href="/anleitung"' in client.get("/").data


def test_editor_offers_a4_sheet(client: FlaskClient) -> None:
    data = client.get("/").data
    assert b'id="download-pdf"' in data
    assert client.get("/static/js/sheet.js").status_code == 200


def test_pages_explain_images_stay_local(client: FlaskClient) -> None:
    assert b"nicht hochgeladen" in client.get("/").data
    assert b"nicht an den Server" in client.get("/anleitung").data
