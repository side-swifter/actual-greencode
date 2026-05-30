import React, { useMemo } from 'react';

const COLORS = ['#E63125', '#EC3F8F', '#F9A826', '#58C42A', '#2491DE'];
const DRIFT = '#B4B2A9';
const ROOT_X = 80;
const START_X = 260;
const STEP_X = 200;
const FOCUS_GAP = 145;
const TOP_Y = 86;
const LANE_HEIGHT = 92;
const DRIFT_LANE_Y = 500;
const focusBloom = [
  [1, 0, '#E63125', 6],
  [6, 12, '#EC3F8F', 3.3],
  [10, 22, '#2491DE', 2.8]
];

function shortLabel(value, fallback = 'Untitled') {
  const text = (value || fallback).replace(/\s+/g, ' ').trim();
  return text.length > 20 ? `${text.slice(0, 19)}...` : text;
}

function hostFromUrl(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

function normalizeKey(url) {
  return url ? url.replace(/\/$/, '') : '';
}

function starterCount(nodes) {
  return nodes.filter((node) => node.navigationSource === 'auto_tab').length;
}

function buildMap(nodes, parked, activeNodeId, activeUrl) {
  const ordered = [...nodes]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || new Date(a.timestamp) - new Date(b.timestamp));
  const seen = new Set();
  const cleanNodes = ordered.filter((node) => {
    const key = normalizeKey(node.url) || node.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const root = cleanNodes.find((node) => node.navigationSource === 'task_start') || cleanNodes[0];
  const starterNodes = cleanNodes.filter((node) => node.id !== root?.id && (node.parentId === root?.id || node.navigationSource === 'auto_tab'));
  const fallbackStarters = starterNodes.length ? starterNodes : cleanNodes.filter((node) => node.id !== root?.id).slice(0, 4);
  const starterIds = new Set(fallbackStarters.map((node) => node.id));
  const positioned = new Map();
  const edges = [];
  const starterLane = new Map();
  const nextChildLane = new Map();
  const depthById = new Map();

  positioned.set('task-root', {
    ...(root || {}),
    id: 'task-root',
    sourceId: root?.id,
    x: ROOT_X,
    y: Math.max(220, TOP_Y + Math.max(0, fallbackStarters.length - 1) * LANE_HEIGHT / 2),
    color: COLORS[0],
    label: 'Your task',
    host: 'Task Start',
    root: true
  });

  fallbackStarters.slice(0, 8).forEach((node, index) => {
    const lane = TOP_Y + index * LANE_HEIGHT;
    starterLane.set(node.id, index);
    nextChildLane.set(node.id, index);
    depthById.set(node.id, 1);
    positioned.set(node.id, {
      ...node,
      x: START_X,
      y: lane,
      color: COLORS[(index + 1) % COLORS.length],
      label: shortLabel(node.title, node.host || 'Start tab')
    });
    edges.push(['task-root', node.id, false]);
  });

  const childrenByParent = new Map();
  cleanNodes.forEach((node) => {
    if (!node.parentId || node.id === root?.id || starterIds.has(node.id)) return;
    childrenByParent.set(node.parentId, [...(childrenByParent.get(node.parentId) || []), node]);
  });

  const queue = fallbackStarters.filter((node) => positioned.has(node.id));
  while (queue.length) {
    const parent = queue.shift();
    const parentPos = positioned.get(parent.id);
    const children = childrenByParent.get(parent.id) || [];
    children.forEach((child, index) => {
      const parentDepth = depthById.get(parent.id) || 1;
      const depth = parentDepth + 1;
      const baseLane = nextChildLane.get(parent.id) ?? starterLane.get(parent.id) ?? index;
      const lane = baseLane + index * 0.62;
      starterLane.set(child.id, lane);
      nextChildLane.set(child.id, lane);
      depthById.set(child.id, depth);
      positioned.set(child.id, {
        ...child,
        x: START_X + (depth - 1) * STEP_X,
        y: TOP_Y + lane * LANE_HEIGHT,
        color: COLORS[(child.order ?? index) % COLORS.length],
        label: shortLabel(child.title, child.host || 'Page')
      });
      edges.push([parent.id, child.id, false]);
      queue.push(child);
    });
  }

  cleanNodes.forEach((node, index) => {
    if (node.id === root?.id || positioned.has(node.id)) return;
    const lane = fallbackStarters.length + index;
    positioned.set(node.id, {
      ...node,
      x: START_X,
      y: TOP_Y + lane * LANE_HEIGHT,
      color: COLORS[index % COLORS.length],
      label: shortLabel(node.title, node.host || 'Page')
    });
    edges.push(['task-root', node.id, false]);
  });

  const active = [...positioned.values()].find((node) => (
    node.sourceId === activeNodeId ||
    node.id === activeNodeId ||
    (node.url && node.url === activeUrl)
  ));
  const driftParent = active?.id || fallbackStarters[0]?.id || 'task-root';
  const maxPathY = Math.max(...[...positioned.values()].map((node) => node.y), 380);
  const driftBaseY = Math.max(DRIFT_LANE_Y, maxPathY + 86);
  const parkedNodes = (parked || []).slice(0, 5).map((item, index) => {
    const parent = index === 0 ? driftParent : `parked-${index - 1}`;
    const parentPos = positioned.get(parent) || positioned.get(driftParent) || positioned.get('task-root');
    const x = Math.max(parentPos.x + 180, START_X + STEP_X);
    const y = driftBaseY + index * 82;
    const id = `parked-${index}`;
    positioned.set(id, {
      id,
      url: item.url,
      title: item.query || item.host || 'Parked',
      host: item.host || hostFromUrl(item.url),
      navigationSource: 'parked',
      x,
      y,
      color: DRIFT,
      label: shortLabel(item.query || item.host || 'Parked'),
      drift: true
    });
    edges.push([parent, id, true]);
    return id;
  });

  const focusSources = [...positioned.values()]
    .filter((node) => !node.root && !node.drift)
    .slice(-3)
    .map((node) => node.id);
  const maxX = Math.max(...[...positioned.values()].map((node) => node.x), START_X);
  const maxY = Math.max(...[...positioned.values()].map((node) => node.y), 380);
  const focusNode = {
    id: 'focus-end',
    x: maxX + FOCUS_GAP,
    y: TOP_Y + Math.max(0, Math.min(2, fallbackStarters.length - 1)) * LANE_HEIGHT,
    focus: true,
    label: `${Math.max(0, cleanNodes.length - 1)} pages traced`
  };

  focusSources.forEach((id) => edges.push([id, focusNode.id, false]));

  return {
    nodes: [...positioned.values()],
    parkedNodes,
    edges,
    focusNode,
    width: Math.max(700, maxX + FOCUS_GAP + 80),
    height: Math.max(460, maxY + 82, parkedNodes.length ? driftBaseY + parkedNodes.length * 82 + 50 : 0),
    starters: fallbackStarters.length || starterCount(cleanNodes)
  };
}

function Connector({ from, to, drift }) {
  const mx = (from.x + to.x) / 2;
  return (
    <path
      className={`sp-edge${drift ? ' sp-edge--drift' : ''}`}
      d={`M ${from.x} ${from.y} C ${mx} ${from.y}, ${mx} ${to.y}, ${to.x} ${to.y}`}
    />
  );
}

function FocusBloom({ node, label }) {
  return (
    <>
      <circle className="sp-focus-halo" cx={node.x} cy={node.y} r="38" />
      <g className="sp-foc" transform={`translate(${node.x},${node.y})`}>
        {focusBloom.map(([count, radius, color, dotRadius], ringIndex) => (
          <g key={ringIndex} style={{ animationDelay: `${ringIndex * 0.15}s` }}>
            {Array.from({ length: count }, (_value, index) => {
              const angle = (index / count) * Math.PI * 2 + ringIndex * 0.42;
              return (
                <circle
                  key={index}
                  cx={(Math.cos(angle) * radius).toFixed(2)}
                  cy={(Math.sin(angle) * radius).toFixed(2)}
                  r={dotRadius}
                  fill={color}
                />
              );
            })}
          </g>
        ))}
      </g>
      <text className="sp-focus-label" x={node.x} y={node.y + 50} textAnchor="middle">{label}</text>
    </>
  );
}

export default function CognifySessionDotPath({
  task = '',
  nodes = [],
  parked = [],
  activeNodeId = '',
  activeUrl = '',
  onNodeClick
}) {
  const map = useMemo(() => buildMap(nodes, parked, activeNodeId, activeUrl), [nodes, parked, activeNodeId, activeUrl]);
  const nodeById = useMemo(() => new Map([...map.nodes, map.focusNode].map((node) => [node.id, node])), [map]);
  const hasRealPath = map.nodes.length > 1;

  return (
    <div className="sp-stage">
      <div className="sp-top">Start: {Math.max(1, map.starters)} tabs &rarr; where you went</div>
      <div className="sp-scroll">
        <svg
          className="sp-svg"
          viewBox={`0 0 ${map.width} ${map.height}`}
          style={{ minWidth: `${map.width}px` }}
          role="img"
          aria-label="Branching Dot Path session map"
        >
          {map.edges.map(([fromId, toId, drift], index) => {
            const from = nodeById.get(fromId);
            const to = nodeById.get(toId);
            if (!from || !to) return null;
            return <Connector key={`${fromId}-${toId}-${index}`} from={from} to={to} drift={drift} />;
          })}

          {map.nodes.map((node) => {
            const active = node.sourceId === activeNodeId || node.id === activeNodeId || (node.url && node.url === activeUrl);
            const clickable = Boolean(node.url);
            return (
              <g key={node.id} className={`sp-node${node.root ? ' sp-node--root' : ''}${node.drift ? ' sp-node--drift' : ''}${active ? ' sp-node--active' : ''}`}>
                <title>{`${node.title || node.label || 'Untitled'}\n${node.host || ''}\n${node.url || ''}\n${node.navigationSource || ''}`}</title>
                <circle
                  className="sp-node__hit"
                  cx={node.x}
                  cy={node.y}
                  r={node.root ? 18 : 16}
                  onClick={() => clickable && onNodeClick?.(node)}
                />
                <circle
                  className="sp-node__dot"
                  cx={node.x}
                  cy={node.y}
                  r={node.root ? 11 : 8}
                  fill={node.color}
                  onClick={() => clickable && onNodeClick?.(node)}
                />
                {node.drift && (
                  <circle className="sp-node__parked" cx={node.x + 7} cy={node.y - 7} r="3.4" />
                )}
                <text className="sp-node__label" x={node.x} y={node.y + 22} textAnchor="middle">{node.root ? 'Your task' : node.label}</text>
                {!node.root && (
                  <text className="sp-node__host" x={node.x} y={node.y + 38} textAnchor="middle">{shortLabel(node.host || hostFromUrl(node.url), '')}</text>
                )}
              </g>
            );
          })}

          {hasRealPath && <FocusBloom node={map.focusNode} label={map.focusNode.label} />}
        </svg>
      </div>
      {!hasRealPath && <p className="sp-empty">Your path will appear as you browse.</p>}
      <div className="sp-leg">
        <span><span className="sp-ld sp-ld--path" />on your path</span>
        <span><span className="sp-ld sp-ld--drift" />drifted · parked</span>
        <span><span className="sp-ld sp-ld--focus" />focus reached</span>
      </div>
    </div>
  );
}
