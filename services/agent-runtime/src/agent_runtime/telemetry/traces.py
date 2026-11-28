"""OpenTelemetry-style span helpers with correlation ids — no collector required.

Spans are plain data; the run result embeds them as the trace summary so the
spatial client and traces service can render real, recorded work (product rule:
never animate activity that is not backed by a recorded event).
"""

from __future__ import annotations

import os
import time
from collections.abc import Iterator
from contextlib import contextmanager
from dataclasses import dataclass, field
from typing import Any


def new_trace_id() -> str:
    return os.urandom(16).hex()


def new_span_id() -> str:
    return os.urandom(8).hex()


@dataclass
class Span:
    name: str
    span_id: str
    trace_id: str
    parent_id: str | None
    started_at: float
    attributes: dict[str, Any] = field(default_factory=dict)
    ended_at: float | None = None
    status: str = "unset"

    @property
    def duration_ms(self) -> float:
        if self.ended_at is None:
            return 0.0
        return round((self.ended_at - self.started_at) * 1000, 3)

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "spanId": self.span_id,
            "traceId": self.trace_id,
            "parentId": self.parent_id,
            "startedAt": self.started_at,
            "endedAt": self.ended_at,
            "durationMs": self.duration_ms,
            "status": self.status,
            "attributes": self.attributes,
        }


class SpanCollector:
    """Collects spans for a single run/request scope."""

    def __init__(self, trace_id: str | None = None) -> None:
        self.trace_id = trace_id or new_trace_id()
        self.spans: list[Span] = []

    @contextmanager
    def span(self, name: str, parent_id: str | None = None, **attributes: Any) -> Iterator[Span]:
        span = Span(
            name=name,
            span_id=new_span_id(),
            trace_id=self.trace_id,
            parent_id=parent_id,
            started_at=time.perf_counter(),
            attributes=attributes,
        )
        self.spans.append(span)
        try:
            yield span
        except Exception as exc:  # noqa: BLE001 - span records the failure, then re-raises
            span.status = f"error: {type(exc).__name__}"
            raise
        else:
            span.status = "ok"
        finally:
            span.ended_at = time.perf_counter()

    def to_list(self) -> list[dict[str, Any]]:
        return [span.to_dict() for span in self.spans]
