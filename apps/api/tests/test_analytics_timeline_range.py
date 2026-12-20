"""The analytics timeline returns the real daily counts.

`get_timeline` took its query parameter as `range`, shadowing the builtin, so
building the 7/30/90-day series (`for i in range(days)`) raised
"'str' object is not callable". The error was swallowed: development served
random demo numbers and production answered 503, so the Analytics chart never
showed a user's own activity.
"""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, patch

import pytest

from app.routes.analytics import get_timeline
from src.organizations import AuthorizationContext


@pytest.mark.asyncio
async def test_seven_day_timeline_counts_todays_generations():
    today = datetime.now(timezone.utc).date()
    rows = [{"day": today, "count": 3}]

    with patch("app.routes.analytics.db_fetch", AsyncMock(return_value=rows)):
        points = await get_timeline("7d", None, AuthorizationContext(user_id="user_1"))

    assert len(points) == 7
    assert points[-1].date == today.isoformat()
    assert points[-1].count == 3
    assert sum(point.count for point in points) == 3
