"""Lightweight Prometheus-style metrics (no collector required)."""

from __future__ import annotations

import threading
from typing import Any

_DEFAULT_BUCKETS = (5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 30000, 60000)


class MetricsRegistry:
    """Thread-safe counters and histograms rendered in Prometheus text format."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._counters: dict[tuple[str, tuple[tuple[str, str], ...]], float] = {}
        self._histograms: dict[tuple[str, tuple[tuple[str, str], ...]], dict[str, Any]] = {}

    # -- counters -------------------------------------------------------------

    def increment(self, name: str, labels: dict[str, str] | None = None, value: float = 1.0) -> None:
        key = (name, _label_key(labels))
        with self._lock:
            self._counters[key] = self._counters.get(key, 0.0) + value

    # -- histograms -----------------------------------------------------------

    def observe(self, name: str, value: float, labels: dict[str, str] | None = None, buckets: tuple[float, ...] = _DEFAULT_BUCKETS) -> None:
        key = (name, _label_key(labels))
        with self._lock:
            hist = self._histograms.setdefault(
                key,
                {"count": 0, "sum": 0.0, "min": float("inf"), "max": float("-inf"), "buckets": {b: 0 for b in buckets}},
            )
            hist["count"] += 1
            hist["sum"] += value
            hist["min"] = min(hist["min"], value)
            hist["max"] = max(hist["max"], value)
            for bucket in hist["buckets"]:
                if value <= bucket:
                    hist["buckets"][bucket] += 1

    # -- rendering ------------------------------------------------------------

    def render(self) -> str:
        lines: list[str] = []
        with self._lock:
            for (name, labels), value in sorted(self._counters.items()):
                lines.append(_format_sample(name, labels, value))
            for (name, labels), hist in sorted(self._histograms.items()):
                base = name
                lines.append(_format_sample(f"{base}_count", labels, hist["count"]))
                lines.append(_format_sample(f"{base}_sum", labels, round(hist["sum"], 6)))
                if hist["count"]:
                    lines.append(_format_sample(f"{base}_max", labels, round(hist["max"], 6)))
                for bucket, cumulative in hist["buckets"].items():
                    bucket_labels = dict(labels) | {"le": _fmt_bucket(bucket)}
                    lines.append(_format_sample(f"{base}_bucket", tuple(sorted(bucket_labels.items())), cumulative))
        return "\n".join(lines) + "\n"


def _label_key(labels: dict[str, str] | None) -> tuple[tuple[str, str], ...]:
    return tuple(sorted((k, str(v)) for k, v in (labels or {}).items()))


def _fmt_labels(labels: tuple[tuple[str, str], ...]) -> str:
    if not labels:
        return ""
    inner = ",".join(f'{k}="{v}"' for k, v in labels)
    return "{" + inner + "}"


def _fmt_bucket(bucket: float) -> str:
    return str(int(bucket)) if float(bucket).is_integer() else str(bucket)


def _format_sample(name: str, labels: tuple[tuple[str, str], ...], value: float) -> str:
    return f"{name}{_fmt_labels(labels)} {value}"


METRICS = MetricsRegistry()
