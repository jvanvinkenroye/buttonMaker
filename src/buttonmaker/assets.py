"""Versioned static URLs, so browsers may cache assets for a year.

The version is a hash over every file in the static folder. Any change gives new URLs,
and relative ES-module imports (`./editor.js`) stay inside the same versioned path,
so no build step is needed.
"""

import hashlib
from pathlib import Path

from flask import Flask, Response, send_from_directory, url_for

ONE_YEAR = 365 * 24 * 3600
ENDPOINT = "assets"


def static_version(folder: Path) -> str:
    digest = hashlib.sha256()
    for path in sorted(p for p in folder.rglob("*") if p.is_file()):
        digest.update(path.relative_to(folder).as_posix().encode())
        digest.update(b"\0")
        digest.update(path.read_bytes())
    return digest.hexdigest()[:12]


def init_assets(app: Flask) -> None:
    assert app.static_folder is not None
    folder = Path(app.static_folder)
    current = static_version(folder)

    def asset_url(filename: str) -> str:
        return url_for(ENDPOINT, version=current, filename=filename)

    @app.get("/assets/<version>/<path:filename>", endpoint=ENDPOINT)
    def assets(version: str, filename: str) -> Response:
        response = send_from_directory(folder, filename)
        if version == current:
            response.cache_control.public = True
            response.cache_control.max_age = ONE_YEAR
            response.cache_control.immutable = True
        else:
            # A page from before a deploy: serve the current file, but never cache it
            # under the old version's URL.
            response.cache_control.no_cache = True
        return response

    app.config["ASSET_VERSION"] = current
    app.jinja_env.globals["asset_url"] = asset_url
