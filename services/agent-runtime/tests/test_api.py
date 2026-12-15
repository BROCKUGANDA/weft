"""API tests: envelopes, endpoints, error shapes, no-secret-leak guarantees."""

from __future__ import annotations

from typing import Any

import pytest
from fastapi.testclient import TestClient

from agent_runtime.main import create_app
from conftest import ORG_ID, WORKSPACE_ID

OBJECTIVE = "Investigate incident INC-2041 and produce a verified summary with citations."

AGENT_CONFIG: dict[str, Any] = {
    "name": "Incident analyst",
    "system_instructions": "Summarize the incident using recorded evidence and cite it.",
    "role": "analysis",
    "model": {"provider": "simulation", "model": "weft-sim-core-1"},
    "allowedToolIds": ["knowledge_search", "incident_fixture"],
    "outputSchema": {
        "type": "object",
        "properties": {"summary": {"type": "string"}, "citations": {"type": "array", "items": {"type": "string"}}},
        "required": ["summary"],
    },
}


def mission_body(**overrides) -> dict[str, Any]:
    body: dict[str, Any] = {
        "mission": {
            "objective": OBJECTIVE,
            "desiredOutputs": ["verified summary"],
            "availableSources": ["incident_weave"],
            "allowedToolIds": ["knowledge_search", "incident_fixture"],
            "riskProfile": "medium",
            "approvalRequirements": {"required": True, "requiredApprovals": 1, "roles": ["reviewer"]},
            "executionMode": "simulation",
            "workspaceId": WORKSPACE_ID,
            "organizationId": ORG_ID,
        }
    }
    body["mission"].update(overrides)
    return body


@pytest.fixture
def client() -> TestClient:
    return TestClient(create_app())


class TestHealthAndModels:
    def test_health(self, client):
        response = client.get("/health")
        assert response.status_code == 200
        data = response.json()["data"]
        assert data["status"] == "ok"
        assert "simulation" in data["providers"]

    def test_models_come_from_config_only(self, client):
        response = client.get("/v1/models")
        providers = response.json()["data"]["providers"]
        names = {p["provider"] for p in providers}
        assert {"simulation", "openai", "anthropic"} <= names
        sim = next(p for p in providers if p["provider"] == "simulation")
        assert sim["configured"] is True
        assert sim["models"][0]["available"] is True
        # no real provider is usable without its env credential
        openai_provider = next(p for p in providers if p["provider"] == "openai")
        assert openai_provider["configured"] is False
        assert all(m["available"] is False for m in openai_provider["models"])

    def test_health_has_no_secret_material(self, client):
        body = client.get("/health").text
        assert "sk-" not in body


class TestPlanEndpoint:
    def test_plan_valid_mission(self, client):
        response = client.post("/v1/plan", json=mission_body())
        assert response.status_code == 200
        data = response.json()["data"]
        assert data["planner"] == "deterministic"
        assert data["validation"]["valid"] is True
        assert data["ordering"]
        assert any(node["kind"] == "approval_gate" for node in data["nodes"])

    def test_plan_invalid_objective_error_envelope(self, client):
        response = client.post("/v1/plan", json=mission_body(objective="short"))
        assert response.status_code == 422
        error = response.json()["error"]
        assert error["code"] == "WEFT-DATA-001"
        assert error["correlationId"].startswith("req_")
        assert isinstance(error["retryable"], bool)

    def test_plan_high_risk_not_authorized(self, client):
        response = client.post("/v1/plan", json=mission_body(riskProfile="high", executionMode="authorized"))
        assert response.status_code == 422


class TestAgentRunEndpoint:
    def test_simulation_run_completes(self, client):
        response = client.post(
            "/v1/agents/agt_test/run",
            json={
                "organizationId": ORG_ID,
                "workspaceId": WORKSPACE_ID,
                "config": AGENT_CONFIG,
                "objective": OBJECTIVE,
                "corpus": "incident_weave",
            },
        )
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["state"] == "completed"
        assert data["output"]["summary"]
        assert data["usage"]["totalTokens"] > 0
        assert data["pricingConfigVersion"] == "2026.11.0"
        assert data["costUsd"] == 0.0

    def test_run_error_envelope_on_invalid_config(self, client):
        bad_config = dict(AGENT_CONFIG, model={"provider": "simulation", "model": ""})
        response = client.post(
            "/v1/agents/agt_test/run",
            json={"organizationId": ORG_ID, "workspaceId": WORKSPACE_ID, "config": bad_config, "objective": OBJECTIVE},
        )
        assert response.status_code == 422
        assert response.json()["error"]["code"] == "WEFT-DATA-001"


