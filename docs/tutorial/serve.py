"""Runs the app for the guide screenshots, plus helper.js.

Started by the server: entry in shots.yml.
"""

from pathlib import Path

from flask import send_from_directory
from flask.typing import ResponseReturnValue

from buttonmaker import create_app

HERE = Path(__file__).resolve().parent
PORT = 5099

app = create_app()


@app.get("/tutorial-helper.js")
def tutorial_helper() -> ResponseReturnValue:
    return send_from_directory(HERE, "helper.js", mimetype="text/javascript")


if __name__ == "__main__":
    app.run(port=PORT)
