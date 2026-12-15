'use client';

import { useEffect, useState } from 'react';
import type { WorkflowGraph } from '@weft/shared-types';
import { NODE_DIMENSIONS } from './WorkflowNodeView';

const WIDTH = 180;
const HEIGHT = 120;

/** Click-to-jump minimap. Node rectangles are proportional to graph bounds. */
export function Minimap({
  graph,
  viewport,
  onJump,
}: {
  graph: WorkflowGraph;
  viewport: { x: number; y: number; zoom: number };
  onJump: (x: number, y: number) => void;
}) {
  // SSR-safe viewport size: defaults until mount, then tracks window resize.
  const [windowSize, setWindowSize] = useState({ width: 1024, height: 768 });
  useEffect(() => {
    const update = () => setWindowSize({ width: window.innerWidth, height: window.innerHeight });
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  if (graph.nodes.length === 0) return null;
  const xs = graph.nodes.map((n) => n.position.x);
  const ys = graph.nodes.map((n) => n.position.y);
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  const maxX = Math.max(...xs) + NODE_DIMENSIONS.width;
  const maxY = Math.max(...ys) + NODE_DIMENSIONS.height;
  const scaleX = WIDTH / Math.max(1, maxX - minX);
  const scaleY = HEIGHT / Math.max(1, maxY - minY);
  const scale = Math.min(scaleX, scaleY);

  const viewW = (windowSize.width * 0.6) / viewport.zoom * scale;
  const viewH = (windowSize.height * 0.6) / viewport.zoom * scale;

  return (
    <div className="rounded-md border border-border bg-surface">
      <svg
        width={WIDTH}
        height={HEIGHT}
        role="application"
        tabIndex={0}
        aria-label="Workflow minimap. Arrow keys move the viewport; click to jump."
        onKeyDown={(event) => {
          const step = 120;
          if (event.key === 'ArrowLeft') { event.preventDefault(); onJump(viewport.x - step, viewport.y); }
          else if (event.key === 'ArrowRight') { event.preventDefault(); onJump(viewport.x + step, viewport.y); }
          else if (event.key === 'ArrowUp') { event.preventDefault(); onJump(viewport.x, viewport.y - step); }
          else if (event.key === 'ArrowDown') { event.preventDefault(); onJump(viewport.x, viewport.y + step); }
        }}
        onClick={(event) => {
          const rect = (event.target as SVGElement).closest('svg')!.getBoundingClientRect();
          const x = (event.clientX - rect.left) / scale + minX;
          const y = (event.clientY - rect.top) / scale + minY;
          onJump(x, y);
        }}
        style={{ cursor: 'pointer' }}
      >
        <g aria-hidden="true">
        {graph.edges.map((edge) => {
          const source = graph.nodes.find((n) => n.id === edge.sourceId);
          const target = graph.nodes.find((n) => n.id === edge.targetId);
          if (!source || !target) return null;
          return (
            <line
              key={edge.id}
              x1={(source.position.x - minX + NODE_DIMENSIONS.width / 2) * scale}
              y1={(source.position.y - minY + NODE_DIMENSIONS.height / 2) * scale}
              x2={(target.position.x - minX + NODE_DIMENSIONS.width / 2) * scale}
              y2={(target.position.y - minY + NODE_DIMENSIONS.height / 2) * scale}
              stroke="var(--weft-border)"
              strokeWidth={1}
            />
          );
        })}
        {graph.nodes.map((node) => (
          <rect
            key={node.id}
            x={(node.position.x - minX) * scale}
            y={(node.position.y - minY) * scale}
            width={Math.max(4, NODE_DIMENSIONS.width * scale)}
            height={Math.max(3, NODE_DIMENSIONS.height * scale)}
            rx={2}
            fill="var(--weft-border-strong)"
          />
        ))}
        <rect
          x={(viewport.x - minX) * scale}
          y={(viewport.y - minY) * scale}
          width={Math.min(WIDTH, Math.max(12, viewW))}
          height={Math.min(HEIGHT, Math.max(8, viewH))}
          fill="none"
          stroke="var(--weft-accent)"
          strokeWidth={1.25}
        />
        </g>
      </svg>
    </div>
  );
}
