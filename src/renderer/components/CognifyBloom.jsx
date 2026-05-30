import React, { useMemo } from 'react';
import CognifyLogo from './CognifyLogo.jsx';

const hero = [
  [1, 0, '#E63125', 13],
  [6, 30, '#EC3F8F', 9],
  [10, 56, '#F9A826', 8],
  [14, 82, '#58C42A', 7],
  [18, 108, '#2491DE', 6.5]
];

const mini = [
  [1, 0, '#E63125', 5.5],
  [6, 12, '#EC3F8F', 3.3],
  [10, 22, '#2491DE', 2.9]
];

const SIZE_MAP = {
  sm: 34,
  md: 92,
  lg: 132
};

function resolvePixelSize(size) {
  if (typeof size === 'number') return size;
  return SIZE_MAP[size] || SIZE_MAP.md;
}

export default function CognifyBloom({
  size = 'md',
  mode = 'idle',
  showWordmark = false,
  className = '',
  thinking = false
}) {
  const pixelSize = resolvePixelSize(size);
  const rings = size === 'sm' ? mini : hero;
  const viewRadius = size === 'sm' ? 34 : 132;
  const activeMode = thinking ? 'thinking' : mode;

  const ringDots = useMemo(() => rings.map(([count, radius, color, dotRadius], ringIndex) => {
    const dots = Array.from({ length: count }, (_value, i) => {
      const angle = (i / count) * Math.PI * 2 + ringIndex * 0.42;
      return {
        cx: Math.cos(angle) * radius,
        cy: Math.sin(angle) * radius,
        r: dotRadius,
        color
      };
    });
    return { ringIndex, dots };
  }), [rings]);

  return (
    <div className={`cg-bloom cg-bloom--${activeMode}${className ? ` ${className}` : ''}`}>
      <div className="cg-bloom__stage" style={{ width: pixelSize, height: pixelSize }}>
        <div className="cg-bloom__halo" />
        <svg
          className="cg-bloom__svg"
          width={pixelSize}
          height={pixelSize}
          viewBox={`${-viewRadius} ${-viewRadius} ${viewRadius * 2} ${viewRadius * 2}`}
          role="img"
          aria-label="Cognify bloom"
        >
          {ringDots.map((ring) => (
            <g
              key={ring.ringIndex}
              className="bm-ring"
              style={{ animationDelay: `${ring.ringIndex * 0.08}s` }}
            >
              {ring.dots.map((dot, index) => (
                <circle
                  key={index}
                  cx={dot.cx}
                  cy={dot.cy}
                  r={dot.r}
                  fill={dot.color}
                />
              ))}
            </g>
          ))}
        </svg>
      </div>
      {showWordmark && <CognifyLogo size={20} withText className="cg-bloom__wordmark" />}
    </div>
  );
}
