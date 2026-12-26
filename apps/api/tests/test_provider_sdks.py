"""generate_text() through the real provider SDKs, against a local HTTP server.

The other text-generation tests replace the SDK modules with mocks, which
cannot notice a retry that never fires or a call the installed SDK doesn't
have. Here each SDK sends real requests to a scripted server on localhost, so
the number of attempts is what a provider would really receive.
"""

import importlib
import json
import os
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from unittest.mock import patch

import pytest

from src.text_generation import core
from src.text_generation.core import TextGenerationError, generate_text
from src.text_generation.streaming import StreamEventType, stream_text
from src.types.providers import (
    AnthropicConfig,
    GeminiConfig,
    GenerationOptions,
    LLMProvider,
    OpenAIConfig,
)

ANSWER = "Hello from the model"

SUCCESS = {
    "openai": {
        "id": "x",
        "object": "chat.completion",
        "created": 0,
        "model": "m",
        "choices": [
            {
                "index": 0,
                "finish_reason": "stop",
                "message": {"role": "assistant", "content": ANSWER},
            }
        ],
    },
    "anthropic": {
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "model": "m",
        "content": [{"type": "text", "text": ANSWER}],
        "stop_reason": "end_turn",
        "stop_sequence": None,
        "usage": {"input_tokens": 1, "output_tokens": 1},
    },
    "gemini": {
        "candidates": [
            {
                "content": {"role": "model", "parts": [{"text": ANSWER}]},
                "finishReason": "STOP",
            }
        ]
    },
}

PROVIDERS = {
    "openai": LLMProvider(
        type="openai", config=OpenAIConfig(api_key="test-key", model="m")
    ),
    "anthropic": LLMProvider(
        type="anthropic", config=AnthropicConfig(api_key="test-key", model="m")
    ),
    "gemini": LLMProvider(
        type="gemini", config=GeminiConfig(api_key="test-key", model="m")
    ),
}


class FakeProvider(ThreadingHTTPServer):
    """Answers with `script`, one (status, headers, body) a request; the last repeats."""

    daemon_threads = True

    def __init__(self):
        super().__init__(("127.0.0.1", 0), _Handler)
        self.script = []
        self.requests = []

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_port}"


class _Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        self.server.requests.append((self.path, json.loads(body)))
        step = min(len(self.server.requests), len(self.server.script)) - 1
        status, headers, payload = self.server.script[step]
        data = payload if isinstance(payload, bytes) else json.dumps(payload).encode()
        self.send_response(status)
        for name, value in {"Content-Type": "application/json", **headers}.items():
            self.send_header(name, value)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


def _error(status, headers=None, **fields):
    body = {"error": {"code": status, "message": "no", "status": "X", "type": "x"}}
    body["error"].update(fields)
    return status, headers or {}, body


def _require_gemini_sdk():
    # Optional at runtime, but the CI job that runs the full suite installs it,
    # so there a missing SDK is a failure and never a silent skip.
    if os.environ.get("CI"):
        importlib.import_module("google.genai")
    else:
        pytest.importorskip("google.genai")


def _point_sdks_at(monkeypatch, url):
    monkeypatch.setenv("OPENAI_BASE_URL", f"{url}/v1")
    monkeypatch.setenv("ANTHROPIC_BASE_URL", url)
    monkeypatch.setenv("GOOGLE_GEMINI_BASE_URL", url)
    core.close_llm_clients()


@pytest.fixture(params=["openai", "anthropic", "gemini"])
def provider_name(request):
    if request.param == "gemini":
        _require_gemini_sdk()
    return request.param


@pytest.fixture
def server(monkeypatch):
    fake = FakeProvider()
    threading.Thread(target=fake.serve_forever, daemon=True).start()
    _point_sdks_at(monkeypatch, fake.url)
    yield fake
    fake.shutdown()
    fake.server_close()
    core.close_llm_clients()


@pytest.fixture
def waits():
    """The seconds waited between attempts, without waiting them."""
    with patch("tenacity.nap.time") as clock:
        yield lambda: [call.args[0] for call in clock.sleep.call_args_list]


