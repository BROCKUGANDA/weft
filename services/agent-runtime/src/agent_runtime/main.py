"""FastAPI application: the WEFT agent runtime service.

Every response uses the platform envelopes: ``{data, correlationId}`` on
success, ``{error: {...}}`` (ApiFailure) on failure. Correlation ids are minted
per request (``req_...``). Secrets never leave the process (only presence is
reported).
"""

from __future__ import annotations

import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, PlainTextResponse
from pydantic import Field

from agent_runtime import __version__
from agent_runtime.config import ConfigBundle, RuntimeSettings
from agent_runtime.context.retrieval import ContextRetriever, RetrievalScope
from agent_runtime.errors import (
    DATA_VALIDATION_FAILED,
    DataValidationError,
    WeftError,
    http_status_for,
)
from agent_runtime.evaluation.comparison import comparison_table, export_csv
from agent_runtime.evaluation.engine import CandidateInput, EvaluationEngine, SuiteInput
from agent_runtime.execution.agent_runner import AgentRunConfig, AgentRunner
from agent_runtime.ids import make_id
from agent_runtime.logging_setup import configure_logging, get_logger
from agent_runtime.planning.mission_planner import MissionPlanner
from agent_runtime.planning.schemas import CamelModel, MissionSpecInput
from agent_runtime.providers.registry import PricingConfig, ProviderRegistry
from agent_runtime.security.policy import PolicyEngine
from agent_runtime.telemetry.metrics import METRICS
from agent_runtime.tools.base import Document, ToolContext
from agent_runtime.tools.builtin.arithmetic import ArithmeticTool
from agent_runtime.tools.builtin.document_extract import DocumentExtractTool
from agent_runtime.tools.builtin.http_fetch import HttpFetchTool
from agent_runtime.tools.builtin.incident_fixture import IncidentFixtureTool
from agent_runtime.tools.builtin.json_query import JsonQueryTool
from agent_runtime.tools.builtin.knowledge_search import KnowledgeSearchTool
from agent_runtime.tools.registry import ToolRegistry
from agent_runtime.vocabulary import RUN_MODE_LEVEL_CEILING

logger = get_logger(__name__)


# --------------------------------------------------------------------------- #
# Application state
# --------------------------------------------------------------------------- #


class RuntimeState:
    def __init__(self, settings: RuntimeSettings | None = None) -> None:
        self.bundle = ConfigBundle(settings)
        self.policy = PolicyEngine(self.bundle.policy)
        self.providers = ProviderRegistry(self.bundle)
        self.pricing = PricingConfig(self.bundle.pricing)
        self.tools = self._build_tools()
        self.runner = AgentRunner(self.providers, self.tools, self.pricing)
        self.planner = MissionPlanner(self.bundle, self.providers)
        self.retriever = ContextRetriever()
        self.evaluation = EvaluationEngine(self.runner)

    def _build_tools(self) -> ToolRegistry:
        registry = ToolRegistry(self.policy)
        implementations: dict[str, Any] = {
            "http_fetch": HttpFetchTool(),
            "json_query": JsonQueryTool(),
            "document_extract": DocumentExtractTool(),
            "knowledge_search": KnowledgeSearchTool(),
            "incident_fixture": IncidentFixtureTool(load_fixture=self.bundle.load_fixture),
            "arithmetic": ArithmeticTool(),
        }
        for raw in self.bundle.tool_definitions:
            registry.register_configured(raw, implementations)
        return registry

    def base_context(self, payload: dict[str, Any]) -> ToolContext:
        mode = str(payload.get("mode", "simulation"))
        level = RUN_MODE_LEVEL_CEILING.get(mode, "observe")
        security = dict(self.policy.network)
        security.setdefault(
            "retrieval_min_quality",
            float(self.policy.policy.get("retrieval", {}).get("default_min_quality", 0.0)),
        )
        return ToolContext(
            run_id=payload.get("run_id", "") or make_id("workflowRun"),
            agent_id=payload.get("agent_id", "") or make_id("agent"),
            organization_id=payload.get("organization_id", ""),
            workspace_id=payload.get("workspace_id", ""),
            correlation_id=payload.get("correlation_id", ""),
            execution_level=level,
            documents=[Document(**d) for d in payload.get("documents", [])],
            security=security,
            metadata=dict(payload.get("metadata", {})),
        )


