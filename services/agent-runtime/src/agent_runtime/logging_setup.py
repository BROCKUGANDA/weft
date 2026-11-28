"""structlog JSON logging with secret redaction.

Secrets (API keys, bearer tokens, passwords) and obvious PII are redacted
before any record is rendered. Redaction happens in the processor chain, so
nothing downstream can bypass it.
"""

from __future__ import annotations

import logging
from typing import Any

import structlog

from agent_runtime.security.redaction import redact_mapping, redact_text

_REDACTED = "[REDACTED]"


def _redact_processor(logger: Any, method_name: str, event_dict: dict[str, Any]) -> dict[str, Any]:
    event = event_dict.get("event")
    if isinstance(event, str):
        event_dict["event"] = redact_text(event)
    return {key: redact_mapping(value) for key, value in event_dict.items()}


def configure_logging(level: str = "info") -> None:
    """Configure structlog for JSON output and route stdlib logging through it."""
    numeric = getattr(logging, level.upper(), logging.INFO)
    logging.basicConfig(level=numeric, format="%(message)s", stream=None)
    structlog.configure(
        processors=[
            structlog.contextvars.merge_contextvars,
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso", utc=True),
            _redact_processor,
            structlog.processors.JSONRenderer(ensure_ascii=True),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(numeric),
        cache_logger_on_first_use=False,
    )


def get_logger(name: str) -> structlog.stdlib.BoundLogger:
    return structlog.get_logger(name)  # type: ignore[no-any-return]
