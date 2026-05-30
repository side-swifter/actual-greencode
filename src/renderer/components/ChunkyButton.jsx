import React from 'react';

// 3D button: a solid face with a darker hard bottom lip of the same hue (no
// blur, no gradient). On press the button translates down by the lip height
// and the lip disappears — that's the physical "click" feel.
//
// Primary action is ink (black). Bloom hues are intentionally NOT offered here
// so color stays confined to the logo and chip dots.
const FACE = {
  ink: ['var(--ink)', 'var(--ink-lip)']
};

export default function ChunkyButton({
  color = 'ink',
  lip = 4,
  children,
  className = '',
  style,
  ...rest
}) {
  const [face, lipColor] = FACE[color] || FACE.ink;
  return (
    <button
      className={`chunky ${className}`}
      style={{
        '--chunky-face': face,
        '--chunky-lip-color': lipColor,
        '--chunky-lip': `${lip}px`,
        ...style
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
