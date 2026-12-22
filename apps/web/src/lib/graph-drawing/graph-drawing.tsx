// Sizes Sigma's container, which can't draw without a height.
import '@react-sigma/core/lib/style.css';

import { SigmaContainer, useRegisterEvents, useSigma } from '@react-sigma/core';
import { useWorkerLayoutForceAtlas2 } from '@react-sigma/layout-forceatlas2';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { useEffect, useMemo } from 'react';
import { DEFAULT_STYLES } from 'sigma';

import {
  usePrefersReducedMotion,
  useTheme,
} from '../preferences/preferences.ts';

import type { DrawingEdge, DrawingNode, NodeAttributes } from './graph.ts';
import { buildGraph } from './graph.ts';

// How long, in milliseconds, the layout moves the nodes before it settles.
const layoutDuration = 2_000;

// How many rounds the layout runs at once, before the first frame, when the
// reader has asked for less motion.
const layoutIterations = 200;

// The label and edge colors that read against each background: steps 12 and
// 9 of the Radix slate scale, and step 1 for the backdrop behind a hovered
// label.
const appearances = {
  dark: { backdrop: '#111113', edge: '#696e77', label: '#edeef0' },
  light: { backdrop: '#fcfcfd', edge: '#8b8d98', label: '#1c2024' },
} as const;

/**
 * Draws a graph with Sigma, in WebGL, filling its container. ForceAtlas2 lays
 * it out in a web worker, or all at once when the reader prefers reduced
 * motion. Labels and edges follow the page's light or dark appearance, and
 * clicking a node that is clickable calls `onNodeClick` with its id. Sigma,
 * graphology, and ForceAtlas2 stay behind this component (ADR 0018).
 *
 * It runs only in the browser, so a page loads it after hydration.
 */
export function GraphDrawing({
  edges,
  nodes,
  onNodeClick,
}: {
  readonly edges: readonly DrawingEdge[];
  readonly nodes: readonly DrawingNode[];
  readonly onNodeClick: (id: string) => void;
}): React.JSX.Element {
  const { isDarkMode } = useTheme();
  const isMotionReduced = usePrefersReducedMotion() ?? true;
  const graph = useMemo(() => {
    const built = buildGraph(nodes, edges);
    if (isMotionReduced) {
      forceAtlas2.assign(built, {
        iterations: layoutIterations,
        settings: forceAtlas2.inferSettings(built),
      });
    }
    return built;
  }, [edges, isMotionReduced, nodes]);
  const colors = isDarkMode ? appearances.dark : appearances.light;
  return (
    <SigmaContainer<NodeAttributes>
      graph={graph}
      options={{
        styles: {
          edges: { ...DEFAULT_STYLES.edges, color: colors.edge },
          nodes: {
            ...DEFAULT_STYLES.nodes,
            backdropColor: colors.backdrop,
            cursor: ({ isClickable }) => (isClickable ? 'pointer' : 'default'),
            labelColor: colors.label,
          },
        },
      }}
      style={{ background: 'transparent', height: '100%', width: '100%' }}
    >
      {isMotionReduced ? undefined : <ForceLayout />}
      <NodeClicks onNodeClick={onNodeClick} />
    </SigmaContainer>
  );
}

/**
 * Runs ForceAtlas2 in a web worker for a moment after the graph appears. The
 * hook ends the worker when the graph goes away, so stopping is enough here,
 * and the layout can start again if React runs the effect again.
 */
function ForceLayout(): undefined {
  const sigma = useSigma<NodeAttributes>();
  const { start, stop } = useWorkerLayoutForceAtlas2({
    settings: forceAtlas2.inferSettings(sigma.getGraph()),
  });
  useEffect(() => {
    start();
    const timer = setTimeout(stop, layoutDuration);
    return () => {
      clearTimeout(timer);
      stop();
    };
  }, [start, stop]);
}

/** Calls `onNodeClick` when the reader clicks a node that is clickable. */
function NodeClicks({
  onNodeClick,
}: {
  readonly onNodeClick: (id: string) => void;
}): undefined {
  const sigma = useSigma<NodeAttributes>();
  const registerEvents = useRegisterEvents<NodeAttributes>();
  useEffect(() => {
    registerEvents({
      clickNode: ({ node }) => {
        if (sigma.getGraph().getNodeAttribute(node, 'isClickable')) {
          onNodeClick(node);
        }
      },
    });
  }, [onNodeClick, registerEvents, sigma]);
}
