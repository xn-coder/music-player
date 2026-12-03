import React from 'react';

export function EqualizerBars({ playing }) {
  return (
    <span className={`eq-bars ${playing ? 'is-playing' : ''}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
  );
}
