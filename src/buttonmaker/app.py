from typing import Any

from flask import (
    Flask,
    Response,
    g,
    jsonify,
    redirect,
    render_template,
    request,
    url_for,
)
from flask.typing import ResponseReturnValue

from buttonmaker.i18n import (
    COOKIE_NAME,
    LANGUAGES,
    client_strings,
    select_locale,
    translate,
)
from buttonmaker.sizes import DEFAULT_SIZE, SIZES

ONE_YEAR = 365 * 24 * 3600


def create_app() -> Flask:
    app = Flask(__name__)

    @app.before_request
    def set_locale() -> None:
        g.locale = select_locale(request)

    @app.context_processor
    def inject_i18n() -> dict[str, Any]:
        locale: str = g.get("locale", "en")
        return {
            "lang": locale,
            "languages": LANGUAGES,
            "_": lambda key, **params: translate(locale, key, **params),
            "client_strings": client_strings(locale),
        }

    @app.after_request
    def remember_locale(response: Response) -> Response:
        chosen = request.args.get("lang")
        if chosen in LANGUAGES:
            response.set_cookie(
                COOKIE_NAME,
                chosen,
                max_age=ONE_YEAR,
                samesite="Lax",
                secure=request.is_secure,
            )
        # Pages differ by language, so shared caches must keep the variants apart.
        if response.mimetype == "text/html":
            response.vary.update(("Accept-Language", "Cookie"))
        return response

    @app.get("/")
    def index() -> ResponseReturnValue:
        return render_template("index.html", sizes=SIZES, default_size=DEFAULT_SIZE)

    @app.get("/guide")
    def guide() -> ResponseReturnValue:
        return render_template(f"guide_{g.locale}.html")

    # Old German URL from before the guide was bilingual.
    @app.get("/anleitung")
    def anleitung() -> ResponseReturnValue:
        return redirect(url_for("guide", lang="de"), code=301)

    @app.get("/api/sizes")
    def sizes() -> ResponseReturnValue:
        return jsonify({"default": DEFAULT_SIZE, "sizes": [s.to_dict() for s in SIZES]})

    @app.get("/healthz")
    def healthz() -> ResponseReturnValue:
        return {"status": "ok"}

    return app
