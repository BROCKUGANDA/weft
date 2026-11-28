#!/usr/bin/env python3
"""Liveness probe for WEFT Python containers.

Any HTTP response proves the process is accepting connections. Readiness is
owned by the application's own health endpoint, not by this probe.
"""

import os
import urllib.request

URL = os.environ.get("WEFT_HEALTH_URL", "http://127.0.0.1:8000/health")

try:
    with urllib.request.urlopen(URL, timeout=4) as response:
        raise SystemExit(0 if response.status else 1)
except Exception:
    raise SystemExit(1)
