"""POST /brand-voice/score validates its content without crashing.

ScoreContentRequest's content validator looped over DANGEROUS_HTML_PATTERNS,
a name that no longer exists (the sibling requests moved to nh3), so every
score request with a well-formed profile id raised NameError and answered
500 "Internal server error: NameError". /brand/score could never score.
"""

import uuid

from app.routes.brand_voice import ScoreContentRequest


def test_score_request_strips_script_tags_and_keeps_the_text():
    request = ScoreContentRequest(
        profile_id=str(uuid.uuid4()),
        content="<script>alert(1)</script>Our bakery tips are short, warm and practical for busy owners.",
    )

    assert "<script>" not in request.content
    assert "Our bakery tips are short" in request.content
