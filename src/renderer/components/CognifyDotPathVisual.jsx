import React, { useEffect, useMemo, useRef, useState } from 'react';

const routeD = 'M 60 165 C 170 95, 230 210, 340 140 C 440 80, 480 145, 548 100';
const ramp = ['#E63125', '#EC3F8F', '#F9A826', '#58C42A', '#2491DE'];
const N = 26;
const strayDots = [
  [40, 120, '#E63125', 4],
  [28, 180, '#EC3F8F', 3.3],
  [70, 205, '#F9A826', 3]
];
const miniBloom = [
  [1, 0, '#E63125', 6],
  [6, 12, '#EC3F8F', 3.3],
  [10, 21, '#2491DE', 2.8]
];

function hexToRgb(color) {
  return [
    parseInt(color.slice(1, 3), 16),
    parseInt(color.slice(3, 5), 16),
    parseInt(color.slice(5, 7), 16)
  ];
}

function lerpColor(t) {
  const n = ramp.length - 1;
  const i = Math.min(n - 1, Math.floor(t * n));
  const f = (t * n) - i;
  const a = hexToRgb(ramp[i]);
  const b = hexToRgb(ramp[i + 1]);
  return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
}

function formatTime(value) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date(value));
  } catch {
    return '';
  }
}

function orderedSessionNodes(nodes) {
  const seen = new Set();
  return [...nodes]
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || new Date(a.timestamp) - new Date(b.timestamp))
    .filter((node) => {
      const key = node.url ? node.url.replace(/\/$/, '') : node.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export default function CognifyDotPathVisual({
  mode = 'idle',
  nodes = [],
  activeNodeId = '',
  activeUrl = '',
  onNodeClick,
  className = ''
}) {
  const routeRef = useRef(null);
  const [routeDots, setRouteDots] = useState([]);
  const [endPoint, setEndPoint] = useState({ x: 548, y: 100 });

  useEffect(() => {
    const route = routeRef.current;
    if (!route) return;
    const length = route.getTotalLength();
    const next = Array.from({ length: N }, (_value, index) => {
      const t = index / (N - 1);
      const point = route.getPointAtLength(t * length);
      return {
        x: point.x,
        y: point.y,
        r: 3.4 + t * 1.2,
        color: lerpColor(t),
        delay: t * 2.3,
        index
      };
    });
    setRouteDots(next);
    const end = route.getPointAtLength(length);
    setEndPoint({ x: end.x, y: end.y });
  }, []);

  const sessionNodes = useMemo(() => orderedSessionNodes(nodes), [nodes]);
  const byId = useMemo(() => new Map(sessionNodes.map((node) => [node.id, node])), [sessionNodes]);
  const hasSessionNodes = mode === 'session' && sessionNodes.length > 0;

  return (
    <div className={`cg-dotpath cg-dotpath--${mode}${hasSessionNodes ? ' cg-dotpath--with-session' : ''}${className ? ` ${className}` : ''}`}>
      <div className="cg-dotpath__stage">
        <svg className="cg-dotpath__brand-svg" viewBox="0 0 600 230" role="img" aria-label="Cognify Dot Path">
          <path ref={routeRef} className="cg-dotpath__route" d={routeD} />
          {strayDots.map(([cx, cy, color, r], index) => (
            <circle
              key={index}
              className="dp-stray"
              cx={cx}
              cy={cy}
              r={r}
              fill={color}
              style={{ animationDelay: `${index * 0.7}s` }}
            />
          ))}
          {routeDots.map((dot) => (
            <circle
              key={dot.index}
              className="dp-dot"
              cx={dot.x.toFixed(1)}
              cy={dot.y.toFixed(1)}
              r={dot.r.toFixed(1)}
              fill={dot.color}
              style={{ animationDelay: `${dot.delay.toFixed(2)}s` }}
            />
          ))}
          <g className="dp-bloom" transform={`translate(${endPoint.x.toFixed(1)},${endPoint.y.toFixed(1)})`}>
            {miniBloom.map(([count, radius, color, dotRadius], ringIndex) => (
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
        </svg>
        <div className="cg-dotpath__cap">
          <span>scattered</span>
          <span>in focus</span>
        </div>
      </div>

      {mode === 'session' && (
        <div className="cg-dotpath__journey" aria-label="Visited pages in this focus session">
          {sessionNodes.length === 0 ? (
            <p className="cg-dotpath__empty">Your path will appear as you browse.</p>
          ) : (
            <div className="cg-dotpath__rail">
              {sessionNodes.map((node, index) => {
                const active = node.id === activeNodeId || (node.url && node.url === activeUrl);
                const root = node.navigationSource === 'task_start';
                const parent = byId.get(node.parentId);
                const source = root
                  ? 'Task start'
                  : [node.navigationSource?.replaceAll('_', ' '), formatTime(node.timestamp)].filter(Boolean).join(' · ');
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`cg-dotpath-card${active ? ' cg-dotpath-card--active' : ''}${root ? ' cg-dotpath-card--root' : ''}`}
                    onClick={() => node.url && onNodeClick?.(node)}
                    disabled={!node.url}
                    title={`${node.title || 'Untitled'}\n${node.host || 'Task start'}\n${node.url || ''}`}
                  >
                    <span className="cg-dotpath-card__dot" style={{ background: root ? ramp[0] : lerpColor(index / Math.max(1, sessionNodes.length - 1)) }} />
                    <span className="cg-dotpath-card__body">
                      <strong>{root ? 'Task Start' : node.title || 'Untitled'}</strong>
                      <small>{node.host || 'Original focus'}</small>
                      <em>{parent && !root ? `from ${parent.host || parent.title || 'previous page'}` : source}</em>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