def _generate(name):
    return generate_text("Say hello", PROVIDERS[name], check_rate_limit=False)


def test_a_plain_request_is_sent_once(server, waits, provider_name):
    server.script = [(200, {}, SUCCESS[provider_name])]

    assert _generate(provider_name) == ANSWER
    assert len(server.requests) == 1


@pytest.mark.parametrize("status", [429, 500, 503, 529])
def test_a_passing_failure_is_tried_again(server, waits, provider_name, status):
    server.script = [_error(status), _error(status), (200, {}, SUCCESS[provider_name])]

    assert _generate(provider_name) == ANSWER
    assert len(server.requests) == 3
    assert len(waits()) == 2


def test_it_gives_up_after_three_attempts(server, waits, provider_name):
    server.script = [_error(503)]

    with pytest.raises(TextGenerationError):
        _generate(provider_name)
    assert len(server.requests) == 3


@pytest.mark.parametrize("status", [400, 401, 403, 404, 422])
def test_a_refused_request_is_not_tried_again(server, waits, provider_name, status):
    server.script = [_error(status)]

    with pytest.raises(TextGenerationError):
        _generate(provider_name)
    assert len(server.requests) == 1
    assert waits() == []


def test_an_unreachable_provider_is_tried_again(monkeypatch, waits, provider_name):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        port = probe.getsockname()[1]
    _point_sdks_at(monkeypatch, f"http://127.0.0.1:{port}")

    with pytest.raises(TextGenerationError):
        _generate(provider_name)
    assert len(waits()) == 2
    core.close_llm_clients()


def test_the_wait_the_provider_asks_for_is_used(server, waits, provider_name):
    server.script = [
        _error(429, {"Retry-After": "7"}),
        (200, {}, SUCCESS[provider_name]),
    ]

    assert _generate(provider_name) == ANSWER
    assert waits() == [7.0]


def test_an_account_out_of_credit_is_not_tried_again(server, waits):
    server.script = [_error(429, code="insufficient_quota")]

    with pytest.raises(TextGenerationError):
        _generate("openai")
    assert len(server.requests) == 1


class TestGeminiSdk:
    """The Gemini calls match the google-genai package that provides them."""

    @pytest.fixture(autouse=True)
    def _sdk(self):
        _require_gemini_sdk()

    def test_the_request_carries_the_prompt_and_options(self, server):
        server.script = [(200, {}, SUCCESS["gemini"])]
        options = GenerationOptions(temperature=0.5, max_tokens=500, top_p=0.8)

        generate_text(
            "Say hello", PROVIDERS["gemini"], options, check_rate_limit=False
        )

        path, body = server.requests[0]
        assert path.endswith("/models/m:generateContent")
        assert body["contents"][0]["parts"][0]["text"] == "Say hello"
        assert body["generationConfig"] == {
            "temperature": 0.5,
            "topP": 0.8,
            "maxOutputTokens": 500,
        }

    async def test_streaming_yields_the_text_as_it_arrives(self, server):
        def chunk(text):
            part = {"content": {"role": "model", "parts": [{"text": text}]}}
            return f"data: {json.dumps({'candidates': [part]})}\r\n\r\n".encode()

        server.script = [
            (200, {"Content-Type": "text/event-stream"}, chunk("Hel") + chunk("lo"))
        ]

        events = [
            event
            async for event in stream_text(
                "Say hello", PROVIDERS["gemini"], check_rate_limit=False
            )
        ]

        assert [e.content for e in events if e.type == StreamEventType.TOKEN] == [
            "Hel",
            "lo",
        ]
        assert events[-1].type == StreamEventType.END

    async def test_a_streaming_failure_says_what_went_wrong(self, server):
        server.script = [_error(429)]

        events = [
            event
            async for event in stream_text(
                "Say hello", PROVIDERS["gemini"], check_rate_limit=False
            )
        ]

        assert events[-1].type == StreamEventType.ERROR
        assert "rate limit" in events[-1].error
