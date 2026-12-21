from flask import Flask, jsonify, render_template
from flask.typing import ResponseReturnValue

from buttonmaker.sizes import DEFAULT_SIZE, SIZES


def create_app() -> Flask:
    app = Flask(__name__)

    @app.get("/")
    def index() -> ResponseReturnValue:
        return render_template("index.html", sizes=SIZES, default_size=DEFAULT_SIZE)

    @app.get("/anleitung")
    def anleitung() -> ResponseReturnValue:
        return render_template("anleitung.html")

    @app.get("/api/sizes")
    def sizes() -> ResponseReturnValue:
        return jsonify({"default": DEFAULT_SIZE, "sizes": [s.to_dict() for s in SIZES]})

    @app.get("/healthz")
    def healthz() -> ResponseReturnValue:
        return {"status": "ok"}

    return app
