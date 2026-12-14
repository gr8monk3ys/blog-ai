"""
Signed-out voice check: score one draft against one writing sample.

The home page's free tool. No account and no API key, so it is bounded three
ways: input length, a per-IP daily allowance, and the IP rate-limit
middleware (listed as a generation endpoint). It makes two LLM calls, one
analysis per text, and skips the LLM feedback pass the signed-in scorer adds.
"""

import logging
import os
import threading
from datetime import date
from typing import Dict, List, Tuple

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from ..middleware.rate_limit import client_ip
from src.brand.scorer import VoiceScorer
from src.brand.trainer import VoiceTrainer
from src.text_generation.core import TextGenerationError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/public", tags=["Public"])

DAILY_CHECKS_PER_IP = 5
_MAX_TRACKED_IPS = 10_000


class DailyAllowance:
    """Per-key counter that resets each calendar day (UTC server date)."""

    def __init__(self, limit: int, max_keys: int = _MAX_TRACKED_IPS):
        self.limit = limit
        self.max_keys = max_keys
        self._counts: Dict[str, Tuple[date, int]] = {}
        self._lock = threading.Lock()

    def take(self, key: str, today: date) -> int:
        """Spend one check; return how many are left, or -1 when none were."""
        with self._lock:
            if len(self._counts) >= self.max_keys and key not in self._counts:
                self._counts = {k: v for k, v in self._counts.items() if v[0] == today}
            day, used = self._counts.get(key, (today, 0))
            if day != today:
                used = 0
            if used >= self.limit:
                return -1
            self._counts[key] = (today, used + 1)
            return self.limit - used - 1

    def refund(self, key: str, today: date) -> None:
        with self._lock:
            day, used = self._counts.get(key, (today, 0))
            if day == today and used > 0:
                self._counts[key] = (today, used - 1)


_allowance = DailyAllowance(DAILY_CHECKS_PER_IP)


class VoiceCheckRequest(BaseModel):
    sample: str = Field(..., min_length=200, max_length=4000, description="Writing in your own voice")
    draft: str = Field(..., min_length=200, max_length=6000, description="The draft to check")


class VoiceCheckResponse(BaseModel):
    overall: int = Field(..., ge=0, le=100)
    tone: int = Field(..., ge=0, le=100)
    vocabulary: int = Field(..., ge=0, le=100)
    style: int = Field(..., ge=0, le=100)
    deviations: List[str]
    suggestions: List[str]
    checks_left_today: int


def _configured_provider() -> str:
    for provider, key in (("openai", "OPENAI_API_KEY"), ("anthropic", "ANTHROPIC_API_KEY")):
        if os.environ.get(key):
            return provider
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="The voice check is unavailable right now.",
    )


def _percent(value: float) -> int:
    return max(0, min(100, round(value * 100)))


def _check(sample: str, draft: str, provider: str):
    trainer = VoiceTrainer(provider)
    fingerprint = trainer.fingerprint_from_analyses(
        "public-voice-check", [trainer.analyzer.analyze(sample)]
    )
    scorer = VoiceScorer(provider)
    return scorer.measure(scorer.analyzer.analyze(draft), fingerprint, draft)


@router.post("/voice-check", response_model=VoiceCheckResponse)
async def voice_check(body: VoiceCheckRequest, request: Request) -> VoiceCheckResponse:
    provider = _configured_provider()
    ip = client_ip(request)
    today = date.today()
    left = _allowance.take(ip, today)
    if left < 0:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=f"That's today's {DAILY_CHECKS_PER_IP} free checks. Sign up to keep checking drafts.",
        )

    try:
        score = await run_in_threadpool(_check, body.sample, body.draft, provider)
    except TextGenerationError as exc:
        _allowance.refund(ip, today)
        logger.warning("Public voice check failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The voice check couldn't reach the model. Try again in a minute; this one didn't count.",
        ) from exc

    return VoiceCheckResponse(
        overall=_percent(score.overall_score),
        tone=_percent(score.tone_match),
        vocabulary=_percent(score.vocabulary_match),
        style=_percent(score.style_match),
        deviations=score.deviations,
        suggestions=score.suggestions,
        checks_left_today=left,
    )
