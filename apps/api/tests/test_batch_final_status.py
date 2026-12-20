"""A bulk job in which every item failed is reported as failed.

`_process_enhanced_batch` set the final status to COMPLETED when nothing
failed and PARTIAL otherwise, so a CSV import whose two items both failed
(no LLM reachable) read "partial" with 0 completed and 2 failed: the status
described as "some items succeeded, some failed" (src/types/batch.py).
"""

from unittest.mock import AsyncMock, patch

import pytest

from app.routes import batch as batch_routes
from src.types.batch import (
    BatchItemInput,
    EnhancedBatchItemResult,
    EnhancedBatchRequest,
    JobStatus,
)


def _failed(index: int, item: BatchItemInput, **_kwargs) -> EnhancedBatchItemResult:
    return EnhancedBatchItemResult(
        index=index,
        status=JobStatus.FAILED,
        topic=item.topic,
        error="provider unavailable",
        execution_time_ms=1,
    )


@pytest.mark.asyncio
async def test_job_with_only_failed_items_ends_failed():
    store = AsyncMock()
    store.get_cancel_flag.return_value = False
    request = EnhancedBatchRequest(
        items=[BatchItemInput(topic="AI in Healthcare"), BatchItemInput(topic="Remote Work")],
        conversation_id="bulk-all-failed",
    )

    with (
        patch.object(batch_routes, "_job_store", store),
        patch.object(batch_routes, "async_check_quota", AsyncMock()),
        patch.object(batch_routes, "_generate_single_item_enhanced", AsyncMock(side_effect=_failed)),
    ):
        await batch_routes._process_enhanced_batch("job-1", request, "user_1")

    final_update = store.update_job.await_args_list[-1].kwargs
    assert final_update["status"] == JobStatus.FAILED.value
    assert final_update["failed_items"] == 2
