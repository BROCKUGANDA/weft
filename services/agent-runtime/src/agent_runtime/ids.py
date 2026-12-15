"""Python mirror of ``@weft/shared-types`` identifier vocabulary (ids.ts).

The Python runtime must not import TypeScript. This module mirrors the canonical
identifier grammar so every id minted here is compatible with the platform:

``^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$`` (prefixed Crockford-base32 ULID body).
"""

from __future__ import annotations

import hashlib
import os
import re
import time

ULID_CHARSET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
ULID_BODY_RE = re.compile(r"^[0-9A-HJKMNP-TV-Z]{26}$")
WEFT_ID_RE = re.compile(r"^[a-z]{2,8}_[0-9A-HJKMNP-TV-Z]{26}$")

ID_PREFIXES: dict[str, str] = {
    "organization": "org",
    "workspace": "wsp",
    "membership": "mbr",
    "mission": "mis",
    "missionVersion": "misv",
    "agent": "agt",
    "agentVersion": "agv",
    "toolDefinition": "tool",
    "toolVersion": "tlv",
    "connectorInstance": "cnx",
    "workflowDefinition": "wfd",
    "workflowVersion": "wfv",
    "workflowNode": "wfn",
    "workflowEdge": "wfe",
    "workflowRun": "run",
    "agentRun": "arun",
    "toolRun": "trun",
    "traceRecord": "trc",
    "payloadReference": "plr",
    "approval": "apr",
    "auditEvent": "aud",
    "evaluationSuite": "esu",
    "evaluationCase": "esc",
    "evaluationRun": "erun",
    "evaluationResult": "eres",
    "contextSource": "csrc",
    "contextDocument": "cdoc",
    "memoryRecord": "mem",
    "collaborationSession": "collab",
    "comment": "cmt",
    "annotation": "anno",
    "usageRecord": "usg",
    "notification": "ntf",
    "policy": "pol",
    "missionTemplate": "mtpl",
    "event": "evt",
    "request": "req",
}


def ulid_body_from_seed(seed: str) -> str:
    """Deterministic 26-char ULID-shaped body derived from ``seed``.

    Used wherever the platform requires reproducible ids (plans, fixtures).
    """
    digest = hashlib.sha256(seed.encode("utf-8")).digest()
    value = int.from_bytes(digest, "big")
    return "".join(ULID_CHARSET[(value >> (5 * i)) & 31] for i in range(26))


def ulid_body() -> str:
    """Time-ordered random ULID body (48-bit ms timestamp + 80 random bits)."""
    ms = int(time.time() * 1000) & ((1 << 48) - 1)
    value = (ms << 80) | int.from_bytes(os.urandom(10), "big")
    return "".join(ULID_CHARSET[(value >> (5 * i)) & 31] for i in range(26))


def make_id(kind: str, suffix: str | None = None, *, seed: str | None = None) -> str:
    """Build a prefixed WEFT id, e.g. ``make_id("agentRun") -> "arun_01J..."``."""
    prefix = ID_PREFIXES.get(kind)
    if prefix is None:
        raise ValueError(f"Unknown id kind: {kind}")
    body = suffix if suffix is not None else (ulid_body_from_seed(seed) if seed else ulid_body())
    if not ULID_BODY_RE.match(body):
        raise ValueError(f"Invalid id suffix for {kind}: {body}")
    return f"{prefix}_{body}"


def is_weft_id(value: object) -> bool:
    return isinstance(value, str) and bool(WEFT_ID_RE.match(value))


def id_kind(value: str) -> str | None:
    match = re.match(r"^([a-z]{2,8})_", value)
    return match.group(1) if match else None