# --------------------------------------------------------------------------- #
# Request/response models
# --------------------------------------------------------------------------- #


class DocumentInput(CamelModel):
    id: str = ""
    organization_id: str
    title: str = ""
    text: str
    quality: float = 1.0
    created_at: str = ""
    source: str = ""
    workspace_ids: list[str] = Field(default_factory=list)
    key: str = ""


class PlanRequest(CamelModel):
    mission: MissionSpecInput


class AgentRunRequest(CamelModel):
    organization_id: str = Field(pattern=r"^org_[0-9A-HJKMNP-TV-Z]{26}$")
    workspace_id: str = Field(pattern=r"^wsp_[0-9A-HJKMNP-TV-Z]{26}$")
    agent_id: str = ""
    mode: str = "simulation"
    config: dict[str, Any]
    objective: str = Field(min_length=12, max_length=4000)
    inputs: dict[str, Any] = Field(default_factory=dict)
    documents: list[DocumentInput] = Field(default_factory=list)
    corpus: str | None = None
    scenario: str = ""


class ToolInvokeRequest(CamelModel):
    organization_id: str
    workspace_id: str = ""
    mode: str = "simulation"
    tool_id: str
    input: dict[str, Any] = Field(default_factory=dict)
    allowed_tool_ids: list[str] = Field(default_factory=list)
    documents: list[DocumentInput] = Field(default_factory=list)
    corpus: str | None = None
    scenario: str = ""


class ContextRetrieveRequest(CamelModel):
    organization_id: str
    workspace_id: str = ""
    query: str = Field(min_length=1)
    documents: list[DocumentInput] = Field(default_factory=list)
    corpus: str | None = None
    max_chunks: int = Field(default=6, ge=1, le=200)
    min_quality: float = Field(default=0.0, ge=0, le=1)
    max_age_days: int | None = Field(default=None, ge=1)


class EvaluateRequest(CamelModel):
    organization_id: str
    workspace_id: str = ""
    mode: str = "simulation"
    suite: SuiteInput
    candidates: list[CandidateInput] = Field(min_length=1, max_length=20)
    documents: list[DocumentInput] = Field(default_factory=list)
    corpus: str | None = None


class ProviderTestRequest(CamelModel):
    provider: str


# --------------------------------------------------------------------------- #
# App factory
# --------------------------------------------------------------------------- #


