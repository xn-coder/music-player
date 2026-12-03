import React, { useEffect, useMemo, useRef } from 'react';
import { Loader2 } from 'lucide-react';

export function LyricsView({ lyrics, loading, currentTime, duration, hasTrack }) {
  const activeRef = useRef(null);

  const lines = useMemo(() => {
    if (!lyrics?.lyrics) return [];
    return lyrics.lyrics
      .split(/\r?\n/)
      .map((l) => l.trimEnd());
  }, [lyrics?.lyrics]);

  const nonEmptyIndices = useMemo(() => {
    const idxs = [];
    lines.forEach((l, i) => {
      if (l.trim()) idxs.push(i);
    });
    return idxs;
  }, [lines]);

  const activeLineIdx = useMemo(() => {
    if (nonEmptyIndices.length === 0 || !duration || duration <= 0) return -1;
    const progress = Math.min(0.999, Math.max(0, currentTime / duration));
    const pos = Math.floor(progress * nonEmptyIndices.length);
    return nonEmptyIndices[pos] ?? -1;
  }, [currentTime, duration, nonEmptyIndices]);

  useEffect(() => {
    if (activeRef.current) {
      activeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeLineIdx]);

  if (loading) {
    return (
      <div className="center-loader">
        <Loader2 size={24} className="spin" />
      </div>
    );
  }

  if (!lyrics?.lyrics || lines.length === 0) {
    return (
      <p className="muted-text center-text" style={{ marginTop: 40 }}>
        {hasTrack ? 'Lyrics unavailable for this track.' : 'Play a track to view lyrics.'}
      </p>
    );
  }

  return (
    <div className="np-lyrics">
      <div className="lyrics-lines">
        {lines.map((line, idx) => {
          const isActive = idx === activeLineIdx;
          const isPast = activeLineIdx >= 0 && idx < activeLineIdx;
          if (!line.trim()) {
            return <div key={idx} className="lyrics-spacer" />;
          }
          return (
            <p
              key={idx}
              ref={isActive ? activeRef : null}
              className={`lyrics-line ${isActive ? 'is-active' : ''} ${isPast ? 'is-past' : ''}`}
            >
              {line}
            </p>
          );
        })}
      </div>
      {lyrics.footer && <p className="lyrics-footer">{lyrics.footer}</p>}
    </div>
  );
}
