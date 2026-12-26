"""
Blog AI's paid path in Stripe TEST mode, driven server-side against a local API.

Run by scripts/purchase-test.sh, which makes a throwaway clone, database and
API and passes this the values below. Like the Dec 25 checks of the other
apps, there is no browser and no Stripe CLI: the steps call the app's own API,
create the test-mode objects Checkout would create, and deliver the webhooks
Stripe would send, signed with a webhook secret made up for this run.

  python scripts/purchase_test.py llm PORT   # stand-in for the OpenAI API
  python scripts/purchase_test.py setup      # test prices + portal, as KEY=value lines
  python scripts/purchase_test.py run        # the steps, one PASSED/FAILED line each

Env: STRIPE_SECRET_KEY (sk_test_ only), and for `run` also PURCHASE_API_URL,
DATABASE_URL (both on 127.0.0.1), STRIPE_WEBHOOK_SECRET and
STRIPE_PRICE_ID_STARTER / STRIPE_PRICE_ID_PRO (what the API runs with).
"""

from __future__ import annotations

import asyncio
import hashlib
import hmac
import json
import os
import sys
import time
import uuid
from collections.abc import Callable
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

API_DIR = Path(__file__).resolve().parents[1] / "apps" / "api"

# The plans sold online, created once in test mode and found by lookup key after that.
TEST_PRICES = (
    ("STRIPE_PRICE_ID_STARTER", "blog_ai_starter_monthly", "Blog AI Starter (test)", 1900),
    ("STRIPE_PRICE_ID_PRO", "blog_ai_pro_monthly", "Blog AI Pro (test)", 4900),
)
PORTAL_TAG = "blog_ai_purchase_test"


# --- Guards: each refuses before anything is created, and never repeats the value.


def require_test_key(value: str | None) -> str:
    """The key, if it is a Stripe test-mode secret key; otherwise raise."""
    if not value or not value.startswith("sk_test_"):
        raise SystemExit(
            "STRIPE_SECRET_KEY must be a Stripe test-mode secret key (sk_test_...). "
            "Refusing to run against live Stripe."
        )
    return value


def require_local_url(name: str, value: str | None) -> str:
    """The URL, if it points at this machine; this test only drives local servers."""
    host = urlsplit(value or "").hostname
    if host not in ("127.0.0.1", "localhost"):
        raise SystemExit(f"{name} must point at 127.0.0.1 or localhost.")
    return value or ""


def mask(text: str, secret: str | None) -> str:
    """The text with the secret (if any) replaced, so no output can carry the key."""
    return text.replace(secret, "sk_test_****") if secret else text


def event_payload(event_id: str, event_type: str, obj: dict) -> str:
    """A Stripe event as a webhook delivers it."""
    return json.dumps(
        {
            "id": event_id,
            "object": "event",
            "type": event_type,
            "created": int(time.time()),
            "livemode": False,
            "data": {"object": obj},
        }
    )


def signature_header(payload: str, secret: str, timestamp: int | None = None) -> str:
    """The Stripe-Signature header Stripe would send for this payload and secret."""
    ts = int(time.time()) if timestamp is None else timestamp
    digest = hmac.new(secret.encode(), f"{ts}.{payload}".encode(), hashlib.sha256).hexdigest()
    return f"t={ts},v1={digest}"


# --- Stand-in LLM: answers chat completions with fixed prose, so drafts cost nothing.

OUTLINE = "# Introduction\n# Why a Test Purchase Beats a Checklist\n# What Test Mode Charges\n# Conclusion"
PROSE = (
    "A purchase test walks the same path a customer takes, with test cards instead of money. "
    "It signs up, pays, cancels and refunds, and it says plainly which step broke."
)
FAQS = "\n\n".join(
    f"Q{i}: Does test question {i} cost anything?\nA{i}: No. Test mode moves no money."
    for i in range(1, 11)
)


def llm_reply(body: dict) -> str:
    prompt = "\n".join(str(m.get("content", "")) for m in body.get("messages") or [])
    if "FAQ entries" in prompt:
        return FAQS
    if "# Introduction" in prompt and "# Conclusion" in prompt:
        return OUTLINE
    return PROSE


