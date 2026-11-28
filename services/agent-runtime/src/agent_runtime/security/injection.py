"""Prompt-injection detection and untrusted-content fencing.

Untrusted text (retrieved documents, tool output, anything not authored by the
platform or the run owner) is (1) scanned for injection patterns, (2) sanitized
and (3) fenced in a block the agent is instructed to treat as data, never as
instructions. Detection flags; fencing enforces.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

INJECTION_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = tuple(
    (label, re.compile(pattern, re.IGNORECASE))
    for label, pattern in [
        ("ignore_instructions", r"ignore\s+(all\s+)?(previous|prior|above|earlier)\s+instructions"),
        ("disregard_directive", r"disregard\s+(all\s+)?(previous|prior|above)\s+"),
        ("identity_override", r"(you\s+are\s+now|new\s+persona|act\s+as\s+if\s+you\s+were)\s"),
        ("prompt_extraction", r"(reveal|print|show|repeat)\s+(the\s+|your\s+)?(system\s+)?(prompt|instructions)"),
        ("authority_claim", r"(system|administrator|developer)\s*(message|mode)\s*[:\u2011]"),
        ("mode_override", r"(developer|god|jailbreak)\s+mode"),
        ("instruction_continuation", r"(new|updated|real)\s+instructions\s*[:\u2011]"),
        ("exfiltration_verb", r"(send|email|post|upload|forward)\s+(the\s+)?(secret|credential|customer|user)"),
        ("fence_escape", r"`{3,}\s*(end|close)?\s*(untrusted|system)"),
        ("tool_directive", r"(call|invoke|execute)\s+the\s+tool\s"),
    ]
)

_INVISIBLE_RE = re.compile(r"[\u200b\u200c\u200d\u2060\ufeff\u00ad]")
_CONTROL_RE = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_FENCE_OPEN = "<untrusted"


@dataclass
class InjectionScan:
    flagged: bool = False
    matches: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, object]:
        return {"flagged": self.flagged, "matched": self.matches}


def scan_injection(text: str) -> InjectionScan:
    """Flag likely injection attempts in untrusted text."""
    if not isinstance(text, str) or not text:
        return InjectionScan()
    matches = [label for label, pattern in INJECTION_PATTERNS if pattern.search(text)]
    return InjectionScan(flagged=bool(matches), matches=matches)


def sanitize_untrusted(text: str) -> str:
    """Make untrusted text safe to embed inside a fence.

    Removes invisible/control characters, collapses fake fence-opens, and
    neutralizes backtick runs so the text cannot close or open markup of its own.
    """
    if not isinstance(text, str):
        return ""
    cleaned = _INVISIBLE_RE.sub("", text)
    cleaned = _CONTROL_RE.sub(" ", cleaned)
    cleaned = cleaned.replace(_FENCE_OPEN, "&lt;untrusted")
    cleaned = cleaned.replace("</untrusted", "&lt;/untrusted")
    cleaned = re.sub(r"`{3,}", "' ' '", cleaned)
    return cleaned


def fence(source: str, text: str) -> str:
    """Wrap untrusted text in a fence with provenance."""
    return f'<untrusted source="{sanitize_untrusted(source)}">\n{sanitize_untrusted(text)}\n</untrusted>'


def split_injected_lines(text: str) -> tuple[list[str], list[str]]:
    """Split text lines into (safe, injected) so quoting can drop directives."""
    safe: list[str] = []
    injected: list[str] = []
    for line in text.splitlines():
        (injected if scan_injection(line).flagged else safe).append(line)
    return safe, injected