def create_app(settings: RuntimeSettings | None = None) -> FastAPI:
    configure_logging(settings.log_level if settings else "info")
    state = RuntimeState(settings)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        logger.info("runtime.started", version=__version__, providers=state.providers.provider_names())
        yield

    app = FastAPI(title="WEFT Agent Runtime", version=__version__, lifespan=lifespan)
    app.state.runtime = state

    # -- middleware: correlation id + metrics ---------------------------------

    @app.middleware("http")
    async def correlation_middleware(request: Request, call_next):
        correlation_id = request.headers.get("x-correlation-id") or make_id("request")
        request.state.correlation_id = correlation_id
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            METRICS.increment("weft_http_requests_total", {"path": request.url.path})
            METRICS.observe("weft_http_latency_ms", (time.perf_counter() - started) * 1000,
                            {"path": request.url.path})
        response.headers["x-correlation-id"] = correlation_id
        return response

    # -- error handling ---------------------------------------------------------

    def failure(exc: WeftError, correlation_id: str) -> JSONResponse:
        payload = exc.to_payload(correlation_id)
        if payload.get("details"):
            from agent_runtime.security.redaction import redact_mapping

            payload["details"] = redact_mapping(payload["details"])
        return JSONResponse(status_code=http_status_for(exc.code), content={"error": payload})

    @app.exception_handler(WeftError)
    async def weft_error_handler(request: Request, exc: WeftError):
        return failure(exc, getattr(request.state, "correlation_id", "req_unknown"))

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, exc: RequestValidationError):
        err = DataValidationError(
            "request failed schema validation",
            code=DATA_VALIDATION_FAILED,
            details={"errors": [f"{'.'.join(str(loc) for loc in e.get('loc', []))}: {e.get('msg', '')}" for e in exc.errors()][:10]},
        )
        return failure(err, getattr(request.state, "correlation_id", "req_unknown"))

    # -- routes -----------------------------------------------------------------

    @app.get("/health")
    async def health() -> dict[str, Any]:
        return {
            "data": {
                "status": "ok",
                "version": __version__,
                "providers": {name: state.providers.is_configured(name) for name in state.providers.provider_names()},
                "tools": sorted(state.tools.definitions),
            }
        }

    @app.get("/metrics", response_class=PlainTextResponse)
    async def metrics() -> str:
        return METRICS.render()

    @app.get("/v1/models")
    async def list_models(request: Request) -> dict[str, Any]:
        return {"data": {"providers": state.providers.list_models()}, "correlationId": request.state.correlation_id}

    @app.post("/v1/plan")
    async def plan(request: Request, body: PlanRequest) -> dict[str, Any]:
        proposal = await state.planner.plan(body.mission)
        return {
            "data": proposal.model_dump(by_alias=True),
            "correlationId": request.state.correlation_id,
        }

    @app.post("/v1/agents/{agent_id}/run")
    async def run_agent(agent_id: str, request: Request, body: AgentRunRequest) -> dict[str, Any]:
        try:
            config = AgentRunConfig(**body.config)
        except Exception as exc:  # pydantic ValidationError -> platform envelope
            raise DataValidationError(
                "agent config failed schema validation", details={"errors": [str(exc)][:5]}
            ) from exc
        documents = _resolve_documents(body.corpus, body.documents, state, body.organization_id)
        ctx = state.base_context(
            {
                "run_id": make_id("workflowRun"),
                "agent_id": agent_id if agent_id.startswith("agt_") else body.agent_id or make_id("agent"),
                "organization_id": body.organization_id,
                "workspace_id": body.workspace_id,
                "correlation_id": request.state.correlation_id,
                "mode": body.mode,
                "documents": [d.__dict__ for d in documents],
                "metadata": {},
            }
        )
        result = await state.runner.run(config, body.objective, body.inputs, ctx, documents=documents,
                                        scenario=body.scenario)
        return {"data": result.to_dict(), "correlationId": request.state.correlation_id}

    @app.post("/v1/tools/invoke")
    async def invoke_tool(request: Request, body: ToolInvokeRequest) -> dict[str, Any]:
        documents = _resolve_documents(body.corpus, body.documents, state, body.organization_id)
        ctx = state.base_context(
            {
                "organization_id": body.organization_id,
                "workspace_id": body.workspace_id,
                "correlation_id": request.state.correlation_id,
                "mode": body.mode,
                "documents": [d.__dict__ if isinstance(d, Document) else d for d in documents],
                "metadata": {"weft_scenario": body.scenario} if body.scenario else {},
            }
        )
        ctx.allowed_tool_ids = body.allowed_tool_ids
        result = await state.tools.invoke(body.tool_id, body.input, ctx)
        return {"data": result.to_dict(), "correlationId": request.state.correlation_id}

    @app.post("/v1/evaluate")
    async def evaluate(request: Request, body: EvaluateRequest) -> dict[str, Any]:
        documents = _resolve_documents(body.corpus, body.documents, state, body.organization_id)
        base_ctx = state.base_context(
            {
                "organization_id": body.organization_id,
                "workspace_id": body.workspace_id,
                "correlation_id": request.state.correlation_id,
                "mode": body.mode,
            }
        )
        run = await state.evaluation.run_suite(
            body.suite, body.candidates, organization_id=body.organization_id,
            workspace_id=body.workspace_id, base_ctx=base_ctx, documents=documents,
        )
        return {
            "data": {"run": run.to_dict(), "comparison": comparison_table(run), "csv": export_csv(run)},
            "correlationId": request.state.correlation_id,
        }

    @app.post("/v1/context/retrieve")
    async def context_retrieve(request: Request, body: ContextRetrieveRequest) -> dict[str, Any]:
        documents = _resolve_documents(body.corpus, body.documents, state, body.organization_id)
        scope = RetrievalScope(
            organization_id=body.organization_id,
            workspace_id=body.workspace_id,
            min_quality=body.min_quality,
            max_age_days=float(body.max_age_days) if body.max_age_days else None,
        )
        hits = state.retriever.retrieve(
            query=body.query, documents=documents, scope=scope, max_chunks=body.max_chunks
        )
        return {
            "data": {
                "chunks": [
                    {
                        "documentId": hit.chunk.document_id,
                        "chunkIndex": hit.chunk.index,
                        "title": hit.chunk.title,
                        "text": hit.chunk.text,
                        "score": round(hit.score, 4),
                        "organizationId": hit.chunk.organization_id,
                    }
                    for hit in hits
                ]
            },
            "correlationId": request.state.correlation_id,
        }

    @app.post("/v1/providers/test")
    async def providers_test(request: Request, body: ProviderTestRequest) -> dict[str, Any]:
        entry = state.providers.entry(body.provider)
        configured = state.providers.is_configured(body.provider)
        # Presence only — the secret value itself is never read into a response.
        result: dict[str, Any] = {
            "provider": body.provider,
            "adapter": entry.adapter,
            "configured": configured,
            "authEnv": entry.auth_env,
            "modelsDeclared": entry.model_ids(),
        }
        if body.provider == "simulation":
            result["ok"] = True
            result["tested"] = True
        elif configured:
            # No implicit network call: a real connectivity probe must opt in.
            result["ok"] = False
            result["tested"] = False
            result["reason"] = "connectivity probe requires an explicit opt-in and is not run implicitly"
        else:
            result["ok"] = False
            result["tested"] = False
            result["reason"] = f"credential missing in environment variable {entry.auth_env}"
        return {"data": result, "correlationId": request.state.correlation_id}

    return app


