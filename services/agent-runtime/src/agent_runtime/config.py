"""pydantic-settings configuration loader.

All credentials come from environment variables named in ``config/providers.yaml``
(``auth_env``). The loader never exposes secret values: it only reports whether
an environment variable is present. Model and tool registries, and pricing,
come exclusively from the versioned files under ``config/``.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import yaml
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

SERVICE_ROOT = Path(__file__).resolve().parents[2]


class RuntimeSettings(BaseSettings):
    """Environment-driven runtime settings (prefix ``WEFT_``)."""

    model_config = SettingsConfigDict(env_prefix="WEFT_", env_file=None, extra="ignore")

    host: str = "127.0.0.1"
    port: int = 8900
    log_level: str = "info"
    config_dir: Path = Field(default_factory=lambda: SERVICE_ROOT / "config")
    fixtures_dir: Path = Field(default_factory=lambda: SERVICE_ROOT / "fixtures")
    #: ``deterministic`` (offline heuristic) or ``model`` (provider-backed planning).
    planner_mode: str = "deterministic"
    #: Provider used when planner_mode == "model". Must be configured and credentialed.
    planner_provider: str = "simulation"
    planner_model: str = ""
    default_request_timeout_s: float = 120.0
    max_agent_iterations: int = 6
    #: Shared service token required on /v1/* when set (WEFT_SERVICE_TOKEN).
    #: Empty = loopback-only operation; non-loopback hosts refuse to start.
    service_token: str = ""
    #: Server-side tool allowlist (WEFT_TOOL_ALLOWLIST, JSON list). Empty =
    #: simulation fixtures only; caller-supplied ids are intersected with it.
    tool_allowlist: list[str] = Field(default_factory=list)


def _read_yaml(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise FileNotFoundError(f"Required configuration file is missing: {path}")
    with path.open("r", encoding="utf-8") as handle:
        data = yaml.safe_load(handle) or {}
    if not isinstance(data, dict):
        raise ValueError(f"Configuration file must contain a mapping: {path}")
    return data


def _read_json(path: Path) -> dict[str, Any]:
    if not path.exists():
        raise FileNotFoundError(f"Required configuration file is missing: {path}")
    with path.open("r", encoding="utf-8") as handle:
        data = json.load(handle)
    if not isinstance(data, dict):
        raise ValueError(f"Configuration file must contain an object: {path}")
    return data


class ConfigBundle:
    """Loaded, immutable view over the config directory."""

    def __init__(self, settings: RuntimeSettings | None = None) -> None:
        self.settings = settings or RuntimeSettings()
        base = self.settings.config_dir
        self.providers: dict[str, Any] = _read_yaml(base / "providers.yaml")
        self.pricing: dict[str, Any] = _read_json(base / "models.json")
        self.tools: dict[str, Any] = _read_yaml(base / "tools.yaml")
        self.policy: dict[str, Any] = _read_yaml(base / "policies" / "default.yaml")

    # -- convenience accessors ------------------------------------------------

    @property
    def provider_entries(self) -> list[dict[str, Any]]:
        return list(self.providers.get("providers", []))

    @property
    def tool_definitions(self) -> list[dict[str, Any]]:
        return list(self.tools.get("tools", []))

    @property
    def pricing_entries(self) -> list[dict[str, Any]]:
        return list(self.pricing.get("entries", []))

    def load_fixture(self, name: str) -> dict[str, Any]:
        path = (self.settings.fixtures_dir / f"{name}.json").resolve()
        if not str(path).startswith(str(self.settings.fixtures_dir.resolve())):
            raise ValueError("invalid fixture name")
        if not path.exists():
            raise FileNotFoundError(f"Unknown fixture corpus: {name}")
        with path.open("r", encoding="utf-8") as handle:
            data = json.load(handle)
        if not isinstance(data, dict):
            raise ValueError(f"Fixture must be an object: {name}")
        return data
