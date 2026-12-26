"""scripts/purchase_test.py: the guards that keep the purchase test in test mode."""

import hashlib
import hmac
import importlib.util
import json
from pathlib import Path

import pytest

_SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "purchase_test.py"
_spec = importlib.util.spec_from_file_location("purchase_test", _SCRIPT)
assert _spec and _spec.loader
script = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(script)

LIVE = "sk_live_" + "x" * 24  # built, so no scanner mistakes it for a real key
RESTRICTED = "rk_test_" + "x" * 24


@pytest.mark.parametrize("value", [None, "", LIVE, RESTRICTED, "pk_test_abc"])
def test_refuses_anything_but_a_test_secret_key_without_echoing_it(value, capsys):
    with pytest.raises(SystemExit) as refused:
        script.require_test_key(value)
    message = str(refused.value)
    assert "sk_test_" in message
    if value:
        assert value not in message
    assert value is None or value == "" or value not in capsys.readouterr().out


def test_accepts_a_test_secret_key():
    key = "sk_test_" + "y" * 24
    assert script.require_test_key(key) == key


def test_mask_hides_the_key_everywhere():
    key = "sk_test_" + "z" * 24
    assert key not in script.mask(f"error for {key} and again {key}", key)
    assert script.mask("nothing to hide", None) == "nothing to hide"


@pytest.mark.parametrize("url", ["http://127.0.0.1:8000", "http://localhost:5432/db"])
def test_local_urls_are_accepted(url):
    assert script.require_local_url("X", url) == url


@pytest.mark.parametrize(
    "url", [None, "", "https://blog-ai.vivancedata.com", "postgresql://u:p@db.neon.tech/x"]
)
def test_remote_urls_are_refused(url):
    with pytest.raises(SystemExit):
        script.require_local_url("X", url)


def _verifies(payload, header, secret):
    """Stripe's check: v1 is HMAC-SHA256 of "<t>.<payload>" under the webhook secret.

    Written out rather than calling stripe.Webhook, which other tests in the
    suite replace with a mock; the purchase run itself goes through the real one.
    """
    parts = dict(item.split("=", 1) for item in header.split(","))
    expected = hmac.new(
        secret.encode(), f"{parts['t']}.{payload}".encode(), hashlib.sha256
    ).hexdigest()
    return hmac.compare_digest(parts["v1"], expected)


def test_signed_event_verifies_only_with_its_secret():
    secret = "whsec_" + "a" * 32
    payload = script.event_payload("evt_1", "invoice.paid", {"id": "in_1", "object": "invoice"})
    header = script.signature_header(payload, secret, timestamp=1_800_000_000)

    assert header.startswith("t=1800000000,v1=")
    assert _verifies(payload, header, secret)
    assert not _verifies(payload, header, "whsec_" + "b" * 32)
    assert not _verifies(payload.replace("in_1", "in_2"), header, secret)

    event = json.loads(payload)
    assert event["object"] == "event" and event["type"] == "invoice.paid"
    assert event["data"]["object"]["id"] == "in_1"
    assert event["livemode"] is False


def test_stand_in_llm_answers_outline_and_faq_prompts_in_their_formats():
    outline = script.llm_reply({"messages": [{"content": "use # Introduction ... # Conclusion"}]})
    assert outline.startswith("# Introduction") and outline.endswith("# Conclusion")
    assert "Q1:" in script.llm_reply({"messages": [{"content": "Write 5 FAQ entries"}]})
    assert script.llm_reply({"messages": [{"content": "write a section"}]}) == script.PROSE