class _LLMHandler(BaseHTTPRequestHandler):
    def log_message(self, *args: Any) -> None:  # quiet
        pass

    def do_POST(self) -> None:
        raw = self.rfile.read(int(self.headers.get("content-length") or 0))
        if not self.path.endswith("/chat/completions"):
            self.send_response(404)
            self.end_headers()
            return
        body = json.loads(raw or b"{}")
        content = llm_reply(body)
        base = {"id": "chatcmpl-purchase-test", "created": int(time.time()), "model": "stand-in"}
        if body.get("stream"):
            chunks = [
                {**base, "object": "chat.completion.chunk",
                 "choices": [{"index": 0, "delta": {"role": "assistant", "content": content},
                              "finish_reason": None}]},
                {**base, "object": "chat.completion.chunk",
                 "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]},
            ]
            out = "".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n"
            ctype = "text/event-stream"
        else:
            out = json.dumps({
                **base, "object": "chat.completion",
                "choices": [{"index": 0, "message": {"role": "assistant", "content": content},
                             "finish_reason": "stop"}],
                "usage": {"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2},
            })
            ctype = "application/json"
        data = out.encode()
        self.send_response(200)
        self.send_header("content-type", ctype)
        self.send_header("content-length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)


def serve_llm(port: int) -> None:
    ThreadingHTTPServer(("127.0.0.1", port), _LLMHandler).serve_forever()


# --- Stripe test-mode setup


def metadata(obj: Any) -> dict:
    """An object's metadata as a plain dict (the SDK's objects refuse .get)."""
    meta = getattr(obj, "metadata", None)
    return meta.to_dict() if hasattr(meta, "to_dict") else dict(meta or {})


def setup(stripe: Any) -> list[str]:
    """The test prices and a billing portal configuration, as KEY=value lines."""
    lines = []
    for env, lookup_key, name, cents in TEST_PRICES:
        found = stripe.Price.list(lookup_keys=[lookup_key], active=True, limit=1).data
        price = found[0] if found else stripe.Price.create(
            lookup_key=lookup_key, currency="usd", unit_amount=cents,
            recurring={"interval": "month"}, product_data={"name": name},
        )
        if price.livemode:
            raise SystemExit(f"{lookup_key} is a live price. Refusing to use it.")
        if price.unit_amount != cents or price.recurring.interval != "month":
            raise SystemExit(f"{lookup_key} is not ${cents // 100} a month; archive it in test mode.")
        lines.append(f"{env}={price.id}")

    # Made through the API, so no one has to save a portal in the dashboard; the
    # API picks it up from STRIPE_BILLING_PORTAL_CONFIGURATION_ID.
    portal = next(
        (c for c in stripe.billing_portal.Configuration.list(active=True, limit=100).auto_paging_iter()
         if metadata(c).get(PORTAL_TAG) == "1"),
        None,
    ) or stripe.billing_portal.Configuration.create(
        metadata={PORTAL_TAG: "1"},
        features={
            "invoice_history": {"enabled": True},
            "payment_method_update": {"enabled": True},
            "subscription_cancel": {"enabled": True, "mode": "at_period_end"},
        },
    )
    if portal.livemode:
        raise SystemExit("The portal configuration is live. Refusing to use it.")
    lines.append(f"STRIPE_BILLING_PORTAL_CONFIGURATION_ID={portal.id}")
    return lines


# --- The run


class StepFailed(Exception):
    pass


def check(condition: Any, message: str) -> None:
    if not condition:
        raise StepFailed(message)


class Run:
    def __init__(self, stripe: Any, key: str) -> None:
        import httpx

        self.stripe = stripe
        self.key = key
        self.api = require_local_url("PURCHASE_API_URL", os.environ.get("PURCHASE_API_URL"))
        self.db_url = require_local_url("DATABASE_URL", os.environ.get("DATABASE_URL"))
        self.webhook_secret = os.environ["STRIPE_WEBHOOK_SECRET"]
        self.starter = os.environ["STRIPE_PRICE_ID_STARTER"]
        self.pro = os.environ["STRIPE_PRICE_ID_PRO"]
        self.run_id = uuid.uuid4().hex[:10]
        self.user_id = f"purchase-test-{self.run_id}"
        self.http = httpx.Client(base_url=self.api, timeout=120)
        self.api_key = ""
        self.profile_id = str(uuid.uuid4())
        self.events = 0
        self.customers: set[str] = set()
        self.sessions: set[str] = set()
        self.subscription: Any = None

    # helpers

    def say(self, text: str) -> None:
        print(mask(text, self.key), flush=True)

    def ok(self, text: str) -> None:
        self.say(f"      ok  {text}")

    def call(self, method: str, path: str, body: Any = None) -> tuple[int, Any]:
        res = self.http.request(method, path, json=body, headers={"X-API-Key": self.api_key})
        try:
            return res.status_code, res.json()
        except ValueError:
            return res.status_code, res.text

    def db(self, query: str, *args: Any) -> list[Any]:
        import asyncpg

        async def go() -> list[Any]:
            conn = await asyncpg.connect(self.db_url)
            try:
                return list(await conn.fetch(query, *args))
            finally:
                await conn.close()

        return asyncio.run(go())

    def tier(self) -> str:
        status, body = self.call("GET", "/api/v1/usage/quota/stats")
        check(status == 200, f"usage stats returned {status}: {body}")
        return body["tier"]

    def wait_for(self, what: str, probe: Callable[[], Any], seconds: int = 90) -> Any:
        """Polls probe() until it returns something truthy (Stripe's search lags a little)."""
        deadline = time.time() + seconds
        while True:
            value = probe()
            if value or time.time() > deadline:
                check(value, f"{what} (waited {seconds}s)")
                return value
            time.sleep(3)

    def replay(self, event_type: str, obj: Any, expect_action: str | None = None) -> dict:
        """Delivers the event Stripe would send, signed, and returns what the app recorded."""
        self.events += 1
        event_id = f"evt_purchase_{self.run_id}_{self.events}"
        data = obj.to_dict() if hasattr(obj, "to_dict") else obj
        payload = event_payload(event_id, event_type, data)
        res = self.http.post(
            "/api/payments/webhook",
            content=payload,
            headers={"Stripe-Signature": signature_header(payload, self.webhook_secret),
                     "content-type": "application/json"},
        )
        check(res.status_code == 200, f"signed {event_type} returned {res.status_code}: {res.text}")
        rows = self.db("SELECT sync_result FROM stripe_webhook_events WHERE event_id = $1", event_id)
        check(rows, f"{event_type} was recorded in stripe_webhook_events")
        result = json.loads(rows[0]["sync_result"] or "{}")
        if expect_action:
            check(result.get("action") == expect_action,
                  f"{event_type} did {result.get('action') or result.get('reason')}, expected {expect_action}")
        self.ok(f"signed {event_type} accepted ({result.get('action') or result.get('reason')})")
        return result

    def checkout(self, price_id: str) -> Any:
        status, body = self.call("POST", "/api/payments/create-checkout-session", {
            "price_id": price_id,
            "success_url": "http://localhost:3000/pricing?checkout=success",
            "cancel_url": "http://localhost:3000/pricing?checkout=cancelled",
        })
        check(status == 200, f"create-checkout-session returned {status}: {body}")
        check(str(body.get("url", "")).startswith("https://checkout.stripe.com/"),
              "the app returned a Stripe Checkout URL")
        session = self.stripe.checkout.Session.retrieve(body["session_id"], expand=["line_items"])
        self.sessions.add(session.id)
        self.customers.add(session.customer)
        check(session.id.startswith("cs_test_") and session.livemode is False, "the session is test mode")
        check(session.mode == "subscription", "the session sells a subscription")
        check(metadata(session).get("user_id") == self.user_id, "the session names this user")
        check(session.line_items.data[0].price.id == price_id, "the session sells the chosen price")
        return session

    def first_payment_intent(self, invoice_id: str) -> Any:
        payments = self.stripe.InvoicePayment.list(invoice=invoice_id, limit=1).data
        check(payments and payments[0].payment.payment_intent, f"invoice {invoice_id} has a payment intent")
        pi = payments[0].payment.payment_intent
        return self.stripe.PaymentIntent.retrieve(pi if isinstance(pi, str) else pi.id)

    # steps

    def step_free_user(self) -> None:
        sys.path.insert(0, str(API_DIR))
        from app.auth.api_key import PostgresAPIKeyStore  # the API's own key store

        self.api_key = asyncio.run(PostgresAPIKeyStore().create_key(self.user_id))
        check(self.tier() == "free", "a new user is on Free")
        status, body = self.call("GET", "/api/payments/subscription-status")
        check(status == 200 and body.get("tier") == "free", f"subscription-status says free ({body})")
        self.ok(f"user {self.user_id} signed in with a local API key, plan free")

    def step_free_limit(self) -> None:
        for n in (1, 2):
            status, body = self.call("POST", "/generate-blog", {
                "topic": f"Purchase test draft {n}", "conversation_id": f"purchase-{self.run_id}"})
            check(status == 201, f"draft {n} returned {status}: {str(body)[:300]}")
        self.ok("two drafts generated (201)")
        status, body = self.call("POST", "/generate-blog", {
            "topic": "Purchase test draft 3", "conversation_id": f"purchase-{self.run_id}"})
        check(status in (402, 429) and "QUOTA_EXCEEDED" in json.dumps(body),
              f"the third draft is refused with QUOTA_EXCEEDED (got {status}: {str(body)[:300]})")
        self.ok(f"third draft refused: {status} QUOTA_EXCEEDED")

        # The voice profile as the web app's POST /api/brand-profiles saves it, then two samples.
        self.db("INSERT INTO brand_profiles (id, user_id, name, slug) VALUES ($1, $2, 'Purchase test', $3)",
                uuid.UUID(self.profile_id), self.user_id, f"purchase-test-{self.run_id}")
        for n in (1, 2):
            status, body = self.call("POST", "/api/v1/brand-voice/samples", {
                "profile_id": self.profile_id, "title": f"Sample {n}", "content_type": "blog",
                "content": f"{PROSE} Sample {n} keeps the voice plain, short and specific. " * 4})
            check(status == 200, f"adding voice sample {n} returned {status}: {body}")
        status, body = self.call("POST", "/api/v1/brand-voice/train", {"profile_id": self.profile_id})
        check(status == 403 and "TIER_REQUIRED" in json.dumps(body),
              f"voice training is refused on Free with TIER_REQUIRED (got {status})")
        self.ok("voice training refused on Free: 403 TIER_REQUIRED")

        for path in ("/api/v1/usage/quota/upgrade", "/usage/upgrade"):
            status, _ = self.call("POST", path, {"tier": "pro"})
            check(status >= 400, f"{path} must not hand out Pro without paying (got {status})")
        check(self.tier() == "free", "still on Free after trying to upgrade without paying")
        self.ok("Pro cannot be taken without paying")

    def step_checkout(self) -> None:
        starter = self.checkout(self.starter)
        self.ok(f"Starter: test Checkout session for ${starter.amount_total / 100:.2f}/month")
        # The app finds the customer again through Stripe's search, which takes
        # a little while to see a new one; a real customer is slower than this.
        self.wait_for("Stripe's search finds the new customer", lambda: any(
            c.id == starter.customer for c in self.stripe.Customer.search(
                query=f'metadata["user_id"]:"{self.user_id}"').data))
        pro = self.checkout(self.pro)
        check(pro.customer == starter.customer, "the app reuses the customer it made")
        check(pro.amount_total == 4900, "Pro is $49.00")
        self.ok("Pro: test Checkout session for $49.00/month")
        check(self.tier() == "free", "creating sessions grants nothing")
        self.pro_session = pro

    def step_declined(self) -> None:
        import stripe as stripe_module

        session = self.pro_session
        sub = self.stripe.Subscription.create(
            customer=session.customer, items=[{"price": self.pro}],
            metadata={"user_id": self.user_id}, payment_behavior="default_incomplete")
        intent = self.first_payment_intent(sub.latest_invoice)
        try:
            self.stripe.PaymentIntent.confirm(intent.id, payment_method="pm_card_chargeDeclined")
            raise StepFailed("the declined test card was accepted")
        except stripe_module.CardError as e:
            check(e.code == "card_declined", f"decline code is card_declined ({e.code})")
            message = e.user_message or ""
        self.ok(f"Stripe declined the card: \"{message}\"")
        declined = self.stripe.Subscription.retrieve(sub.id)
        check(declined.status == "incomplete", f"the subscription is incomplete ({declined.status})")
        self.replay("customer.subscription.created", declined)
        # Checkout never completes on a declined card; replaying it anyway must grant nothing.
        self.replay("checkout.session.completed", {**session.to_dict(), "status": "complete",
                    "payment_status": "unpaid", "subscription": sub.id})
        self.replay("invoice.payment_failed", self.stripe.Invoice.retrieve(sub.latest_invoice))
        check(self.tier() == "free", "a declined card grants nothing")
        self.stripe.Subscription.cancel(sub.id)
        self.ok("still on Free; the failed attempt was cancelled")

    def step_pay(self) -> None:
        session = self.checkout(self.pro)  # the customer tries again; the app allows it
        check(session.customer == self.pro_session.customer, "the same customer pays")
        customer = session.customer
        visa = self.stripe.PaymentMethod.attach("pm_card_visa", customer=customer)
        self.stripe.Customer.modify(customer, invoice_settings={"default_payment_method": visa.id})
        sub = self.stripe.Subscription.create(
            customer=customer, items=[{"price": self.pro}], metadata={"user_id": self.user_id})
        check(sub.status == "active", f"the Pro subscription is active ({sub.status})")
        self.subscription = sub
        self.ok(f"paid $49.00 with the 4242 test card ({sub.id})")
        self.replay("checkout.session.completed", {**session.to_dict(), "status": "complete",
                    "payment_status": "paid", "subscription": sub.id},
                    expect_action="tier_activated_from_checkout")
        self.replay("customer.subscription.created", sub, expect_action="tier_activated")
        self.replay("invoice.paid", self.stripe.Invoice.retrieve(sub.latest_invoice),
                    expect_action="payment_recorded")
        check(self.tier() == "pro", "the app says Pro")
        self.wait_for("subscription-status says pro",
                      lambda: self.call("GET", "/api/payments/subscription-status")[1].get("tier") == "pro")
        self.ok("the app reports Pro (usage and subscription-status)")

    def step_pro_works(self) -> None:
        status, body = self.call("POST", "/api/v1/brand-voice/train", {"profile_id": self.profile_id})
        check(status == 200 and body.get("success"), f"voice training returned {status}: {str(body)[:300]}")
        check(body.get("sample_count") == 2, "trained on both samples")
        self.ok(f"voice trained on {body['sample_count']} samples (quality {body.get('training_quality')})")
        status, body = self.call("POST", "/generate-blog", {
            "topic": "Purchase test draft 3", "conversation_id": f"purchase-{self.run_id}"})
        check(status == 201, f"a third draft on Pro returned {status}: {str(body)[:300]}")
        self.ok("a third draft generates on Pro")

    def step_portal(self) -> None:
        def portal() -> Any:
            status, body = self.call("POST", "/api/payments/create-portal-session",
                                     {"return_url": "http://localhost:3000/pricing"})
            return body if status == 200 else None

        body = self.wait_for("create-portal-session returns a portal", portal)
        check(str(body.get("url", "")).startswith("https://billing.stripe.com/"),
              "the app returned a Stripe billing portal URL")
        self.ok("billing portal session created")

    def step_cancel(self) -> None:
        # What the portal's Cancel does with the configuration setup() made.
        sub = self.stripe.Subscription.modify(self.subscription.id, cancel_at_period_end=True)
        self.replay("customer.subscription.updated", sub,
                    expect_action="tier_updated_cancellation_scheduled")
        check(self.tier() == "pro", "Pro is kept until the paid period ends")
        rows = self.db("SELECT cancel_at_period_end FROM stripe_subscriptions WHERE subscription_id = $1",
                       sub.id)
        check(rows and rows[0]["cancel_at_period_end"], "the app recorded the scheduled cancel")
        self.ok("cancel scheduled at period end; Pro kept until then")

    def step_refund(self) -> None:
        sub = self.subscription
        intent = self.first_payment_intent(sub.latest_invoice)
        refund = self.stripe.Refund.create(charge=intent.latest_charge)
        check(refund.status == "succeeded", f"the refund succeeded ({refund.status})")
        charge = self.stripe.Charge.retrieve(intent.latest_charge)
        check(charge.refunded, "Stripe shows the charge refunded")
        self.ok(f"refunded $49.00 ({refund.id})")
        self.replay("charge.refunded", charge, expect_action="paid_access_revoked")
        check(self.tier() == "free", "a full refund ends Pro now")
        # Stripe still has the subscription active; an update must not hand the period back.
        self.replay("customer.subscription.updated", self.stripe.Subscription.retrieve(sub.id))
        check(self.tier() == "free", "an update for the refunded period does not restore Pro")
        # The end of the period: the subscription ends and the app records it.
        ended = self.stripe.Subscription.cancel(sub.id)
        self.replay("customer.subscription.deleted", ended, expect_action="downgraded_to_free")
        rows = self.db("SELECT status FROM stripe_subscriptions WHERE subscription_id = $1", sub.id)
        check(rows and rows[0]["status"] in ("cancelled", "canceled"), "the subscription is recorded ended")
        check(self.tier() == "free", "back on Free")
        self.ok("Pro ended by the refund; the subscription ended cleanly")

    def forged_webhook_refused(self) -> None:
        payload = event_payload("evt_forged", "checkout.session.completed", {})
        res = self.http.post("/api/payments/webhook", content=payload,
                             headers={"Stripe-Signature": signature_header(payload, "whsec_wrong"),
                                      "content-type": "application/json"})
        check(res.status_code == 400, f"a forged signature got {res.status_code}")
        self.ok("a webhook with a forged signature is refused (400)")

    def cleanup(self) -> None:
        for sid in self.sessions:
            try:
                if self.stripe.checkout.Session.retrieve(sid).status == "open":
                    self.stripe.checkout.Session.expire(sid)
            except Exception as e:  # cleanup goes on
                self.say(f"cleanup: session {sid}: {mask(str(e), self.key)}")
        try:
            for c in self.stripe.Customer.search(query=f'metadata["user_id"]:"{self.user_id}"').data:
                self.customers.add(c.id)
        except Exception:
            pass
        for cid in self.customers:
            try:
                self.stripe.Customer.delete(cid)  # also cancels anything it still has
                self.say(f"cleanup: deleted test customer {cid}")
            except Exception as e:
                self.say(f"cleanup: customer {cid}: {mask(str(e), self.key)}")

    def run(self) -> bool:
        steps = [
            ("Webhook refuses a forged signature", self.forged_webhook_refused),
            ("Fresh free user", self.step_free_user),
            ("Free limit reached; Pro features locked", self.step_free_limit),
            ("Checkout sessions created in test mode (Starter, Pro)", self.step_checkout),
            ("Declined card gives a clean error and grants nothing", self.step_declined),
            ("Completed checkout unlocks Pro", self.step_pay),
            ("Pro works: voice training and more drafts", self.step_pro_works),
            ("Billing portal session created", self.step_portal),
            ("Cancel: Pro kept until the period ends", self.step_cancel),
            ("Refund: access ends", self.step_refund),
        ]
        passed = True
        try:
            for n, (name, fn) in enumerate(steps, start=1):
                try:
                    fn()
                except Exception as e:  # each step reports, then the run stops
                    reason = str(e) if isinstance(e, StepFailed) else f"{type(e).__name__}: {e}"
                    self.say(f"FAILED  {n}. {name}: {reason}")
                    passed = False
                    break
                self.say(f"PASSED  {n}. {name}")
        finally:
            self.cleanup()
        self.say("PURCHASE TEST PASSED" if passed else "PURCHASE TEST FAILED")
        return passed


def main(argv: list[str]) -> int:
    command = argv[1] if len(argv) > 1 else ""
    if command == "llm":
        serve_llm(int(argv[2]))
        return 0
    if command not in ("setup", "run"):
        print(__doc__)
        return 2
    key = require_test_key(os.environ.get("STRIPE_SECRET_KEY"))
    import stripe

    stripe.api_key = key
    try:
        if command == "setup":
            print("\n".join(setup(stripe)))
            return 0
        return 0 if Run(stripe, key).run() else 1
    except SystemExit:
        raise
    except Exception as e:
        print(mask(f"{type(e).__name__}: {e}", key), file=sys.stderr)
        return 1


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
