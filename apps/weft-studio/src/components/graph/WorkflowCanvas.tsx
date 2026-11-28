'use client';

import { useCallback, useMemo, useRef, useState, type WheelEvent } from 'react';
import type { WorkflowGraph, WorkflowNode, WorkflowEdge } from '@weft/shared-types';
import { Glyph } from '../glyph/Glyph';
import { Button } from '../ui/Button';
import { WorkflowNodeView, NODE_DIMENSIONS } from './WorkflowNodeView';
import { WorkflowEdgeView } from './WorkflowEdgeView';
import { Minimap } from './Minimap';
import { ValidationPanel, type RejectionRecord } from './ValidationPanel';
import {
  inspectGraph,
  validateConnection,
  type GraphIssue,
} from './ConnectionValidator';
import { useToast } from '../ui/Toast';

export interface WorkflowCanvasProps {
  graph: WorkflowGraph;
  onChange: (graph: WorkflowGraph) => void;
  selectedNodeId?: string;
  onSelectNode?: (nodeId: string) => void;
}

type PendingConnection = { sourceId: string; cursor: { x: number; y: number } } | null;

/**
 * SVG graph canvas: pan (drag background), zoom (wheel), node drag, node
 * selection and the connection gesture. Incompatible connections are REFUSED
 * with a reason string — shown as a toast and pinned in the validation panel.
 */
