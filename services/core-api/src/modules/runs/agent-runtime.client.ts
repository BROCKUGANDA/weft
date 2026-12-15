import type { ActivityOutput, RunContext } from '@weft/workflow-engine';
import { WeftException, describeThrown } from '../../common/weft-error';
import { logger } from '../../common/logger';

export interface RunAgentInput {
  agentId: string;
  agentVersionId?: string;
  /** Agent version config (shared-types AgentConfig), loaded by the adapter. */
  config: unknown;
  objective?: string;
  input: unknown;
  context: RunContext;
  approvalFingerprint?: string;
  signal?: AbortSignal;
}

interface PythonAgentRunResponse {
  data?: {
    output?: unknown;
    costUsd?: number;
    usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
    runId?: string;
    state?: string;
  };
  error?: { code?: string; message?: string };
}

/** Structural view over the Python agent runtime HTTP surface. */
export interface AgentRuntimePort {
  runAgent(input: RunAgentInput): Promise<ActivityOutput>;
  invokeTool(input: {
    toolId: string;
    toolInput: Record<string, unknown>;
    context: RunContext;
    allowedToolIds: string[];
    approvalFingerprint?: string;
    signal?: AbortSignal;
  }): Promise<{ output: unknown; error?: { code: string; message: string; retryable: boolean } }>;
  listTools(signal?: AbortSignal): Promise<Array<{
    id: string;
    version: string;
    description: string;
    inputSchema: Record<string, unknown>;
    outputSchema: Record<string, unknown>;
    requiredExecutionLevel: 'observe' | 'prepare' | 'review' | 'execute';
    risk: 'none' | 'low' | 'medium' | 'high' | 'critical';
    timeoutMs: number;
    provider: string;
  }>>;
}

/**
 * HTTP client for the Python agent runtime. This is the ONLY path from
 * core-api to model/tool execution in the runtime: simulation runs still go
 * through the same HTTP surface (the runtime labels simulation fixtures).
 * When `AGENT_RUNTIME_URL` is unset the client fails loudly with
 * `WEFT-PLATFORM-001` — there is no silent in-process fake.
 */
