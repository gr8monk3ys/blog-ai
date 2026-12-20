"""Rejections made by middleware reach the browser as what they are.

The IP rate limiter and the request validator ran outside FastAPI's exception
handlers and raised HTTPException, so a rate-limited request came back as
`500 Internal server error: HTTPException` with no CORS headers (the browser
reported a CORS failure, not a 429) and no Retry-After. CORS preflights also
counted against the per-minute budget, so each API call from the web app cost
two of the 60 requests.
"""

import importlib
import os

import pytest
from fastapi.testclient import TestClient

ORIGIN = "http://localhost:3000"
# Public, and not on the rate limiter's exclude list ("/" and "/health" are).
PATH = "/api/payments/pricing"


@pytest.fixture
def limited_client():
    os.environ["RATE_LIMIT_ENABLED"] = "true"
    os.environ["RATE_LIMIT_GENERAL"] = "3"
    import server
    from src.config import get_settings

    get_settings.cache_clear()
    importlib.reload(server)
    try:
        yield TestClient(server.app, raise_server_exceptions=False)
    finally:
        os.environ["RATE_LIMIT_ENABLED"] = "false"
        os.environ.pop("RATE_LIMIT_GENERAL", None)
        get_settings.cache_clear()
        importlib.reload(server)


def test_rate_limited_request_is_a_429_the_browser_can_read(limited_client):
    statuses = [
        limited_client.get(PATH, headers={"Origin": ORIGIN}).status_code
        for _ in range(3)
    ]
    assert statuses == [200, 200, 200]

    resp = limited_client.get(PATH, headers={"Origin": ORIGIN})

    assert resp.status_code == 429
    assert resp.headers.get("access-control-allow-origin") == ORIGIN
    assert resp.headers.get("retry-after") == "60"
    assert resp.json()["error_code"] == "RATE_LIMIT_EXCEEDED"


def test_cors_preflights_do_not_spend_the_rate_limit(limited_client):
    preflight = {
        "Origin": ORIGIN,
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "x-api-key",
    }
    for _ in range(10):
        assert limited_client.options(PATH, headers=preflight).status_code == 200

    assert limited_client.get(PATH, headers={"Origin": ORIGIN}).status_code == 200


def test_oversized_body_is_a_413_not_a_500(limited_client):
    resp = limited_client.post(
        "/generate-blog",
        headers={
            "Origin": ORIGIN,
            "Content-Type": "application/json",
            "Content-Length": str(50 * 1024 * 1024),
        },
        content=b"{}",
    )

    assert resp.status_code == 413
    assert resp.headers.get("access-control-allow-origin") == ORIGIN


def test_ordinary_requests_do_not_use_up_the_generation_limit():
    """The IP limiter kept one list of request times per IP and compared the
    generation endpoints' smaller limit (10/min in production) against it, so
    ten page-load API calls in a minute made the next "Generate" a 429."""
    from fastapi import FastAPI

    from app.middleware.rate_limit import RateLimitMiddleware

    app = FastAPI()

    @app.get("/api/payments/pricing")
    def pricing():
        return {"ok": True}

    @app.post("/api/v1/generate-blog")
    def generate():
        return {"ok": True}

    app.add_middleware(RateLimitMiddleware, general_limit=20, generation_limit=2)
    client = TestClient(app)

    for _ in range(5):
        assert client.get("/api/payments/pricing").status_code == 200

    assert client.post("/api/v1/generate-blog").status_code == 200
    assert client.post("/api/v1/generate-blog").status_code == 200
    assert client.post("/api/v1/generate-blog").status_code == 429
