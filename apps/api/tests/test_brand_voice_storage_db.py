"""
Brand voice storage against real Postgres: samples and fingerprints round-trip.

The jsonb columns (analysis_result and the four fingerprint profiles) take JSON
text from asyncpg, which has no codec for a dict, and hand back JSON text. The
purchase test found voice training failing with a 500 on Postgres for exactly
that. Runs only where a migrated database is reachable (the `Backend DB Tests`
job, `bun run verify:api:db`).
"""

import asyncio
import os
import sys
import unittest
import uuid

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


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
                    "SELECT to_regclass('public.voice_fingerprints') IS NOT NULL"
                )
            finally:
                await conn.close()

        return url if asyncio.run(_check()) else None
    except (ImportError, OSError, ValueError, asyncpg.PostgresError):
        return None


_DB_URL = _reachable_db_url()


@unittest.skipUnless(_DB_URL, "no reachable Postgres with the brand voice tables")
class PostgresBrandVoiceStorageRoundTrip(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self._saved = os.environ.get("DATABASE_URL")
        os.environ["DATABASE_URL"] = _DB_URL
        from src.db import get_pool

        self.pool = await get_pool()
        self.user = f"brand-storage-{uuid.uuid4().hex[:8]}"
        self.profile = str(uuid.uuid4())
        async with self.pool.acquire() as conn:
            await conn.execute(
                "INSERT INTO brand_profiles (id, user_id, name, slug) VALUES ($1, $2, 'T', $3)",
                uuid.UUID(self.profile), self.user, self.user,
            )

    async def asyncTearDown(self):
        async with self.pool.acquire() as conn:
            await conn.execute("DELETE FROM brand_profiles WHERE user_id = $1", self.user)
        from src.db import close_pool

        await close_pool()
        if self._saved is None:
            os.environ.pop("DATABASE_URL", None)
        else:
            os.environ["DATABASE_URL"] = self._saved

    async def test_sample_analysis_and_fingerprint_round_trip(self):
        from src.brand.storage import PostgresBrandVoiceStorage
        from src.types.brand import (
            ContentType,
            SampleAnalysis,
            SentencePatterns,
            StyleMetrics,
            ToneDistribution,
            VocabularyProfile,
            VoiceFingerprint,
            VoiceSample,
        )

        store = PostgresBrandVoiceStorage()
        analysis = SampleAnalysis(
            vocabulary=VocabularyProfile(common_words=["plain", "short"]),
            tone=ToneDistribution(professional=0.7),
            key_characteristics=["direct"],
            quality_score=0.8,
        )
        sample_id = await store.add_sample(self.user, VoiceSample(
            id="", profile_id=self.profile, content="A plain, short sample of the voice.",
            content_type=ContentType.TEXT, word_count=7, analysis_result=analysis,
        ))
        self.assertTrue(await store.update_sample_analysis(self.user, sample_id, analysis, 0.8))

        [sample] = await store.get_samples(self.user, self.profile)
        self.assertEqual(sample.analysis_result.vocabulary.common_words, ["plain", "short"])
        self.assertEqual(sample.analysis_result.key_characteristics, ["direct"])

        fingerprint = VoiceFingerprint(
            id="", profile_id=self.profile,
            vocabulary_profile=VocabularyProfile(common_words=["plain"]),
            sentence_patterns=SentencePatterns(avg_sentence_length=12.5),
            tone_distribution=ToneDistribution(professional=0.7),
            style_metrics=StyleMetrics(),
            voice_summary="Plain and short.", sample_count=1, training_quality=0.5,
        )
        await store.save_fingerprint(self.user, fingerprint)
        saved = await store.get_fingerprint(self.user, self.profile)
        self.assertEqual(saved.vocabulary_profile.common_words, ["plain"])
        self.assertEqual(saved.sentence_patterns.avg_sentence_length, 12.5)
        self.assertEqual(saved.tone_distribution.professional, 0.7)
        self.assertEqual(saved.voice_summary, "Plain and short.")
