/**
 * Typed tool registry.
 *
 * Every tool declares JSON schemas, a risk classification and a required
 * execution level. The registry never executes a tool; it resolves and
 * validates definitions for the executor.
 */

import { ToolExecutionError } from './errors.ts';

/** Minimal JSON Schema validation for the tool-schema subset WEFT uses. */
function validateJsonSchema(value: unknown, schema: Record<string, unknown>, path = '$'): string[] {
  const errors: string[] = [];
  const type = schema.type as string | undefined;
  const matches =
    type === 'object'
      ? typeof value === 'object' && value !== null && !Array.isArray(value)
      : type === 'array'
        ? Array.isArray(value)
        : type === 'string'
          ? typeof value === 'string'
          : type === 'number' || type === 'integer'
            ? typeof value === 'number' && (type !== 'integer' || Number.isInteger(value))
            : type === 'boolean'
              ? typeof value === 'boolean'
              : type === 'null'
                ? value === null
                : true;
  if (!matches) return [`${path}: expected ${type}`];

  if (Array.isArray(schema.enum) && !schema.enum.includes(value as never)) {
    errors.push(`${path}: value is not in the allowed enum`);
  }
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of required) {
      if (!(key in record)) errors.push(`${path}.${key}: required`);
    }
    const properties = (schema.properties ?? {}) as Record<string, Record<string, unknown>>;
    for (const [key, childSchema] of Object.entries(properties)) {
      if (key in record) errors.push(...validateJsonSchema(record[key], childSchema, `${path}.${key}`));
    }
  }
  if (Array.isArray(value) && schema.items && typeof schema.items === 'object') {
    value.forEach((item, index) =>
      errors.push(...validateJsonSchema(item, schema.items as Record<string, unknown>, `${path}[${index}]`)),
    );
  }
  return errors;
}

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
      throw new ToolExecutionError('WEFT-GRAPH-001', `Tool version ${versionId} is not registered`, {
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
    if (!definition.inputSchema || Object.keys(definition.inputSchema).length === 0) {
      if (typeof input !== 'object' || input === null) {
        throw new ToolExecutionError('WEFT-DATA-001', 'Tool input must be an object');
      }
      return input as Record<string, unknown>;
    }
    const issues = validateJsonSchema(input, definition.inputSchema);
    if (issues.length) {
      throw new ToolExecutionError('WEFT-DATA-001', 'Tool input does not match its schema', { details: { issues } });
    }
    return input as Record<string, unknown>;
  }

  validateOutput(definition: ToolDefinition, output: unknown): unknown {
    if (!definition.outputSchema || Object.keys(definition.outputSchema).length === 0) return output;
    const issues = validateJsonSchema(output, definition.outputSchema);
    if (issues.length) {
      throw new ToolExecutionError('WEFT-MODEL-002', 'Tool output does not match its schema', { details: { issues } });
    }
    return output;
  }
}
