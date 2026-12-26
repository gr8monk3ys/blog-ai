"""Web research runs on whichever search providers have a key.

It used to need Google, Tavily and Metaphor keys together, while /health said
that one was enough. The HTTP calls are stubbed; everything else is real.
"""

import logging

import pytest
import requests

from src.config import get_settings, reload_settings
from src.research import web_researcher
from src.research.web_researcher import (
    ResearchError,
    conduct_web_research,
    extract_research_sources,
)

KEYS = (
    "SERP_API_KEY",
    "SERPBASE_API_KEY",
    "SERP_PROVIDER",
    "TAVILY_API_KEY",
    "METAPHOR_API_KEY",
    "SEC_API_API_KEY",
)


class _Response:
    def __init__(self, payload, status=200, url=""):
        self.payload, self.status, self.url = payload, status, url

    def raise_for_status(self):
        if self.status >= 400:
            raise requests.HTTPError(f"{self.status} Error for url: {self.url}")

    def json(self):
        return self.payload


@pytest.fixture
def env(monkeypatch):
    for key in KEYS:
        monkeypatch.delenv(key, raising=False)
    reload_settings()
    yield monkeypatch
    monkeypatch.undo()
    reload_settings()


@pytest.fixture
def web(monkeypatch):
    """The three search services. `web.down` lists the hosts that answer 500."""

    class Web:
        down: set = set()
        hosts: list = []

    web = Web()
    web.down, web.hosts = set(), []

    def answer(url, **kwargs):
        host = url.split("/")[2]
        web.hosts.append(host)
        if host in web.down:
            key = (kwargs.get("params") or {}).get("api_key", "")
            return _Response({}, 500, f"{url}?api_key={key}&q=x")
        if host == "serpapi.com":
            return _Response(
                {"organic_results": [{"title": "From Google", "link": "https://g.example"}]}
            )
        if host == "api.tavily.com":
            return _Response(
                {"results": [{"title": "From Tavily", "url": "https://t.example"}]}
            )
        if url.endswith("/contents"):
            return _Response({"contents": [{"extract": "text"}]})
        return _Response(
            {"results": [{"id": "1", "title": "From Metaphor", "url": "https://m.example"}]}
        )

    monkeypatch.setattr(requests, "get", answer)
    monkeypatch.setattr(requests, "post", answer)
    return web


def _titles():
    return [s["title"] for s in extract_research_sources(conduct_web_research(["bread"]))]


@pytest.mark.parametrize(
    "key, title",
    [
        ("SERP_API_KEY", "From Google"),
        ("TAVILY_API_KEY", "From Tavily"),
        ("METAPHOR_API_KEY", "From Metaphor"),
    ],
)
def test_one_key_is_enough(env, web, key, title):
    env.setenv(key, "k")
    reload_settings()

    assert _titles() == [title]
    assert get_settings().has_research_api


def test_every_configured_provider_is_used(env, web):
    for key in ("SERP_API_KEY", "TAVILY_API_KEY", "METAPHOR_API_KEY"):
        env.setenv(key, "k")

    assert _titles() == ["From Google", "From Tavily", "From Metaphor"]


def test_a_provider_that_is_down_does_not_stop_the_others(env, web):
    env.setenv("SERP_API_KEY", "k")
    env.setenv("TAVILY_API_KEY", "k")
    web.down = {"serpapi.com"}

    assert _titles() == ["From Tavily"]


def test_no_key_is_reported_as_not_configured(env, web):
    with pytest.raises(web_researcher.ResearchNotConfigured):
        conduct_web_research(["bread"])
    assert web.hosts == []
    assert not get_settings().has_research_api


def test_a_failed_search_is_not_reported_as_missing_setup(env, web):
    env.setenv("SERP_API_KEY", "k")
    web.down = {"serpapi.com"}

    with pytest.raises(ResearchError) as failure:
        conduct_web_research(["bread"])
    assert not isinstance(failure.value, web_researcher.ResearchNotConfigured)


def test_a_failed_search_does_not_log_the_api_key(env, web, caplog):
    env.setenv("SERP_API_KEY", "very-secret")
    env.setenv("TAVILY_API_KEY", "k")
    web.down = {"serpapi.com"}

    with caplog.at_level(logging.DEBUG):
        conduct_web_research(["bread"])
    assert "500 Error" in caplog.text
    assert "very-secret" not in caplog.text


@pytest.mark.parametrize(
    "values, available",
    [
        ({"SERPBASE_API_KEY": "k", "SERP_PROVIDER": "serpbase"}, True),
        # The search only reads the key of the provider it is told to use.
        ({"SERPBASE_API_KEY": "k"}, False),
        ({"SERP_API_KEY": "k", "SERP_PROVIDER": "serpbase"}, False),
        # Company filings; no research code reads this key.
        ({"SEC_API_API_KEY": "k"}, False),
    ],
)
def test_the_reported_setting_matches_what_the_search_can_use(env, web, values, available):
    for key, value in values.items():
        env.setenv(key, value)
    reload_settings()

    assert get_settings().has_research_api is available


class TestReportedFeatures:
    """/health and /config/llm say which passes the generator can really run."""

    @pytest.fixture
    def report(self):
        from fastapi.testclient import TestClient

        from server import app

        client = TestClient(app, headers={"X-API-Key": "test-key"})

        def read():
            reload_settings()
            health = client.get("/health").json()["features"]
            flags = client.get("/api/v1/config/llm").json()["features"]
            names = ("web_research", "seo_optimization", "fact_check")
            assert {n: health[n]["available"] for n in names} == {n: flags[n] for n in names}
            assert all(health[n]["available"] or health[n]["note"] for n in names)
            return tuple(flags[n] for n in names)

        return read

    def test_nothing_without_a_search_key(self, env, report):
        assert report() == (False, False, False)

    def test_tavily_gives_research_and_fact_check_but_no_seo(self, env, report):
        # SEO scores a draft against Google's results page, which needs SerpApi.
        env.setenv("TAVILY_API_KEY", "k")
        assert report() == (True, False, True)

    def test_serpapi_gives_all_three(self, env, report):
        env.setenv("SERP_API_KEY", "k")
        assert report() == (True, True, True)
