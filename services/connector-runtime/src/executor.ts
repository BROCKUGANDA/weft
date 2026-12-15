/**
 * Executes one tool call through the full gate pipeline:
 *
 *   resolve → authorize → input schema → sandbox scan → approval →
 *   timeout-bound handler → redaction → output schema → audit
 *
 * Nothing in this module grants permissions; it only enforces the grant it is
 * given. Approval is bound to an operation fingerprint by the caller.
 */

import { fingerprintOperation } from '@weft/shared-types';
import { isHostAllowed, redactOutput, scanForForbiddenInput, type EgressPolicy } from './sandbox.js';
import { ToolExecutionError } from './errors.js';
import { ToolRegistry, type ToolDefinition, type ToolPermission } from './registry.js';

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

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value as Record<string, unknown>).sort().map((key) => `${key}:${stableStringify((value as Record<string, unknown>)[key])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function fingerprint(input: Record<string, unknown>): string {
  // Canonical approval-binding fingerprint (SHA-256 via @weft/shared-types);
  // the former FNV-1a local hash is deleted.
  return fingerprintOperation([stableStringify(input)]);
}

export class ToolExecutor {
  readonly registry: ToolRegistry;
  private readonly handlers = new Map<string, ToolHandler>();
  private readonly audit: AuditSink;

  constructor(registry: ToolRegistry, audit: AuditSink) {
    if (!audit || typeof audit.record !== 'function') {
      throw new Error('ToolExecutor requires an audit sink: tool execution must always be recorded');
    }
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

      const url =
        typeof input.url === 'string'
          ? input.url
          : typeof input.endpoint === 'string'
            ? input.endpoint
            : typeof input.href === 'string'
              ? input.href
              : undefined;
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
      const output = await withTimeout(
        (signal) => handler(input, { ...context, signal }),
        timeoutMs,
        definition.id,
        context.signal,
      );
      if (output === undefined) {
        throw new ToolExecutionError('WEFT-TOOL-003', `Tool ${definition.id} returned undefined output`, {
          retryable: true,
        });
      }
      // String output is redacted as text; structured output goes through a
      // JSON round-trip so secret-shaped strings anywhere inside are redacted
      // without changing the value's shape.
      const parsed =
        typeof output === 'string'
          ? redactOutput(output)
          : (JSON.parse(redactOutput(JSON.stringify(output))) as unknown);
      const validated = this.registry.validateOutput(definition, parsed);
      return finish('completed', validated);
    } catch (error) {
      const failure =
        error instanceof ToolExecutionError
          ? error
          : new ToolExecutionError('WEFT-TOOL-003', error instanceof Error ? error.message : String(error), {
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

async function withTimeout<T>(
  invoke: (signal: AbortSignal) => Promise<T>,
  timeoutMs: number,
  toolId: string,
  parentSignal?: AbortSignal,
): Promise<T> {
  const controller = new AbortController();
  const onParentAbort = () => controller.abort(parentSignal?.reason);
  if (parentSignal) {
    if (parentSignal.aborted) controller.abort(parentSignal.reason);
    else parentSignal.addEventListener('abort', onParentAbort, { once: true });
  }
  let rejectTimedOut: (error: Error) => void = () => undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    rejectTimedOut = reject;
  });
  const timer = setTimeout(() => {
    controller.abort(new Error(`Tool ${toolId} timed out after ${timeoutMs}ms`));
    rejectTimedOut(
      new ToolExecutionError('WEFT-TOOL-003', `Tool ${toolId} timed out after ${timeoutMs}ms`, { retryable: true }),
    );
  }, timeoutMs);
  try {
    return await Promise.race([invoke(controller.signal), timeoutPromise]);
  } finally {
    clearTimeout(timer);
    parentSignal?.removeEventListener('abort', onParentAbort);
  }
}
