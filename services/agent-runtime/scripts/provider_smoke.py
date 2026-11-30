#!/usr/bin/env python3
"""Opt-in live provider smoke test.

Calls one real model endpoint through the WEFT provider gateway and verifies:

  * the provider is enabled in config/providers.yaml AND has its credential
  * a completion is returned with non-empty content
  * provider-reported usage is present
  * cost is computed from the versioned pricing config (never guessed)
  * no secret material is printed or logged

When the provider is not configured the script prints SKIP and exits 0, so it is
safe in CI and in offline development. Enable it by setting the provider's
`enabled: true` and exporting the credential named by its `auth_env` field.

    python scripts/provider_smoke.py --provider openai --model gpt-4o-mini

Never paste an API key on the command line: the script reads only the configured
environment variable.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "src"))

from agent_runtime.config import ConfigBundle  # noqa: E402
from agent_runtime.providers.base import ModelMessage, ModelRequest  # noqa: E402
from agent_runtime.providers.registry import PricingConfig, ProviderRegistry  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--provider", default=os.getenv("WEFT_SMOKE_PROVIDER", "openai"))
    parser.add_argument("--model", default=None)
    parser.add_argument("--max-tokens", type=int, default=64)
    parser.add_argument(
        "--allow-disabled",
        action="store_true",
        help="Enable the provider in memory for this smoke run only (never edits config/providers.yaml).",
    )
    return parser.parse_args()


async def main() -> int:
    args = parse_args()
    bundle = ConfigBundle()
    if args.allow_disabled:
        flipped = False
        for entry in bundle.provider_entries:
            if str(entry.get("name", "")) == args.provider and entry.get("enabled") is False:
                entry["enabled"] = True
                flipped = True
        if flipped:
            print(f"INFO  {args.provider} enabled in memory for this smoke run only; config file unchanged")
    registry = ProviderRegistry(bundle, pricing=PricingConfig(bundle.pricing))

    if not registry.is_configured(args.provider):
        entry = registry.entry(args.provider)
        reason = (
            "provider disabled in config/providers.yaml"
            if not entry.enabled
            else f"credential missing from environment variable {entry.auth_env}"
        )
        print(f"SKIP  provider smoke: {args.provider} is not configured ({reason})")
        return 0

    model = args.model
    if model is None:
        models = [m.get("id") for m in registry.entry(args.provider).models]
        model = next((m for m in models if m), None)
    if not model:
        print(f"FAIL  provider {args.provider} declares no models in config/providers.yaml")
        return 1

    request = ModelRequest(
        model=model,
        messages=[
            ModelMessage(role="system", content="You are a WEFT smoke-test probe. Answer briefly."),
            ModelMessage(role="user", content="Reply with the single word: WEFT"),
        ],
        max_output_tokens=args.max_tokens,
        timeout_s=45.0,
        metadata={"purpose": "weft-live-provider-smoke", "no_secrets": True},
    )

    response = await registry.complete(args.provider, request)
    usage = response.usage
    cost = registry.pricing.cost_for(
        args.provider, model, usage.prompt_tokens, usage.completion_tokens
    )

    if not response.content or not response.content.strip():
        print(f"FAIL  {args.provider}/{model}: empty response (finish_reason={response.finish_reason})")
        return 1
    if usage.total_tokens <= 0:
        print(f"FAIL  {args.provider}/{model}: provider reported no usage")
        return 1

    entry = registry.pricing.entry_for(args.provider, model)
    verification = "verified" if entry.get("verified") else "UNVERIFIED — re-check provider pricing"
    print(
        f"PASS  provider smoke {args.provider}/{model}: "
        f"content_chars={len(response.content)}, prompt_tokens={usage.prompt_tokens}, "
        f"completion_tokens={usage.completion_tokens}, latency_ms={round(response.latency_ms)}, "
        f"cost_usd={cost:.6f}, pricing_version={registry.pricing.version} ({verification})"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
