"""Live server and helpers for the browser tests (pytest-playwright)."""

import struct
import threading
import time
import zlib
from collections.abc import Iterator
from pathlib import Path

import pytest
from playwright.sync_api import Page
from werkzeug.serving import make_server

from buttonmaker import create_app


@pytest.fixture(scope="session")
def base_url() -> Iterator[str]:
    server = make_server("127.0.0.1", 0, create_app(), threaded=True)
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


def _png(width: int, height: int) -> bytes:
    """Small RGB PNG with a horizontal gradient, written without extra libraries."""

    def chunk(kind: bytes, data: bytes) -> bytes:
        body = kind + data
        return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))

    rows = b"".join(
        b"\x00" + bytes(v for x in range(width) for v in (x * 255 // width, 80, 160))
        for _ in range(height)
    )
    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(rows))
        + chunk(b"IEND", b"")
    )


@pytest.fixture(scope="session")
def photo(tmp_path_factory: pytest.TempPathFactory) -> Path:
    path = tmp_path_factory.mktemp("images") / "photo.png"
    path.write_bytes(_png(1200, 800))
    return path


def wait_until(page: Page, expression: str, timeout: float = 10.0) -> None:
    """Polls a JavaScript expression until it is truthy.

    page.wait_for_function compiles string predicates with eval in the page, which
    the Content-Security-Policy blocks; page.evaluate goes through the DevTools
    protocol and is not affected.
    """
    deadline = time.monotonic() + timeout
    while not page.evaluate(expression):
        if time.monotonic() > deadline:
            raise TimeoutError(f"timed out waiting for {expression}")
        time.sleep(0.05)


def wait_ready(page: Page) -> None:
    page.locator("html[data-ready]").wait_for(state="attached")


@pytest.fixture
def editor(page: Page, base_url: str) -> Page:
    page.goto(f"{base_url}/?lang=en")
    wait_ready(page)
    return page


def upload(page: Page, path: Path, count: int = 1) -> None:
    before = page.evaluate("window.buttonEditor.contentObjects().length")
    page.set_input_files("#upload", str(path))
    wait_until(page, f"window.buttonEditor.contentObjects().length >= {before + count}")
