/**
 * Executes one tool call through the full gate pipeline:
 *
 *   resolve → authorize → input schema → sandbox scan → approval →
 *   timeout-bound handler → redaction → output schema → audit
 *
 * Nothing in this module grants permissions; it only enforces the grant it is
 * given. Approval is bound to an operation fingerprint by the caller.
 */

import { isHostAllowed, redactOutput, scanForForbiddenInput, type EgressPolicy } from './sandbox.ts';
import { ToolExecutionError } from './errors.ts';
import { ToolRegistry, type ToolDefinition, type ToolPermission } from './registry.ts';

export type ToolHandler = (input: Record<string, unknown>, context: ToolExecutionContext) => Promise<unknown>;

export interface ToolExecutionContext {
  organizationId: string;
  runId: string;
  agentId: string;
  nodeId: string;
  egress?: Partial<EgressPolicy>;
  signal?: AbortSignal;
}

export interface ToolExecutionRequest {
  toolId: string;
  versionId?: string;
  input: Record<string, unknown>;
  permission: ToolPermission;
  /** Fingerprint-bound approval granted by a human reviewer. */
  approved?: boolean;
  approvalFingerprint?: string;
  operationFingerprint?: string;
}

export interface ToolExecutionResult {
  state: 'completed' | 'waiting_for_approval' | 'failed';
  output?: unknown;
  toolId: string;
  versionId: string;
  durationMs: number;
  error?: { code: string; message: string; details?: Record<string, unknown> };
}

export interface AuditSink {
  record(entry: {
    organizationId: string;
    runId: string;
    toolId: string;
    state: string;
    durationMs: number;
    approved: boolean;
    correlationId?: string;
  }): Promise<void>;
}

function fingerprint(input: Record<string, unknown>): string {
  // Deterministic, dependency-free serialization for approval binding.
  const stable = (value: unknown): string => {
    if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
    if (value && typeof value === 'object') {
      return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${key}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`;
    }
    return JSON.stringify(value) ?? 'null';
  };
  let hash = 2166136261;
  for (const character of stable(input)) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `op_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export class ToolExecutor {
  readonly registry: ToolRegistry;
  private readonly handlers = new Map<string, ToolHandler>();
  private readonly audit: AuditSink;

  constructor(registry: ToolRegistry, audit: AuditSink = { record: async () => undefined }) {
    this.registry = registry;
    this.audit = audit;
  }

  registerHandler(toolId: string, handler: ToolHandler): void {
    this.handlers.set(toolId, handler);
  }

  fingerprintOf(input: Record<string, unknown>): string {
    return fingerprint(input);
  }

  async execute(request: ToolExecutionRequest, context: ToolExecutionContext): Promise<ToolExecutionResult> {
    const started = Date.now();
    const definition: ToolDefinition = this.registry.resolve(request.toolId, request.versionId);
    let approved = request.approved === true;

    const finish = async (
      state: ToolExecutionResult['state'],
      output?: unknown,
      error?: ToolExecutionResult['error'],
    ): Promise<ToolExecutionResult> => {
      await this.audit.record({
        organizationId: context.organizationId,
        runId: context.runId,
        toolId: definition.id,
        state,
        durationMs: Date.now() - started,
        approved,
      });
      return {
        state,
        ...(output === undefined ? {} : { output }),
        toolId: definition.id,
        versionId: definition.versionId,
        durationMs: Date.now() - started,
        ...(error ? { error } : {}),
      };
    };

    try {
      this.registry.authorize(definition, request.permission);
      const input = this.registry.validateInput(definition, request.input);
      const forbidden = scanForForbiddenInput(input);
      if (forbidden) throw new ToolExecutionError('WEFT-POLICY-001', forbidden);

      const url = typeof input.url === 'string' ? input.url : undefined;
      if (url && !isHostAllowed(url, { allowedHosts: context.egress?.allowedHosts ?? [] } as EgressPolicy)) {
        throw new ToolExecutionError('WEFT-POLICY-001', `Egress to ${new URL(url).hostname} is not allow-listed`);
      }

      const operationFingerprint = request.operationFingerprint ?? fingerprint(input);
      const requiresApproval =
        definition.risk === 'medium' || definition.risk === 'high' || definition.risk === 'critical' ||
        definition.requiredExecutionLevel === 'review' || definition.requiredExecutionLevel === 'execute';
      if (requiresApproval) {
        if (request.approvalFingerprint && request.approvalFingerprint !== operationFingerprint) {
          throw new ToolExecutionError(
            'WEFT-POLICY-001',
            'Approval fingerprint does not match the submitted operation',
          );
        }
        if (!approved) return finish('waiting_for_approval');
      }

      const handler = this.handlers.get(definition.id);
      if (!handler) throw new ToolExecutionError('WEFT-TOOL-001', `No handler registered for ${definition.id}`);

      const timeoutMs = Math.min(context.egress?.maxDurationMs ?? Infinity, definition.timeoutMs);
      const output = await withTimeout(handler(input, context), timeoutMs, definition.id);
      const safeOutput = redactOutput(typeof output === 'string' ? output : JSON.stringify(output));
      const parsed = typeof output === 'string' ? safeOutput : (() => {
        try {
          return JSON.parse(safeOutput) as unknown;
        } catch {
          return safeOutput;
        }
      })();
      const validated = this.registry.validateOutput(definition, parsed);
      return finish('completed', validated);
    } catch (error) {
      const failure =
        error instanceof ToolExecutionError
          ? error
          : new ToolExecutionError('WEFT-TOOL-001', error instanceof Error ? error.message : String(error), {
              retryable: true,
            });
      return finish('failed', undefined, {
        code: failure.code,
        message: failure.message,
        ...(failure.details ? { details: failure.details } : {}),
      });
    }
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, toolId: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new ToolExecutionError('WEFT-TOOL-001', `Tool ${toolId} timed out after ${timeoutMs}ms`, { retryable: true })),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