export class AgentRuntimeHttpClient implements AgentRuntimePort {
  constructor(
    private readonly baseUrl: string | undefined = process.env.AGENT_RUNTIME_URL,
    private readonly serviceToken: string | undefined = process.env.WEFT_AGENT_RUNTIME_SERVICE_TOKEN,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message: 'agent runtime not configured',
        retryable: true,
        recovery: 'Set AGENT_RUNTIME_URL (and WEFT_AGENT_RUNTIME_SERVICE_TOKEN) to the agent-runtime service',
      });
    }
    return this.baseUrl.replace(/\/$/, '');
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    return {
      'content-type': 'application/json',
      ...(this.serviceToken ? { authorization: `Bearer ${this.serviceToken}` } : {}),
      ...(extra ?? {}),
    };
  }

  private async requestJson(
    path: string,
    init: {
      method: string;
      body?: unknown;
      signal?: AbortSignal;
      timeoutMs?: number;
      approvalFingerprint?: string;
    },
  ): Promise<unknown> {
    const base = this.requireBaseUrl();
    const timeoutSignal = AbortSignal.timeout(init.timeoutMs ?? 120_000);
    const signal = init.signal
      ? AbortSignal.any([init.signal, timeoutSignal])
      : timeoutSignal;
    let response: Response;
    try {
      response = await this.fetchFn(`${base}${path}`, {
        method: init.method,
        headers: this.headers(
          init.approvalFingerprint
            ? { 'X-WEFT-Approval-Fingerprint': init.approvalFingerprint }
            : undefined,
        ),
        body: init.body === undefined ? undefined : JSON.stringify(init.body),
        signal,
      });
    } catch (error) {
      if (init.signal?.aborted) throw error;
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message: `agent runtime unreachable: ${error instanceof Error ? error.message : String(error)}`,
        retryable: true,
      });
    }
    const payload = (await response.json().catch(() => ({}))) as PythonAgentRunResponse & Record<string, unknown>;
    if (!response.ok) {
      const envelope = payload.error;
      const code = envelope?.code;
      const message = envelope?.message ?? `agent runtime request failed with HTTP ${response.status}`;
      if (code) {
        throw new WeftException({
          code: code as never,
          message,
          retryable: response.status >= 500,
        });
      }
      throw new WeftException({
        code: 'WEFT-PLATFORM-001',
        message,
        retryable: response.status >= 500,
      });
    }
    return payload;
  }

  async runAgent(input: RunAgentInput): Promise<ActivityOutput> {
    const { context } = input;
    const body = await this.buildAgentRunBody(input);
    const payload = (await this.requestJson(`/v1/agents/${encodeURIComponent(input.agentId)}/run`, {
      method: 'POST',
      body,
      signal: input.signal,
      approvalFingerprint: input.approvalFingerprint,
    })) as PythonAgentRunResponse;
    const data = payload.data;
    if (!data) {
      throw new WeftException({
        code: 'WEFT-MODEL-003',
        message: 'agent runtime returned no data envelope',
      });
    }
    const tokens =
      (data.usage?.promptTokens ?? 0) + (data.usage?.completionTokens ?? 0) || data.usage?.totalTokens || 0;
    return {
      output: data.output ?? null,
      costUsd: data.costUsd ?? 0,
      tokens,
    };
  }

  /** Builds the Python AgentRunRequest body; config is loaded by the adapter. */
  private async buildAgentRunBody(input: RunAgentInput): Promise<Record<string, unknown>> {
    const { context } = input;
    const raw = input.input;
    const record = raw !== null && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : { value: raw };
    const objective =
      input.objective && input.objective.length >= 12
        ? input.objective
        : typeof record.objective === 'string' && record.objective.length >= 12
          ? record.objective
          : typeof record.input === 'string' && record.input.length >= 12
            ? record.input
            : `Execute workflow node ${context.runId} constituent agent step`;
    return {
      organizationId: context.organizationId,
      workspaceId: context.workspaceId,
      agentId: input.agentId,
      mode: context.mode,
      objective,
      inputs: record,
      ...(typeof record.scenario === 'string' ? { scenario: record.scenario } : {}),
      config: input.config,
    };
  }

  async invokeTool(input: {
    toolId: string;
    toolInput: Record<string, unknown>;
    context: RunContext;
    allowedToolIds: string[];
    approvalFingerprint?: string;
    signal?: AbortSignal;
  }): Promise<{ output: unknown; error?: { code: string; message: string; retryable: boolean } }> {
    const payload = (await this.requestJson('/v1/tools/invoke', {
      method: 'POST',
      body: {
        organizationId: input.context.organizationId,
        workspaceId: input.context.workspaceId,
        mode: input.context.mode,
        toolId: input.toolId,
        input: input.toolInput,
        allowedToolIds: input.allowedToolIds,
      },
      signal: input.signal,
      approvalFingerprint: input.approvalFingerprint,
    })) as { data?: { output?: unknown; ok?: boolean; error?: { code?: string; message?: string } } };
    const data = payload.data;
    if (!data) {
      return { output: undefined, error: { code: 'WEFT-TOOL-003', message: 'agent runtime returned no tool result', retryable: true } };
    }
    if (data.error) {
      return {
        output: undefined,
        error: {
          code: data.error.code ?? 'WEFT-TOOL-003',
          message: data.error.message ?? 'tool execution failed',
          retryable: true,
        },
      };
    }
    return { output: data.output };
  }

  async listTools(signal?: AbortSignal) {
    const payload = (await this.requestJson('/v1/tools', { method: 'GET', signal })) as {
      data?: { tools?: Array<Record<string, unknown>> };
    };
    return (payload.data?.tools ?? []) as Array<{
      id: string;
      version: string;
      description: string;
      inputSchema: Record<string, unknown>;
      outputSchema: Record<string, unknown>;
      requiredExecutionLevel: 'observe' | 'prepare' | 'review' | 'execute';
      risk: 'none' | 'low' | 'medium' | 'high' | 'critical';
      timeoutMs: number;
      provider: string;
    }>;
  }
}

/** Maps an arbitrary client failure to a canonical ActivityOutput error. */
export function toActivityError(error: unknown): { code: string; message: string; retryable: boolean } {
  const described = describeThrown(error);
  logger.warn({ event: 'agent_runtime_call_failed', code: described.code }, described.message);
  return {
    code: described.code,
    message: described.message,
    retryable: described.status >= 500,
  };
}
