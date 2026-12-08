import type { Neighborhood } from '@dubbddb/contracts';

import { usePrefersReducedMotion, useTheme } from '@goodnight-dev/react-hooks';
import { SigmaContainer, useRegisterEvents, useSigma } from '@react-sigma/core';
import { useWorkerLayoutForceAtlas2 } from '@react-sigma/layout-forceatlas2';
import { useNavigate } from '@tanstack/react-router';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import { useEffect, useMemo } from 'react';
import { DEFAULT_STYLES } from 'sigma';

import { buildGraph, type GraphNode } from '../utils/graph.ts';
// Sizes Sigma's container, which can't draw without a height.
import '@react-sigma/core/lib/style.css';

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
A person's neighborhood, drawn by Sigma with WebGL. ForceAtlas2 lays it out in
a web worker, or all at once when the reader prefers reduced motion. Clicking
another person opens their page.

It runs only in the browser, so the page loads it after hydration.
*/
export function NeighborhoodGraph({
  neighborhood,
  personId,
}: {
  readonly neighborhood: Neighborhood;
  readonly personId: string;
}): React.JSX.Element {
  const { isDarkMode } = useTheme();
  const isMotionReduced = usePrefersReducedMotion() !== false;
  const graph = useMemo(() => {
    const built = buildGraph(neighborhood, personId);
    if (isMotionReduced) {
      forceAtlas2.assign(built, {
        iterations: layoutIterations,
        settings: forceAtlas2.inferSettings(built),
      });
    }
    return built;
  }, [isMotionReduced, neighborhood, personId]);
  const colors = isDarkMode ? appearances.dark : appearances.light;
  return (
    <SigmaContainer<GraphNode>
      graph={graph}
      options={{
        styles: {
          edges: { ...DEFAULT_STYLES.edges, color: colors.edge },
          nodes: {
            ...DEFAULT_STYLES.nodes,
            backdropColor: colors.backdrop,
            cursor: ({ isLink }) => (isLink ? 'pointer' : 'default'),
            labelColor: colors.label,
          },
        },
      }}
      style={{ background: 'transparent', height: '100%', width: '100%' }}
    >
      {isMotionReduced ? undefined : <ForceLayout />}
      <PersonLinks />
    </SigmaContainer>
  );
}

/**
Runs ForceAtlas2 in a web worker for a moment after the graph appears. The
hook ends the worker when the graph goes away, so stopping is enough here,
and the layout can start again if React runs the effect again.
*/
function ForceLayout(): undefined {
  const sigma = useSigma<GraphNode>();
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

/**
Opens a person's page when the reader clicks them in the graph.
*/
function PersonLinks(): undefined {
  const sigma = useSigma<GraphNode>();
  const registerEvents = useRegisterEvents<GraphNode>();
  const navigate = useNavigate();
  useEffect(() => {
    registerEvents({
      clickNode: ({ node }) => {
        if (sigma.getGraph().getNodeAttribute(node, 'isLink')) {
          void navigate({ params: { id: node }, to: '/people/$id' });
        }
      },
    });
  }, [navigate, registerEvents, sigma]);
}