def _resolve_documents(
    corpus: str | None, documents: list[DocumentInput], state: RuntimeState, organization_id: str
) -> list[Document]:
    resolved: list[Document] = []
    for item in documents:
        data = item.model_dump()
        if not data.get("id"):
            data["id"] = make_id("contextDocument", seed=f"inline|{data.get('title', '')}|{data.get('text', '')[:64]}")
        resolved.append(Document(**data))
    if corpus:
        fixture = state.bundle.load_fixture(corpus)
        for raw in fixture.get("documents", []):
            resolved.append(
                Document(
                    id=str(raw.get("id") or make_id("contextDocument", seed=f"{corpus}|{raw.get('key', raw.get('title', ''))}")),
                    organization_id=str(raw.get("organization_id", organization_id)),
                    title=str(raw.get("title", "")),
                    text=str(raw.get("text", "")),
                    quality=float(raw.get("quality", 1.0)),
                    created_at=str(raw.get("created_at", "")),
                    source=str(raw.get("source", corpus)),
                    key=str(raw.get("key", "")),
                )
            )
    return resolved


app = create_app()


def main() -> None:  # pragma: no cover
    import uvicorn

    settings = RuntimeSettings()
    uvicorn.run("agent_runtime.main:app", host=settings.host, port=settings.port, log_level=settings.log_level)


if __name__ == "__main__":  # pragma: no cover
    main()
