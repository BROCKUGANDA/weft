/**
 * Typed tool registry.
 *
 * Every tool declares JSON schemas, a risk classification and a required
 * execution level. The registry never executes a tool; it resolves and
 * validates definitions for the executor.
 */

import Ajv, { type ValidateFunction } from 'ajv';
import { ToolExecutionError } from './errors.js';

/** Shared Ajv instance (v6, matching the lockfile's ajv major). */
const ajv = new Ajv({ allErrors: true });

export interface ToolDefinition {
  id: string;
  versionId: string;
  description: string;
  inputSchema: Record<string, unknown>;
  outputSchema: Record<string, unknown>;
  requiredExecutionLevel: 'observe' | 'prepare' | 'review' | 'execute';
  risk: 'none' | 'low' | 'medium' | 'high' | 'critical';
  timeoutMs: number;
  provider: string;
  connectorId?: string;
}

export interface ToolPermission {
  organizationId: string;
  allowedToolIds: string[];
  maxExecutionLevel: 'observe' | 'prepare' | 'review' | 'execute';
  hasCredential: boolean;
}

const LEVEL_RANK = { observe: 0, prepare: 1, review: 2, execute: 3 } as const;

export class ToolRegistry {
  private readonly tools = new Map<string, ToolDefinition>();
  private readonly compiled = new Map<string, ValidateFunction>();

  private validatorFor(definition: ToolDefinition, direction: 'input' | 'output'): ValidateFunction | undefined {
    const schema = direction === 'input' ? definition.inputSchema : definition.outputSchema;
    if (!schema || Object.keys(schema).length === 0) return undefined;
    const key = `${definition.id}@${definition.versionId}:${direction}`;
    let validate = this.compiled.get(key);
    if (!validate) {
      validate = ajv.compile(schema);
      this.compiled.set(key, validate);
    }
    return validate;
  }

  private schemaIssues(validate: ValidateFunction, value: unknown): string[] {
    if (validate(value)) return [];
    return (validate.errors ?? []).map((error) => `${error.dataPath || '$'}: ${error.message ?? 'invalid'}`);
  }

  register(definition: ToolDefinition): void {
    this.tools.set(`${definition.id}@${definition.versionId}`, definition);
  }

  resolve(toolId: string, versionId?: string): ToolDefinition {
    const candidates = [...this.tools.values()].filter((tool) => tool.id === toolId);
    if (!candidates.length) {
      throw new ToolExecutionError('WEFT-TOOL-001', `Tool ${toolId} is not registered`);
    }
    const definition = versionId
      ? candidates.find((tool) => tool.versionId === versionId)
      : candidates.at(-1);
    if (!definition) {
      throw new ToolExecutionError('WEFT-GRAPH-003', `Tool version ${versionId} is not registered`, {
        details: { toolId, versionId },
      });
    }
    return definition;
  }

  /** Performs every pre-execution check. Approval is checked by the caller. */
  authorize(definition: ToolDefinition, permission: ToolPermission): void {
    if (!permission.allowedToolIds.includes(definition.id)) {
      throw new ToolExecutionError('WEFT-PERM-001', `Tool ${definition.id} is not allowed for this agent`);
    }
    if (LEVEL_RANK[definition.requiredExecutionLevel] > LEVEL_RANK[permission.maxExecutionLevel]) {
      throw new ToolExecutionError(
        'WEFT-POLICY-001',
        `Tool ${definition.id} requires ${definition.requiredExecutionLevel} but the grant is ${permission.maxExecutionLevel}`,
      );
    }
    if (definition.connectorId && !permission.hasCredential) {
      throw new ToolExecutionError('WEFT-TOOL-002', `Tool ${definition.id} needs connector authorization`);
    }
  }

  validateInput(definition: ToolDefinition, input: unknown): Record<string, unknown> {
    const validate = this.validatorFor(definition, 'input');
    if (!validate) {
      if (typeof input !== 'object' || input === null) {
        throw new ToolExecutionError('WEFT-DATA-001', 'Tool input must be an object');
      }
      return input as Record<string, unknown>;
    }
    const issues = this.schemaIssues(validate, input);
    if (issues.length) {
      throw new ToolExecutionError('WEFT-DATA-001', 'Tool input does not match its schema', { details: { issues } });
    }
    return input as Record<string, unknown>;
  }

  validateOutput(definition: ToolDefinition, output: unknown): unknown {
    const validate = this.validatorFor(definition, 'output');
    if (!validate) return output;
    const issues = this.schemaIssues(validate, output);
    if (issues.length) {
      throw new ToolExecutionError('WEFT-TOOL-003', 'Tool output does not match its schema', { details: { issues } });
    }
    return output;
  }
}
