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
from werkzeug.middleware.proxy_fix import ProxyFix

from buttonmaker.assets import ONE_YEAR, init_assets
from buttonmaker.i18n import (
    COOKIE_NAME,
    LANGUAGES,
    client_strings,
    select_locale,
    translate,
)
from buttonmaker.sizes import DEFAULT_SIZE, SIZES

# Everything is served by the app itself. Images come from blob: (uploads) and data:
# (preview, favicon) URLs. The i18n JSON block is not executed, so no inline scripts.
CSP_DIRECTIVES = (
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "style-src 'self'",
    "script-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
)
CONTENT_SECURITY_POLICY = "; ".join(CSP_DIRECTIVES)

SECURITY_HEADERS = {
    "Content-Security-Policy": CONTENT_SECURITY_POLICY,
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}


def create_app() -> Flask:
    app = Flask(__name__)
    # fly.io terminates TLS and forwards the original scheme and client address.
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)  # type: ignore[method-assign]
    init_assets(app)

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

    @app.after_request
    def security_headers(response: Response) -> Response:
        for name, value in SECURITY_HEADERS.items():
            response.headers.setdefault(name, value)
        if request.is_secure:
            response.headers.setdefault(
                "Strict-Transport-Security", f"max-age={ONE_YEAR}"
            )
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