class TestToolInvokeEndpoint:
    def test_invoke_arithmetic(self, client):
        response = client.post(
            "/v1/tools/invoke",
            json={
                "organizationId": ORG_ID,
                "workspaceId": WORKSPACE_ID,
                "toolId": "arithmetic",
                "input": {"expression": "6*7"},
                "allowedToolIds": ["arithmetic"],
            },
        )
        assert response.status_code == 200
        data = response.json()["data"]
        assert data["ok"] is True
        assert data["output"]["value"] == 42
        assert data["evidence"][0]["id"].startswith("evd_")

    def test_invoke_denied_without_grant(self, client):
        response = client.post(
            "/v1/tools/invoke",
            json={
                "organizationId": ORG_ID,
                "workspaceId": WORKSPACE_ID,
                "toolId": "arithmetic",
                "input": {"expression": "1+1"},
                "allowedToolIds": [],
            },
        )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "WEFT-PERM-001"

    def test_invoke_unknown_tool_404(self, client):
        response = client.post(
            "/v1/tools/invoke",
            json={
                "organizationId": ORG_ID,
                "toolId": "not_a_tool",
                "input": {},
                "allowedToolIds": ["not_a_tool"],
            },
        )
        assert response.status_code == 404
        assert response.json()["error"]["code"] == "WEFT-DATA-002"


class TestContextRetrieveEndpoint:
    def test_retrieval_scopes_to_organization(self, client):
        response = client.post(
            "/v1/context/retrieve",
            json={
                "organizationId": ORG_ID,
                "query": "failover completed audit trail",
                "corpus": "incident_weave",
                "documents": [
                    {
                        "organizationId": "org_XXXXXXXXXXXXXXXXXXXXXXXX",  # never a real org id match
                        "title": "Foreign failover audit trail",
                        "text": "failover completed audit trail of the other organization",
                    }
                ],
            },
        )
        assert response.status_code == 200
        chunks = response.json()["data"]["chunks"]
        assert chunks
        assert all(chunk["organizationId"] == ORG_ID for chunk in chunks)


class TestEvaluateEndpoint:
    def test_evaluate_small_suite(self, client):
        suite = {
            "name": "API smoke suite",
            "cases": [
                {
                    "name": "completes",
                    "scenario": "standard",
                    "objective": OBJECTIVE,
                    "allowedToolIds": ["knowledge_search"],
                    "outputSchema": {
                        "type": "object",
                        "properties": {"summary": {"type": "string"}},
                        "required": ["summary"],
                    },
                    "assertions": [{"type": "schema_valid", "comparator": "eq", "threshold": 1, "weight": 1}],
                }
            ],
        }
        response = client.post(
            "/v1/evaluate",
            json={
                "organizationId": ORG_ID,
                "workspaceId": WORKSPACE_ID,
                "corpus": "incident_weave",
                "suite": suite,
                "candidates": [{"label": "sim", "modelProvider": "simulation", "modelId": "weft-sim-core-1"}],
            },
        )
        assert response.status_code == 200, response.text
        data = response.json()["data"]
        assert data["run"]["summary"]["sim"]["passRate"] == 1.0
        assert data["comparison"][0]["pass_rate"] == 1.0


class TestProvidersTestEndpoint:
    def test_simulation_ok(self, client):
        response = client.post("/v1/providers/test", json={"provider": "simulation"})
        assert response.status_code == 200
        assert response.json()["data"]["ok"] is True

    def test_unconfigured_provider_reports_missing_env_without_secret(self, client, monkeypatch):
        monkeypatch.delenv("OPENAI_API_KEY", raising=False)
        response = client.post("/v1/providers/test", json={"provider": "openai"})
        data = response.json()["data"]
        assert data["configured"] is False
        assert "OPENAI_API_KEY" in data["reason"]
        # the reason names the env var; it never contains a secret value
        assert "sk-" not in response.text

    def test_unknown_provider_404(self, client):
        response = client.post("/v1/providers/test", json={"provider": "nonexistent"})
        assert response.status_code == 404


class TestMetrics:
    def test_metrics_renders_prometheus_text(self, client):
        client.get("/health")
        response = client.get("/metrics")
        assert response.status_code == 200
        assert "weft_http_requests_total" in response.text


class TestServiceAuth:
    @pytest.fixture
    def secured_client(self) -> TestClient:
        from agent_runtime.config import RuntimeSettings

        return TestClient(create_app(RuntimeSettings(service_token="test-service-token")))

    def test_v1_without_token_rejected_401(self, secured_client):
        response = secured_client.get("/v1/models")
        assert response.status_code == 401
        assert response.json()["error"]["code"] == "WEFT-AUTH-001"

    def test_v1_with_token_allowed(self, secured_client):
        response = secured_client.get(
            "/v1/models", headers={"Authorization": "Bearer test-service-token"}
        )
        assert response.status_code == 200

    def test_execute_without_fingerprint_downgrades(self, secured_client):
        response = secured_client.post(
            "/v1/agents/agt_test/run",
            headers={"Authorization": "Bearer test-service-token"},
            json={
                "organizationId": ORG_ID,
                "workspaceId": WORKSPACE_ID,
                "config": AGENT_CONFIG,
                "objective": OBJECTIVE,
                "mode": "authorized",
                "corpus": "incident_weave",
            },
        )
        assert response.status_code == 200, response.text
        context = response.json()["context"]
        assert context["downgradedFromExecute"] is True
        assert context["executionLevel"] == "prepare"

    def test_refuses_non_loopback_bind_without_token(self):
        from agent_runtime.config import RuntimeSettings

        with pytest.raises(RuntimeError, match="WEFT_SERVICE_TOKEN"):
            create_app(RuntimeSettings(host="0.0.0.0", service_token=""))
