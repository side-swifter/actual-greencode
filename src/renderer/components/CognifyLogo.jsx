import React from 'react';
import logoMark from '../../../media/logo no bg.png';
import brandLockup from '../../../media/cognifiy text.png';

export default function CognifyLogo({ size = 24, withText = false, className = '', alt = 'Cognify' }) {
  if (withText) {
    return (
      <img
        className={`cognify-lockup${className ? ` ${className}` : ''}`}
        src={brandLockup}
        alt={alt}
        height={size}
        draggable="false"
      />
    );
  }

  return (
    <img
      className={`cognify-logo${className ? ` ${className}` : ''}`}
      src={logoMark}
      alt={alt}
      width={size}
      height={size}
      draggable="false"
    />
  );
}
