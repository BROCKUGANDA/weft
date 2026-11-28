/**
 * Deterministic, dependency-free expression evaluation and payload transforms.
 *
 * Workflow conditions are evaluated by a tiny parser — never by the model and
 * never by `eval`. Grammar: numbers, 'strings', true/false, dot-path
 * identifiers, comparisons (== != > < >= <=), logic (&& || !), parentheses.
 */

import type { WorkflowEdge } from '@weft/shared-types';

type Token =
  | { kind: 'number'; value: number }
  | { kind: 'boolean'; value: boolean }
  | { kind: 'string'; value: string }
  | { kind: 'identifier'; value: string }
  | { kind: 'operator'; value: string }
  | { kind: 'lparen' }
  | { kind: 'rparen' };

const OPERATORS = ['==', '!=', '>=', '<=', '>', '<', '&&', '||', '!'];

function tokenize(expression: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < expression.length) {
    const character = expression[index]!;
    if (/\s/.test(character)) {
      index += 1;
      continue;
    }
    if (character === '(') {
      tokens.push({ kind: 'lparen' });
      index += 1;
      continue;
    }
    if (character === ')') {
      tokens.push({ kind: 'rparen' });
      index += 1;
      continue;
    }
    if (character === "'" || character === '"') {
      const end = expression.indexOf(character, index + 1);
      if (end === -1) throw new Error(`Unterminated string in expression: ${expression}`);
      tokens.push({ kind: 'string', value: expression.slice(index + 1, end) });
      index = end + 1;
      continue;
    }
    if (/[0-9]/.test(character) || (character === '.' && /[0-9]/.test(expression[index + 1] ?? ''))) {
      let end = index;
      while (end < expression.length && /[0-9.]/.test(expression[end]!)) end += 1;
      tokens.push({ kind: 'number', value: Number(expression.slice(index, end)) });
      index = end;
      continue;
    }
    if (/[A-Za-z_$]/.test(character)) {
      let end = index;
      while (end < expression.length && /[A-Za-z0-9_$.]/.test(expression[end]!)) end += 1;
      const word = expression.slice(index, end);
      if (word === 'true' || word === 'false') {
        tokens.push({ kind: 'boolean', value: word === 'true' });
      } else {
        tokens.push({ kind: 'identifier', value: word });
      }
      index = end;
      continue;
    }
    const operator = OPERATORS.find((candidate) => expression.startsWith(candidate, index));
    if (operator) {
      tokens.push({ kind: 'operator', value: operator });
      index += operator.length;
      continue;
    }
    throw new Error(`Unexpected character '${character}' in expression: ${expression}`);
  }
  return tokens;
}

export interface ExpressionScope {
  /** Variable map, e.g. `{ inputs: runInputs, wfn_x: nodeOutput }`. */
  variables: Record<string, unknown>;
}

class Parser {
  private readonly tokens: Token[];
  private readonly scope: ExpressionScope;
  private position = 0;

  constructor(tokens: Token[], scope: ExpressionScope) {
    this.tokens = tokens;
    this.scope = scope;
  }

  parseExpression(): unknown {
    return this.parseOr();
  }

  private peek(): Token | undefined {
    return this.tokens[this.position];
  }

  private consume(): Token {
    const token = this.tokens[this.position];
    if (!token) throw new Error('Unexpected end of expression');
    this.position += 1;
    return token;
  }

  private expectOperator(value: string): boolean {
    const token = this.peek();
    if (token && token.kind === 'operator' && token.value === value) {
      this.position += 1;
      return true;
    }
    return false;
  }

  private parseOr(): unknown {
    let left = this.parseAnd();
    while (this.expectOperator('||')) {
      const right = this.parseAnd();
      left = truthy(left) || truthy(right);
    }
    return left;
  }

  private parseAnd(): unknown {
    let left = this.parseComparison();
    while (this.expectOperator('&&')) {
      const right = this.parseComparison();
      left = truthy(left) && truthy(right);
    }
    return left;
  }

  private parseComparison(): unknown {
    const left = this.parseUnary();
    for (const operator of ['==', '!=', '>=', '<=', '>', '<'] as const) {
      if (this.expectOperator(operator)) {
        const right = this.parseUnary();
        return compare(operator, left, right);
      }
    }
    return left;
  }

