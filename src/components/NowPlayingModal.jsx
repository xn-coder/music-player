import React, { useState } from 'react';
import {
  ChevronDown,
  Heart,
  ListMusic,
  ListPlus,
  Loader2,
  Mic2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX
} from 'lucide-react';
import { formatTime } from '../utils/format';
import { TrackRow } from './TrackRow';
import { AudioVisualizer } from './AudioVisualizer';
import { LyricsView } from './LyricsView';

export function NowPlayingModal({
  open,
  onClose,
  track,
  isPlaying,
  isBuffering,
  currentTime,
  duration,
  volume,
  muted,
  shuffle,
  repeat,
  isLiked,
  lyrics,
  lyricsLoading,
  queue,
  likedIds,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onToggleShuffle,
  onCycleRepeat,
  onToggleLike,
  onOpenPlaylistModal,
  onPlayFromQueue
}) {
  const [tab, setTab] = useState('player'); // 'player' | 'queue' | 'lyrics'
  const [volOpen, setVolOpen] = useState(false);

  if (!open || !track) return null;

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <div className="np-modal" role="dialog" aria-modal="true" aria-label="Now Playing">
      <div
        className="np-modal__bg"
        style={{ backgroundImage: `url(${track.thumbnail})` }}
      />
      <div className="np-modal__scrim" />

      <div className="np-modal__inner">
        <header className="np-modal__header">
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Minimize player">
            <ChevronDown size={26} />
          </button>

          <div className="np-modal__tabs">
            <button
              type="button"
              className={`np-tab ${tab === 'player' ? 'is-active' : ''}`}
              onClick={() => setTab('player')}
            >
              Playing
            </button>
            <button
              type="button"
              className={`np-tab ${tab === 'queue' ? 'is-active' : ''}`}
              onClick={() => setTab('queue')}
            >
              <ListMusic size={15} /> Up Next
            </button>
            <button
              type="button"
              className={`np-tab ${tab === 'lyrics' ? 'is-active' : ''}`}
              onClick={() => setTab('lyrics')}
            >
              <Mic2 size={15} /> Lyrics
            </button>
          </div>

          <div className="np-modal__header-actions">
            <div className="np-vol-wrap hide-xs">
              <button
                type="button"
                className={`icon-btn ${volOpen ? 'is-accent' : ''}`}
                onClick={() => setVolOpen((v) => !v)}
                aria-label="Volume"
                title="Volume"
              >
                {muted || volume === 0 ? <VolumeX size={20} /> : <Volume2 size={20} />}
              </button>
              {volOpen && (
                <div className="np-vol-popover">
                  <button type="button" className="icon-btn" onClick={onToggleMute} aria-label="Mute">
                    {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={muted ? 0 : volume}
                    onChange={(e) => onVolumeChange(Number(e.target.value))}
                    className="volume-slider"
                    style={{ '--progress': `${(muted ? 0 : volume) * 100}%` }}
                    aria-label="Volume"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-btn"
              onClick={() => onOpenPlaylistModal(track)}
              aria-label="Save to playlist"
              title="Save to playlist"
            >
              <ListPlus size={22} />
            </button>
          </div>
        </header>

        {tab === 'player' && (
          <div className="np-modal__body">
            <div className="np-modal__art-wrap">
              <img src={track.thumbnail} alt={track.title} className="np-modal__art" />
            </div>

            <div className="np-modal__viz">
              <AudioVisualizer isPlaying={isPlaying} bars={30} height={28} />
            </div>

            <div className="np-modal__info-row">
              <div className="np-modal__meta">
                <h2 className="np-modal__title">{track.title}</h2>
                <p className="np-modal__artist">{track.artist}</p>
              </div>
              <button
                type="button"
                className={`icon-btn icon-btn--lg ${isLiked ? 'is-liked' : ''}`}
                onClick={() => onToggleLike(track)}
                aria-label={isLiked ? 'Unlike' : 'Like'}
              >
                <Heart size={24} fill={isLiked ? 'currentColor' : 'none'} />
              </button>
            </div>

            <div className="np-modal__seek">
              <input
                type="range"
                min={0}
                max={duration || 100}
                step={0.5}
                value={currentTime}
                onChange={(e) => onSeek(Number(e.target.value))}
                className="seek-slider"
                style={{ '--progress': `${progressPct}%` }}
                aria-label="Seek"
              />
              <div className="np-modal__times">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            <div className="np-modal__controls">
              <button
                type="button"
                className={`icon-btn ${shuffle ? 'is-accent' : ''}`}
                onClick={onToggleShuffle}
                aria-label="Toggle shuffle"
              >
                <Shuffle size={20} />
              </button>

              <button type="button" className="icon-btn icon-btn--lg" onClick={onPrev} aria-label="Previous">
                <SkipBack size={28} fill="currentColor" />
              </button>

              <button
                type="button"
                className="play-fab play-fab--lg"
                onClick={onTogglePlay}
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isBuffering ? (
                  <Loader2 size={28} className="spin" />
                ) : isPlaying ? (
                  <Pause size={28} fill="currentColor" />
                ) : (
                  <Play size={28} fill="currentColor" style={{ marginLeft: 3 }} />
                )}
              </button>

              <button type="button" className="icon-btn icon-btn--lg" onClick={onNext} aria-label="Next">
                <SkipForward size={28} fill="currentColor" />
              </button>

              <button
                type="button"
                className={`icon-btn ${repeat !== 'off' ? 'is-accent' : ''}`}
                onClick={onCycleRepeat}
                aria-label="Cycle repeat"
              >
                {repeat === 'one' ? <Repeat1 size={20} /> : <Repeat size={20} />}
              </button>
            </div>

            <p className="muted-text center-text" style={{ margin: 0, fontSize: '0.72rem', opacity: 0.78 }}>
              Mobile Chrome background play: tap ⋮ → Desktop site
            </p>
          </div>
        )}

        {tab === 'queue' && (
          <div className="np-modal__scroll">
            <h3 className="np-section-title">Up Next ({queue.length})</h3>
            {queue.length === 0 ? (
              <p className="muted-text">Queue is empty.</p>
            ) : (
              queue.map((item, idx) => (
                <TrackRow
                  key={`${item.videoId}-${idx}`}
                  track={item}
                  index={idx}
                  isActive={item.videoId === track.videoId}
                  isPlaying={isPlaying}
                  isLiked={likedIds.has(item.videoId)}
                  onPlay={() => onPlayFromQueue(item)}
                  onToggleLike={onToggleLike}
                  onOpenPlaylistModal={onOpenPlaylistModal}
                />
              ))
            )}
          </div>
        )}

        {tab === 'lyrics' && (
          <div className="np-modal__scroll">
            <LyricsView
              lyrics={lyrics}
              loading={lyricsLoading}
              currentTime={currentTime}
              duration={duration}
              hasTrack={Boolean(track)}
            />
          </div>
        )}
      </div>
    </div>
  );
}
