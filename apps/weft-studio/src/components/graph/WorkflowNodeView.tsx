'use client';

import { useRef } from 'react';
import { Glyph } from '@/components/glyph/Glyph';
import type { WorkflowNode } from '@weft/shared-types';

const KIND_GLYPH: Partial<Record<WorkflowNode['kind'], string>> = {
  agent: 'agents/research',
  tool: 'systems/tool',
  trigger: 'workflow/trigger',
  input: 'systems/api',
  output: 'systems/file',
  context_source: 'systems/context',
  memory: 'systems/memory',
  transform: 'workflow/transform',
  condition: 'workflow/condition',
  parallel_branch: 'workflow/parallel',
  join: 'workflow/merge',
  verification_gate: 'agents/verification',
  approval_gate: 'governance/approval',
  delay: 'workflow/delay',
  retry: 'workflow/retry',
  exception_handler: 'states/failure',
  end: 'workflow/termination',
};

const NODE_WIDTH = 148;
const NODE_HEIGHT = 52;

export const NODE_DIMENSIONS = { width: NODE_WIDTH, height: NODE_HEIGHT };

export interface WorkflowNodeViewProps {
  node: WorkflowNode;
  selected: boolean;
  connectSource: boolean;
  invalidTarget: boolean;
  onSelect: (nodeId: string) => void;
  onDrag: (nodeId: string, dx: number, dy: number) => void;
  onStartConnect: (nodeId: string, screenX: number, screenY: number) => void;
  onFinishConnect: (nodeId: string) => void;
  hasIssue: boolean;
}

/**
 * One node on the SVG canvas: glyph + name + in/out ports. Dragging moves the
 * node; clicking the out port starts a connection gesture, the in port finishes
 * it (validation happens in the canvas).
 */
export function WorkflowNodeView({
  node,
  selected,
  connectSource,
  invalidTarget,
  onSelect,
  onDrag,
  onStartConnect,
  onFinishConnect,
  hasIssue,
}: WorkflowNodeViewProps) {
  const x = node.position.x;
  const y = node.position.y;
  const dragStateRef = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);

  const strokeWidth = selected ? 2.25 : 1.75;

  return (
    <g
      transform={`translate(${x} ${y})`}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={`${node.kind.replace(/_/g, ' ')} node: ${node.name}`}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(node.id); }
        else if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          if (e.key === 'ArrowRight') onDrag(node.id, 12, 0);
          if (e.key === 'ArrowLeft') onDrag(node.id, -12, 0);
          if (e.key === 'ArrowUp') onDrag(node.id, 0, -12);
          if (e.key === 'ArrowDown') onDrag(node.id, 0, 12);
        }
      }}
      style={{ cursor: 'grab' }}
    >
      <rect
        width={NODE_WIDTH}
        height={NODE_HEIGHT}
        rx={10}
        fill="var(--weft-surface-overlay)"
        stroke={
          selected ? 'var(--weft-selection)' : invalidTarget ? 'var(--weft-critical)' : 'var(--weft-border-strong)'
        }
        strokeWidth={strokeWidth}
      />
      {hasIssue && (
        <circle cx={NODE_WIDTH - 10} cy={10} r={5} fill="var(--weft-warning)">
          <title>Validation issue on this node</title>
        </circle>
      )}
      <g
        onPointerDown={(e) => {
          e.stopPropagation();
          (e.target as Element).setPointerCapture?.(e.pointerId);
          dragStateRef.current = { startX: e.clientX, startY: e.clientY, originX: x, originY: y };
          onSelect(node.id);
        }}
        onPointerMove={(e) => {
          const dragState = dragStateRef.current;
          if (!dragState) return;
          onDrag(node.id, dragState.originX + (e.clientX - dragState.startX), dragState.originY + (e.clientY - dragState.startY));
        }}
        onPointerUp={() => {
          dragStateRef.current = null;
        }}
      >
        <rect width={NODE_WIDTH} height={NODE_HEIGHT} fill="transparent" />
        <foreignObject x={10} y={12} width={28} height={28}>
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-surface-raised text-accent">
            <Glyph name={KIND_GLYPH[node.kind] ?? 'states/dormant'} size={15} />
          </span>
        </foreignObject>
        <text x={46} y={23} fill="var(--weft-text-primary)" fontSize={12} fontWeight={600}>
          {node.name.length > 14 ? `${node.name.slice(0, 13)}…` : node.name}
        </text>
        <text x={46} y={38} fill="var(--weft-text-tertiary)" fontSize={10}>
          {node.kind.replace(/_/g, ' ')}
        </text>
      </g>

      {/* out port */}
      <circle
        cx={NODE_WIDTH}
        cy={NODE_HEIGHT / 2}
        r={6}
        fill={connectSource ? 'var(--weft-selection)' : 'var(--weft-surface-raised)'}
        stroke="var(--weft-border-strong)"
        strokeWidth={1.75}
        style={{ cursor: 'crosshair' }}
        role="button"
        aria-label={`Start connection from ${node.name}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onStartConnect(node.id, x + NODE_WIDTH, y + NODE_HEIGHT / 2); }
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onStartConnect(node.id, e.clientX, e.clientY);
        }}
      />
      {/* in port */}
      <circle
        cx={0}
        cy={NODE_HEIGHT / 2}
        r={6}
        fill="var(--weft-surface-raised)"
        stroke="var(--weft-border-strong)"
        strokeWidth={1.75}
        style={{ cursor: 'crosshair' }}
        role="button"
        aria-label={`Connect into ${node.name}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onFinishConnect(node.id); }
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          onFinishConnect(node.id);
        }}
      />
    </g>
  );
}