  private parseUnary(): unknown {
    if (this.expectOperator('!')) {
      return !truthy(this.parseUnary());
    }
    return this.parsePrimary();
  }

  private parsePrimary(): unknown {
    const token = this.consume();
    if (token.kind === 'number') return token.value;
    if (token.kind === 'boolean') return token.value;
    if (token.kind === 'string') return token.value;
    if (token.kind === 'identifier') return resolvePath(token.value, this.scope.variables);
    if (token.kind === 'lparen') {
      const value = this.parseOr();
      const closing = this.consume();
      if (closing.kind !== 'rparen') throw new Error('Expected closing parenthesis');
      return value;
    }
    throw new Error(`Unexpected token: ${JSON.stringify(token)}`);
  }
}

function truthy(value: unknown): boolean {
  return typeof value === 'number' ? value !== 0 : Boolean(value);
}

function compare(operator: string, left: unknown, right: unknown): boolean {
  switch (operator) {
    case '==':
      return left === right;
    case '!=':
      return left !== right;
    case '>':
      return Number(left) > Number(right);
    case '<':
      return Number(left) < Number(right);
    case '>=':
      return Number(left) >= Number(right);
    case '<=':
      return Number(left) <= Number(right);
    default:
      throw new Error(`Unknown comparison operator: ${operator}`);
  }
}

/** Dot-path lookup against the variable scope; unknown paths resolve to undefined. */
export function resolvePath(path: string, variables: Record<string, unknown>): unknown {
  const segments = path.split('.');
  let current: unknown = variables;
  for (const segment of segments) {
    if (current === null || current === undefined) return undefined;
    if (typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}

export function evaluateExpression(expression: string, scope: ExpressionScope): unknown {
  const parser = new Parser(tokenize(expression), scope);
  return parser.parseExpression();
}

export function evaluateCondition(
  expression: string,
  variables: Record<string, unknown>,
): boolean {
  return truthy(evaluateExpression(expression, { variables }));
}

// ---------------------------------------------------------------------------
// Payload transforms
// ---------------------------------------------------------------------------

export function applyEdgeTransform(
  edge: WorkflowEdge | undefined,
  value: unknown,
): unknown {
  if (!edge?.transform) return value;
  const { type, expression, mapping } = edge.transform;
  if (type === 'json_path' && expression) {
    return resolvePath(expression, { value });
  }
  if (type === 'template' && expression) {
    return expression.replace(/\$\{([^}]+)\}/g, (_match, path: string) => {
      const resolved = resolvePath(path.trim(), { value });
      return resolved === undefined || resolved === null ? '' : String(resolved);
    });
  }
  if (type === 'map' && mapping) {
    const result: Record<string, unknown> = {};
    for (const [targetKey, sourcePath] of Object.entries(mapping)) {
      result[targetKey] = resolvePath(sourcePath, { value });
    }
    return result;
  }
  return value;
}

/** Applies a transform node's own configuration (mapping/template/json_path/code-less). */
export function applyTransformNode(
  transformType: 'template' | 'json_path' | 'code' | 'map',
  expression: string | undefined,
  mapping: Record<string, string> | undefined,
  value: unknown,
): unknown {
  if (transformType === 'json_path' && expression) {
    return resolvePath(expression, { value });
  }
  if (transformType === 'template' && expression) {
    return expression.replace(/\$\{([^}]+)\}/g, (_match, path: string) => {
      const resolved = resolvePath(path.trim(), { value });
      return resolved === undefined || resolved === null ? '' : String(resolved);
    });
  }
  if (transformType === 'map' && mapping) {
    const result: Record<string, unknown> = {};
    for (const [targetKey, sourcePath] of Object.entries(mapping)) {
      result[targetKey] = resolvePath(sourcePath, { value });
    }
    return result;
  }
  if (transformType === 'code') {
    throw new Error(
      'WEFT-TOOL-001: transform node kind "code" requires the connector runtime sandbox; not executable in the orchestration layer',
    );
  }
  return value;
}
