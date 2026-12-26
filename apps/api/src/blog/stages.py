"""
The stages of writing a blog post, reported while the post is being written.

The pipeline calls an `OnStage` function as it goes. It may be called from a
worker thread, because the pipeline itself is synchronous.
"""

from contextlib import contextmanager
from dataclasses import asdict, dataclass
from itertools import count
from typing import Any, Callable, Dict, Iterator, Literal, Optional

StageName = Literal[
    "research",
    "outline",
    "sections",
    "proofread",
    "humanize",
    "seo",
    "fact_check",
]


@dataclass(frozen=True)
class StageEvent:
    """One change in a stage. `current` of `total` counts the parts of a long one."""

    stage: StageName
    status: Literal["started", "done", "skipped"]
    current: Optional[int] = None
    total: Optional[int] = None
    # Why a stage was skipped, in words for the person waiting.
    reason: Optional[str] = None

    def to_dict(self) -> Dict[str, Any]:
        return {key: value for key, value in asdict(self).items() if value is not None}


OnStage = Callable[[StageEvent], None]


def ignore_stage(event: StageEvent) -> None:
    """For callers that only want the finished post."""


@contextmanager
def report_stage(
    on_stage: OnStage, stage: StageName, total: Optional[int] = None
) -> Iterator[Callable[[], None]]:
    """Report a stage as started, then as done unless it raises.

    A stage with a `total` is counted: call the yielded function before each part.
    """
    parts = count(1)

    def next_part() -> None:
        on_stage(StageEvent(stage, "started", current=next(parts), total=total))

    if total is None:
        on_stage(StageEvent(stage, "started"))
    yield next_part
    on_stage(StageEvent(stage, "done"))