export function WorkflowCanvas({ graph, onChange, selectedNodeId, onSelectNode }: WorkflowCanvasProps) {
  const [viewport, setViewport] = useState({ x: -40, y: -20, zoom: 0.9 });
  const [selectedEdge, setSelectedEdge] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingConnection>(null);
  const [lastRejection, setLastRejection] = useState<RejectionRecord | null>(null);
  const panState = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const { showToast } = useToast();

  const nodeIndex = useMemo(() => {
    const map = new Map<string, WorkflowNode>();
    for (const node of graph.nodes) map.set(node.id, node);
    return map;
  }, [graph.nodes]);

  const issues: GraphIssue[] = useMemo(() => inspectGraph(graph), [graph]);

  const portPoints = useCallback(
    (node: WorkflowNode) => ({
      out: { x: node.position.x + NODE_DIMENSIONS.width, y: node.position.y + NODE_DIMENSIONS.height / 2 },
      in: { x: node.position.x, y: node.position.y + NODE_DIMENSIONS.height / 2 },
    }),
    [],
  );

  const moveNode = useCallback(
    (nodeId: string, x: number, y: number) => {
      onChange({
        ...graph,
        nodes: graph.nodes.map((n) =>
          n.id === nodeId ? { ...n, position: { ...n.position, x: Math.round(x), y: Math.round(y) } } : n,
        ),
      });
    },
    [graph, onChange],
  );

  const startConnect = useCallback(
    (sourceId: string, clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      setPending({
        sourceId,
        cursor: {
          x: (clientX - rect.left - viewport.x) / viewport.zoom,
          y: (clientY - rect.top - viewport.y) / viewport.zoom,
        },
      });
    },
    [viewport],
  );

  const finishConnect = useCallback(
    (targetId: string) => {
      if (!pending) return;
      const source = nodeIndex.get(pending.sourceId);
      const target = nodeIndex.get(targetId);
      setPending(null);
      if (!source || !target) return;

      const result = validateConnection(
        {
          sourceId: source.id,
          targetId: target.id,
          sourceKind: source.kind,
          targetKind: target.kind,
        },
        graph,
        (id) => nodeIndex.get(id),
      );

      if (!result.ok) {
        // Refuse the gesture LOUDLY: toast + validation panel entry with reason.
        setLastRejection({ reason: result.reason, code: result.code, at: Date.now() });
        showToast({
          title: 'Connection refused',
          description: result.reason,
          tone: 'error',
        });
        return;
      }

      const newEdge = {
        id: `wfe_local_${Math.random().toString(36).slice(2, 10)}`,
        sourceId: source.id,
        targetId: target.id,
        type: result.type,
        sourcePort: result.type === 'memory' ? 'context' : 'out',
        targetPort: result.type === 'memory' ? 'context' : 'in',
        validation: 'valid' as const,
        version: 1,
      } as WorkflowEdge;
      onChange({ ...graph, edges: [...graph.edges, newEdge] });
      setLastRejection(null);
    },
    [pending, nodeIndex, graph, onChange, showToast],
  );

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const factor = event.deltaY < 0 ? 1.08 : 1 / 1.08;
    setViewport((v) => ({ ...v, zoom: Math.min(2, Math.max(0.3, v.zoom * factor)) }));
  };

  const selectedNode = selectedNodeId ? nodeIndex.get(selectedNodeId) : undefined;

  return (
    <div className="flex flex-col gap-3 xl:flex-row">
      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-lg border border-border bg-surface">
        <svg
          ref={svgRef}
          className="h-[520px] w-full touch-none"
          role="application"
          aria-label="Workflow graph canvas"
          onWheel={onWheel}
          onPointerDown={(e) => {
            panState.current = { startX: e.clientX, startY: e.clientY, originX: viewport.x, originY: viewport.y };
          }}
          onPointerMove={(e) => {
            if (panState.current) {
              setViewport((v) => ({
                ...v,
                x: panState.current!.originX + (e.clientX - panState.current!.startX),
                y: panState.current!.originY + (e.clientY - panState.current!.startY),
              }));
            } else if (pending) {
              const rect = svgRef.current?.getBoundingClientRect();
              if (rect) {
                setPending({
                  ...pending,
                  cursor: {
                    x: (e.clientX - rect.left - viewport.x) / viewport.zoom,
                    y: (e.clientY - rect.top - viewport.y) / viewport.zoom,
                  },
                });
              }
            }
          }}
          onPointerUp={() => {
            panState.current = null;
          }}
          onClick={() => {
            setSelectedEdge(null);
          }}
        >
          <defs>
            <marker id="weft-arrowhead" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">
              <path d="M0,0 L7,3.5 L0,7" fill="none" stroke="var(--weft-border-strong)" strokeWidth="1.5" />
            </marker>
          </defs>
          <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.zoom})`}>
            {graph.edges.map((edge) => {
              const source = nodeIndex.get(edge.sourceId);
              const target = nodeIndex.get(edge.targetId);
              if (!source || !target) return null;
              return (
                <WorkflowEdgeView
                  key={edge.id}
                  edge={edge}
                  sourcePoint={portPoints(source).out}
                  targetPoint={portPoints(target).in}
                  selected={selectedEdge === edge.id}
                  onSelect={(id) => setSelectedEdge(id)}
                />
              );
            })}
            {pending && (
              <line
                x1={nodeIndex.get(pending.sourceId)!.position.x + NODE_DIMENSIONS.width}
                y1={nodeIndex.get(pending.sourceId)!.position.y + NODE_DIMENSIONS.height / 2}
                x2={pending.cursor.x}
                y2={pending.cursor.y}
                stroke="var(--weft-selection)"
                strokeDasharray="5 4"
                strokeWidth={1.75}
              />
            )}
            {graph.nodes.map((node) => (
              <WorkflowNodeView
                key={node.id}
                node={node}
                selected={selectedNodeId === node.id}
                connectSource={pending?.sourceId === node.id}
                invalidTarget={Boolean(pending && pending.sourceId !== node.id)}
                onSelect={(id) => onSelectNode?.(id)}
                onDrag={moveNode}
                onStartConnect={startConnect}
                onFinishConnect={finishConnect}
                hasIssue={issues.some((issue) => issue.nodeId === node.id)}
              />
            ))}
          </g>
        </svg>

        <div className="absolute bottom-3 left-3">
          <Minimap graph={graph} viewport={viewport} onJump={(x, y) => setViewport((v) => ({ ...v, x: -x * v.zoom, y: -y * v.zoom }))} />
        </div>
        <div className="absolute right-3 top-3 flex items-center gap-1.5">
          <Button size="sm" variant="secondary" onClick={() => setViewport((v) => ({ ...v, zoom: Math.min(2, v.zoom * 1.15) }))} aria-label="Zoom in">
            +
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setViewport((v) => ({ ...v, zoom: Math.max(0.3, v.zoom / 1.15) }))} aria-label="Zoom out">
            −
          </Button>
          <span className="type-diagnostic font-mono text-text-tertiary">
            {Math.round(viewport.zoom * 100)}%
          </span>
        </div>
        {pending && (
          <div className="absolute left-3 top-3 flex items-center gap-2 rounded-md border border-accent/50 bg-accent/10 px-3 py-2">
            <Glyph name="workflow/merge" size={14} className="text-accent" />
            <span className="type-body-small text-text-primary">
              Click the target node&apos;s left port to connect — Esc to cancel.
            </span>
          </div>
        )}
      </div>

      <aside className="w-full shrink-0 xl:w-80" aria-label="Node details and validation">
        <div className="flex flex-col gap-3">
          {selectedNode && (
            <div className="rounded-lg border border-border bg-surface p-4" data-testid="node-inspector">
              <div className="mb-1 flex items-center gap-2">
                <Glyph name="agents/monitoring" size={14} className="text-accent" />
                <h3 className="type-heading-3 text-text-primary">{selectedNode.name}</h3>
              </div>
              <p className="type-caption uppercase text-text-tertiary">{selectedNode.kind.replace(/_/g, ' ')}</p>
              {selectedNode.description && (
                <p className="type-body-small text-text-secondary">{selectedNode.description}</p>
              )}
              <dl className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <dt className="type-micro-label uppercase text-text-tertiary">Timeout</dt>
                  <dd className="font-mono type-diagnostic text-text-primary">
                    {selectedNode.timeoutMs ? `${selectedNode.timeoutMs} ms` : 'default'}
                  </dd>
                </div>
                <div>
                  <dt className="type-micro-label uppercase text-text-tertiary">Retryable</dt>
                  <dd className="type-diagnostic text-text-primary">
                    {selectedNode.retryable ? 'yes' : 'no'}
                  </dd>
                </div>
              </dl>
              <Button
                size="sm"
                variant="ghost"
                className="mt-2"
                glyph="states/cancelled"
                onClick={() => {
                  onChange({
                    nodes: graph.nodes.filter((n) => n.id !== selectedNode.id),
                    edges: graph.edges.filter((e) => e.sourceId !== selectedNode.id && e.targetId !== selectedNode.id),
                  });
                }}
              >
                Remove node and its edges
              </Button>
            </div>
          )}
          <div className="rounded-lg border border-border bg-surface p-4" data-testid="validation-panel">
            <h3 className="mb-2 flex items-center gap-2 type-heading-3 text-text-primary">
              <Glyph name="agents/verification" size={15} />
              Validation
            </h3>
            <ValidationPanel
              issues={issues}
              lastRejection={lastRejection}
              onFocusNode={(nodeId) => onSelectNode?.(nodeId)}
            />
          </div>
        </div>
      </aside>
    </div>
  );
}
