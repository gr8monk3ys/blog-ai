"""The writing pipeline reports its stages as they happen.

The pipeline is real; only the model's answers and the web search are stubbed.
"""

from unittest.mock import AsyncMock, patch

import pytest

from src.blog.make_blog import (
    RESEARCH_FAILED,
    RESEARCH_FOUND_NOTHING,
    RESEARCH_NOT_SET_UP,
    BlogGenerationError,
    generate_blog_post,
    generate_blog_post_with_research,
    post_process_blog_post,
)
from src.research.web_researcher import ResearchError, ResearchNotConfigured
from src.text_generation.core import create_provider_from_env
from src.types.research import GoogleSerpResult, ResearchResults, SearchResult

OUTLINE = "# Introduction\n# Flour\n# Water\n# Conclusion"
FAQS = "\n\n".join(f"Q{i}: Why {i}?\nA{i}: Because {i}." for i in range(1, 6))


def answer(prompt, config, options):
    if "outline" in prompt[:80]:
        return OUTLINE
    if "FAQ entries" in prompt[:80]:
        return FAQS
    return "Some text [1]."


@pytest.fixture(autouse=True)
def model(monkeypatch):
    monkeypatch.setenv("OPENAI_API_KEY", "test")
    with patch(
        "src.text_generation.core.generate_with_openai", side_effect=answer
    ) as calls, patch("src.text_generation.core._check_rate_limit", AsyncMock()):
        yield calls


@pytest.fixture
def events():
    return []


@pytest.fixture
def search():
    """What the web search does: set return_value or side_effect."""
    with patch("src.blog.make_blog.conduct_web_research") as blog, patch(
        "src.planning.content_outline.conduct_web_research", blog
    ):
        blog.return_value = ResearchResults(
            google=GoogleSerpResult(
                organic=[SearchResult("A study", "https://example.com/study", "Facts")]
            ),
            tavily=None,
            metaphor=None,
            trends=None,
        )
        yield blog


def _short(events):
    return [(e.stage, e.status, e.current, e.total) for e in events]


def test_writing_reports_the_outline_then_each_section(events):
    generate_blog_post("Bread", provider_type="openai", on_stage=events.append)

    # Introduction, two main sections, conclusion and FAQs.
    assert _short(events) == [
        ("outline", "started", None, None),
        ("outline", "done", None, None),
        *[("sections", "started", n, 5) for n in range(1, 6)],
        ("sections", "done", None, None),
    ]


def test_a_section_is_reported_before_it_is_written(events, model):
    seen = []

    def record(prompt, config, options):
        seen.append(events[-1])
        return answer(prompt, config, options)

    model.side_effect = record
    generate_blog_post("Bread", provider_type="openai", on_stage=events.append)

    assert [e.stage for e in seen[:2]] == ["outline", "sections"]
    assert seen[1].current == 1


def test_research_comes_first_and_its_sources_are_kept(events, search):
    post = generate_blog_post_with_research(
        "Bread", provider_type="openai", on_stage=events.append
    )

    assert _short(events)[:3] == [
        ("research", "started", None, None),
        ("research", "done", None, None),
        ("outline", "started", None, None),
    ]
    assert [s.url for s in post.sources] == ["https://example.com/study"]


@pytest.mark.parametrize(
    "outcome, reason",
    [
        ({"side_effect": ResearchNotConfigured("no key")}, RESEARCH_NOT_SET_UP),
        ({"side_effect": ResearchError("500")}, RESEARCH_FAILED),
        (
            {"return_value": ResearchResults(None, None, None, None)},
            RESEARCH_FOUND_NOTHING,
        ),
    ],
)
def test_a_post_can_go_on_without_research_and_says_so(events, search, outcome, reason):
    search.configure_mock(**outcome)

    post = generate_blog_post_with_research(
        "Bread",
        provider_type="openai",
        on_stage=events.append,
        write_without_sources=True,
    )

    assert (events[1].stage, events[1].status, events[1].reason) == (
        "research",
        "skipped",
        reason,
    )
    assert events[-1].stage == "sections"
    assert len(post.sections) == 5


def test_failed_research_is_an_error_unless_the_caller_allows_it(search):
    search.side_effect = ResearchError("500")

    with pytest.raises(BlogGenerationError):
        generate_blog_post_with_research("Bread", provider_type="openai")


def test_proofreading_and_humanizing_are_counted_separately(events):
    post = generate_blog_post("Bread", include_faqs=False, provider_type="openai")

    post_process_blog_post(
        post, provider=create_provider_from_env("openai"), on_stage=events.append
    )

    assert _short(events) == [
        *[("proofread", "started", n, 4) for n in range(1, 5)],
        ("proofread", "done", None, None),
        *[("humanize", "started", n, 4) for n in range(1, 5)],
        ("humanize", "done", None, None),
    ]


def test_a_stage_that_fails_is_never_reported_as_done(events, model):
    model.side_effect = RuntimeError("down")

    with pytest.raises(BlogGenerationError):
        generate_blog_post("Bread", provider_type="openai", on_stage=events.append)

    assert _short(events) == [("outline", "started", None, None)]
