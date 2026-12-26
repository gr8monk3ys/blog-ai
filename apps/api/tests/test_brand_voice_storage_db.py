"""
Brand voice storage against Postgres.

The Postgres store handed asyncpg Python dicts for the jsonb columns of
voice_samples and voice_fingerprints. asyncpg has no JSON codec registered
(src/db.py), so it rejects a dict and voice training returned a 500 for every
user with a database configured. Reads had the matching bug: asyncpg returns
jsonb as text, which the row parsers then unpacked as if it were a dict.

The first tests pin the statement arguments without a database; the rest run
only where a Postgres with the schema is reachable (the `Backend DB Tests` job,
`bun run verify:api:db`).
"""

import asyncio
import json
import os
import sys
import unittest
import uuid
from unittest.mock import AsyncMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from src.brand.storage import PostgresBrandVoiceStorage
from src.types.brand import (
    SampleAnalysis,
    StyleMetrics,
    ToneDistribution,
    VocabularyProfile,
    VoiceFingerprint,
    VoiceSample,
)

PROFILE_ID = "00000000-0000-4000-8000-000000000001"


def _fingerprint(profile_id=PROFILE_ID):
    return VoiceFingerprint(
        id="",
        profile_id=profile_id,
        vocabulary_profile=VocabularyProfile(common_words=["plain", "clear"]),
        tone_distribution=ToneDistribution(),
        style_metrics=StyleMetrics(),
        voice_summary="Plain and clear.",
        sample_count=2,
        training_quality=0.7,
    )


def _analysis():
    return SampleAnalysis(
        vocabulary=VocabularyProfile(common_words=["plain"]),
        key_characteristics=["short sentences"],
        quality_score=0.6,
    )


class JsonColumnsAreSentAsText(unittest.IsolatedAsyncioTestCase):
    async def _args(self, call):
        fetchrow = AsyncMock(return_value={"id": "row-1"})
        storage = PostgresBrandVoiceStorage()
        # Patch the globals the methods actually read: other test modules reload
        # `src.brand.storage`, after which a patch by module path would land on
        # a different module object than this class came from.
        module_globals = PostgresBrandVoiceStorage.save_fingerprint.__globals__
        with patch.dict(module_globals, {"db_fetchrow": fetchrow}):
            await call(storage)
        return fetchrow.await_args.args[1:]

    async def test_fingerprint_columns_are_json_text(self):
        args = await self._args(
            lambda s: s.save_fingerprint("user_1", _fingerprint())
        )
        for value in args[2:6]:
            self.assertIsInstance(value, str)
        self.assertEqual(json.loads(args[2])["common_words"], ["plain", "clear"])

    async def test_sample_analysis_is_json_text(self):
        args = await self._args(
            lambda s: s.update_sample_analysis(
                "user_1", "00000000-0000-4000-8000-000000000002", _analysis(), 0.6
            )
        )
        self.assertIsInstance(args[0], str)
        self.assertEqual(json.loads(args[0])["key_characteristics"], ["short sentences"])

    async def test_new_sample_with_analysis_is_json_text(self):
        sample = VoiceSample(
            id="",
            profile_id=PROFILE_ID,
            content="A sample long enough to keep.",
            analysis_result=_analysis(),
        )
        args = await self._args(lambda s: s.add_sample("user_1", sample))
        self.assertIsInstance(args[9], str)

    def test_rows_with_json_text_are_parsed(self):
        storage = PostgresBrandVoiceStorage()
        fingerprint = storage._fingerprint_from_row(
            {
                "id": "f1",
                "profile_id": PROFILE_ID,
                "vocabulary_profile": json.dumps({"common_words": ["plain"]}),
                "sentence_patterns": "{}",
                "tone_distribution": "{}",
                "style_metrics": "{}",
            }
        )
        self.assertEqual(fingerprint.vocabulary_profile.common_words, ["plain"])


def _reachable_db_url():
    url = os.environ.get("TEST_DATABASE_URL") or os.environ.get("DATABASE_URL")
    if not url:
        return None
    try:
        import asyncpg

        async def _check():
            conn = await asyncpg.connect(dsn=url, statement_cache_size=0)
            try:
                return await conn.fetchval(
                    "SELECT to_regclass('public.voice_fingerprints')"
                )
            finally:
                await conn.close()

        return url if asyncio.run(_check()) else None
    except Exception:
        return None


_DB_URL = _reachable_db_url()


@unittest.skipUnless(_DB_URL, "no reachable Postgres with the brand voice tables")
class BrandVoicePostgres(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._saved = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = _DB_URL
        self.user_id = f"voice-{os.getpid()}-{id(self)}"
        from src.db import get_pool

        self.pool = await get_pool()
        async with self.pool.acquire() as conn:
            self.profile_id = str(
                await conn.fetchval(
                    "INSERT INTO brand_profiles (user_id, name, slug) "
                    "VALUES ($1, 'Voice', $2) RETURNING id",
                    self.user_id,
                    f"voice-{uuid.uuid4().hex[:8]}",
                )
            )
        self.storage = PostgresBrandVoiceStorage()

    async def asyncTearDown(self):
        async with self.pool.acquire() as conn:
            # Samples and fingerprints cascade from the profile.
            await conn.execute(
                "DELETE FROM brand_profiles WHERE user_id = $1", self.user_id
            )
        from src.db import close_pool

        await close_pool()
        if self._saved is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self._saved

    async def test_fingerprint_round_trips(self):
        await self.storage.save_fingerprint(
            self.user_id, _fingerprint(self.profile_id)
        )
        # Retraining updates the same row.
        await self.storage.save_fingerprint(
            self.user_id, _fingerprint(self.profile_id)
        )

        stored = await self.storage.get_fingerprint(self.user_id, self.profile_id)

        self.assertIsNotNone(stored)
        self.assertEqual(stored.vocabulary_profile.common_words, ["plain", "clear"])
        self.assertEqual(stored.sample_count, 2)

    async def test_sample_analysis_round_trips(self):
        sample_id = await self.storage.add_sample(
            self.user_id,
            VoiceSample(
                id="",
                profile_id=self.profile_id,
                content="A sample long enough to keep.",
            ),
        )

        updated = await self.storage.update_sample_analysis(
            self.user_id, sample_id, _analysis(), 0.6
        )
        samples = await self.storage.get_samples(self.user_id, self.profile_id)

        self.assertTrue(updated)
        self.assertEqual(
            samples[0].analysis_result.key_characteristics, ["short sentences"]
        )


if __name__ == "__main__":
    unittest.main()
