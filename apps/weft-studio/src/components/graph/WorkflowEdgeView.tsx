'use client';

import type { WorkflowEdge } from '@weft/shared-types';

const EDGE_COLOR: Record<WorkflowEdge['type'], string> = {
  data: 'var(--weft-accent-secondary)',
  control: 'var(--weft-text-tertiary)',
  approval: 'var(--weft-blocked)',
  error: 'var(--weft-critical)',
  memory: 'var(--weft-success)',
};

export interface WorkflowEdgeViewProps {
  edge: WorkflowEdge;
  sourcePoint: { x: number; y: number };
  targetPoint: { x: number; y: number };
  selected: boolean;
  onSelect: (edgeId: string) => void;
}

/** Typed edge with an arrowhead and a type glyph at the midpoint. */
export function WorkflowEdgeView({
  edge,
  sourcePoint,
  targetPoint,
  selected,
  onSelect,
}: WorkflowEdgeViewProps) {
  const dx = Math.max(48, Math.abs(targetPoint.x - sourcePoint.x) / 2);
  const path = `M ${sourcePoint.x} ${sourcePoint.y} C ${sourcePoint.x + dx} ${sourcePoint.y}, ${targetPoint.x - dx} ${targetPoint.y}, ${targetPoint.x} ${targetPoint.y}`;
  const invalid = edge.validation === 'invalid';
  const color = invalid ? 'var(--weft-critical)' : EDGE_COLOR[edge.type];
  const midX = (sourcePoint.x + targetPoint.x) / 2;
  const midY = (sourcePoint.y + targetPoint.y) / 2;

  return (
    <g>
      <path
        d={path}
        fill="none"
        stroke={color}
        strokeWidth={selected ? 2.25 : 1.75}
        strokeDasharray={invalid ? '6 4' : edge.type === 'error' ? '4 3' : undefined}
        markerEnd="url(#weft-arrowhead)"
        opacity={0.9}
      />
      <path
        d={path}
        fill="none"
        stroke="transparent"
        strokeWidth={14}
        style={{ cursor: 'pointer' }}
        role="button"
        tabIndex={0}
        aria-label={`${edge.type} edge from ${edge.sourceId} to ${edge.targetId}${edge.validationMessage ? `: ${edge.validationMessage}` : ''}`}
        onKeyDown={(e) => {
          if (e.key === 'Enter') onSelect(edge.id);
        }}
        onClick={() => onSelect(edge.id)}
      />
      <circle cx={midX} cy={midY} r={8} fill="var(--weft-surface)" stroke={color} strokeWidth={1.5}>
        <title>{`${edge.type} edge${invalid && edge.validationMessage ? `: ${edge.validationMessage}` : ''}`}</title>
      </circle>
      <text
        x={midX}
        y={midY + 3}
        textAnchor="middle"
        fontSize={8}
        fill={color}
        style={{ pointerEvents: 'none', fontFamily: 'var(--weft-font-mono)' }}
      >
        {edge.type.slice(0, 2).toUpperCase()}
      </text>
    </g>
  );
}
