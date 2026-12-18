"""
Property-based tests for the reconciliation scheduler's timing.

The interval goes straight to asyncio.sleep between runs that call Stripe once
per paid user, so whatever RECONCILIATION_INTERVAL_HOURS holds, it must come
out finite and at least an hour.
"""

import math
import os
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from hypothesis import given, strategies as st

from src.payments import reconciliation_scheduler as scheduler

# os.environ values cannot hold NUL characters.
env_values = st.text().filter(lambda v: "\x00" not in v)
numeric_values = st.floats(allow_nan=True, allow_infinity=True).map(repr) | st.integers().map(str)


@given(env_values | numeric_values)
def test_interval_is_always_finite_and_at_least_an_hour(raw):
    with patch.dict(os.environ, {"RECONCILIATION_INTERVAL_HOURS": raw}):
        hours = scheduler._get_interval_hours()
    assert math.isfinite(hours)
    assert hours >= scheduler.MIN_INTERVAL_HOURS


@given(st.floats(min_value=1.0, max_value=24 * 365, allow_nan=False))
def test_a_sane_interval_is_kept(hours):
    with patch.dict(os.environ, {"RECONCILIATION_INTERVAL_HOURS": repr(hours)}):
        assert scheduler._get_interval_hours() == hours


@given(
    st.datetimes(
        min_value=datetime(2000, 1, 1),
        max_value=datetime(2100, 1, 1),
        timezones=st.just(timezone.utc),
    )
)
def test_first_run_waits_less_than_a_day_and_lands_on_3am_utc(now):
    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return now

    with patch.object(scheduler, "datetime", FrozenDatetime):
        delay = scheduler._seconds_until_3am_utc()

    assert 0 < delay <= 24 * 3600
    target = now + timedelta(seconds=delay)
    assert (target.hour, target.minute, target.second, target.microsecond) == (3, 0, 0, 0)
