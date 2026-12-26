"""
Quota counts without a database.

With no DATABASE_URL, QuotaService counts usage through the file-backed
limiter. `_get_usage_count` returned the month's total for every period it was
asked about, so the daily check compared the monthly total with the daily
limit: a Free user who made two drafts on the 1st was refused for the rest of
the month instead of getting two a day up to five a month.
"""

import os
import sys
import unittest
from unittest.mock import MagicMock, patch

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))


def _stats(daily_count, monthly_count):
    stats = MagicMock()
    stats.daily_count = daily_count
    stats.monthly_count = monthly_count
    stats.tokens_used_today = daily_count * 100
    stats.tokens_used_month = monthly_count * 100
    return stats


class FileFallbackCounts(unittest.IsolatedAsyncioTestCase):
    def _service(self):
        from src.usage.quota_service import QuotaService

        service = QuotaService()
        service._use_db = False
        return service

    def _limiter(self, daily_count, monthly_count):
        # Import at call time, as the service does: other test modules reload
        # src.usage, and a patch by module path could miss the live object.
        from src.usage.limiter import usage_limiter

        return patch.object(
            usage_limiter,
            "get_usage_stats",
            return_value=_stats(daily_count, monthly_count),
        )

    async def test_a_day_is_counted_as_that_day(self):
        service = self._service()
        day_start, day_end = service._get_day_bounds()

        with self._limiter(daily_count=1, monthly_count=4):
            self.assertEqual(
                await service._get_usage_count("user_1", day_start, day_end), (1, 100)
            )

    async def test_a_month_is_counted_as_the_month(self):
        service = self._service()
        period_start, period_end = service._get_period_bounds()

        with self._limiter(daily_count=1, monthly_count=4):
            self.assertEqual(
                await service._get_usage_count("user_1", period_start, period_end),
                (4, 400),
            )

    async def test_free_user_with_drafts_earlier_in_the_month_can_draft_today(self):
        service = self._service()

        # Free: 2 a day, 5 a month. Three this month, none today.
        with self._limiter(daily_count=0, monthly_count=3):
            self.assertTrue(await service.check_quota("user_1"))


if __name__ == "__main__":
    unittest.main()
