import React, { useMemo } from 'react';

const COLORS = ['#E63125', '#EC3F8F', '#F9A826', '#58C42A', '#2491DE'];
const DRIFT = '#B4B2A9';
const STARTER_LANES = [90, 175, 290, 380];
const CHILD_OFFSETS = [-42, 42, -76, 76, 0];
const focusBloom = [
  [1, 0, '#E63125', 6],
  [6, 12, '#EC3F8F', 3.3],
  [10, 22, '#2491DE', 2.8]
];

function shortLabel(value, fallback = 'Untitled') {
  const text = (value || fallback).replace(/\s+/g, ' ').trim();
  return text.length > 22 ? `${text.slice(0, 21)}...` : text;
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

  positioned.set('task-root', {
    ...(root || {}),
    id: 'task-root',
    sourceId: root?.id,
    x: 60,
    y: 220,
    color: COLORS[0],
    label: 'Your task',
    host: 'Task Start',
    root: true
  });

  fallbackStarters.slice(0, 6).forEach((node, index) => {
    const lane = STARTER_LANES[index] ?? 90 + index * 58;
    positioned.set(node.id, {
      ...node,
      x: 210,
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
      const x = Math.min(560, parentPos.x + 180);
      const y = Math.max(50, Math.min(400, parentPos.y + (CHILD_OFFSETS[index] ?? index * 46)));
      positioned.set(child.id, {
        ...child,
        x,
        y,
        color: COLORS[(child.order ?? index) % COLORS.length],
        label: shortLabel(child.title, child.host || 'Page')
      });
      edges.push([parent.id, child.id, false]);
      queue.push(child);
    });
  }

  cleanNodes.forEach((node, index) => {
    if (node.id === root?.id || positioned.has(node.id)) return;
    const lane = STARTER_LANES[index % STARTER_LANES.length];
    positioned.set(node.id, {
      ...node,
      x: 390,
      y: lane,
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
  const parkedNodes = (parked || []).slice(0, 5).map((item, index) => {
    const parent = index === 0 ? driftParent : `parked-${index - 1}`;
    const parentPos = positioned.get(parent) || positioned.get(driftParent) || positioned.get('task-root');
    const x = Math.min(560, parentPos.x + 170);
    const y = Math.min(420, Math.max(330, parentPos.y + 64 + index * 38));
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
  const focusNode = {
    id: 'focus-end',
    x: 605,
    y: 175,
    focus: true,
    label: `${Math.max(0, cleanNodes.length - 1)} pages traced`
  };

  focusSources.forEach((id) => edges.push([id, focusNode.id, false]));

  return {
    nodes: [...positioned.values()],
    parkedNodes,
    edges,
    focusNode,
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
        <svg className="sp-svg" viewBox="0 0 700 460" role="img" aria-label="Branching Dot Path session map">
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
