"""Secret and PII redaction for logs, traces and exported payloads.

Patterns are intentionally conservative: anything that looks like a credential
is replaced. This backs product rule 7 — never expose credentials or secret
payloads in logs or exports.
"""

from __future__ import annotations

import re
from typing import Any

REDACTED = "[REDACTED]"

# Ordered, most-specific first.
_TEXT_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"sk-[A-Za-z0-9_-]{8,}"), "api-key"),
    (re.compile(r"gh[pousr]_[A-Za-z0-9]{20,}"), "github-token"),
    (re.compile(r"xox[baprs]-[A-Za-z0-9-]{10,}"), "slack-token"),
    (re.compile(r"AKIA[0-9A-Z]{16}"), "aws-access-key"),
    (re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/-]{8,}=?="), "bearer-token"),
    (re.compile(r"(?i)bearer\s+[A-Za-z0-9._~-]{16,}"), "bearer-token"),
    (re.compile(r"(?i)(api[_-]?key|secret|token|password)\s*[:=]\s*['\"]?[^\s'\"]{6,}"), "credential-assignment"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----"), "private-key"),
    # PII
    (re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}"), "email"),
]

_SENSITIVE_MARKERS = (
    "api_key",
    "apikey",
    "secret",
    "password",
    "credential",
    "authorization",
    "private_key",
    "privatekey",
    "auth_token",
    "authtoken",
    "access_token",
    "accesstoken",
    "refresh_token",
    "refreshtoken",
    "bearer",
)
_STANDALONE_TOKEN_RE = re.compile(r"(?<![a-z0-9])token(?![a-z0-9])")


def _is_sensitive_key(key: str) -> bool:
    lowered = key.lower()
    if any(marker in lowered for marker in _SENSITIVE_MARKERS):
        return True
    return bool(_STANDALONE_TOKEN_RE.search(lowered))


def _luhn_valid(digits: str) -> bool:
    total = 0
    parity = len(digits) % 2
    for i, ch in enumerate(digits):
        digit = ord(ch) - 48
        if i % 2 == parity:
            digit *= 2
            if digit > 9:
                digit -= 9
        total += digit
    return total % 10 == 0


_CARD_RE = re.compile(r"\b[0-9]{13,19}\b")


def redact_text(text: str) -> str:
    """Redact secrets and PII found in free text."""
    if not isinstance(text, str) or not text:
        return text
    result = text

    def card_repl(match: re.Match[str]) -> str:
        digits = match.group(0)
        if digits.isdigit() and _luhn_valid(digits):
            return REDACTED
        return digits

    result = _CARD_RE.sub(card_repl, result)
    for pattern, _label in _TEXT_PATTERNS:
        result = pattern.sub(REDACTED, result)
    return result


def redact_mapping(value: Any) -> Any:
    """Deeply redact mappings by sensitive key names and text values."""
    if isinstance(value, dict):
        out: dict[str, Any] = {}
        for key, item in value.items():
            if isinstance(key, str) and _is_sensitive_key(key):
                out[key] = REDACTED
            else:
                out[key] = redact_mapping(item)
        return out
    if isinstance(value, list):
        return [redact_mapping(item) for item in value]
    if isinstance(value, tuple):
        return [redact_mapping(item) for item in value]
    if isinstance(value, str):
        return redact_text(value)
    return value
