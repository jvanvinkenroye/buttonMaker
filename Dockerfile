# syntax=docker/dockerfile:1

# --- Build: install dependencies and the project into a venv -----------------
FROM ghcr.io/astral-sh/uv:0.14.0-python3.12-trixie-slim AS builder

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_NO_DEV=1 \
    # The interpreter path must match the runtime image, so use the system Python.
    UV_PYTHON_DOWNLOADS=0

WORKDIR /app

# Dependencies first, so this layer stays cached when only the code changes.
RUN --mount=type=cache,target=/root/.cache/uv \
    --mount=type=bind,source=uv.lock,target=uv.lock \
    --mount=type=bind,source=pyproject.toml,target=pyproject.toml \
    uv sync --locked --no-install-project

COPY pyproject.toml uv.lock README.md LICENSE ./
COPY src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-editable

# --- Runtime: slim image without uv, as an unprivileged user -----------------
FROM python:3.12.16-slim-trixie

RUN groupadd --system --gid 999 app \
    && useradd --system --gid 999 --uid 999 --create-home --home-dir /home/app app

COPY --from=builder --chown=app:app /app/.venv /app/.venv

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    PORT=8080

USER app
WORKDIR /app
EXPOSE 8080

CMD ["sh", "-c", "exec gunicorn --bind 0.0.0.0:${PORT} --workers 2 --access-logfile - 'buttonmaker:create_app()'"]
