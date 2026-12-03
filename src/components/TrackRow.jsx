import React from 'react';
import { ArrowDown, ArrowUp, Heart, ListPlus, ListStart, Play, Pause, Plus, Radio, Trash2 } from 'lucide-react';
import { EqualizerBars } from './EqualizerBars';
import { formatTime } from '../utils/format';

export function TrackRow({
  track,
  index,
  isActive,
  isPlaying,
  isLiked,
  onPlay,
  onToggleLike,
  onPlayNext,
  onAddToQueue,
  onStartRadio,
  onMoveUp,
  onMoveDown,
  onOpenPlaylistModal,
  onRemove
}) {
  const durationLabel = track.durationText || (track.duration ? formatTime(track.duration) : '');

  return (
    <div
      className={`track-row ${isActive ? 'is-active' : ''}`}
      onClick={() => onPlay(track)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onPlay(track);
        }
      }}
    >
      <div className="track-row__index">
        {isActive ? (
          <EqualizerBars playing={isPlaying} />
        ) : (
          <span className="track-row__num">{typeof index === 'number' ? index + 1 : ''}</span>
        )}
        <span className="track-row__play-icon">
          {isActive && isPlaying ? <Pause size={16} /> : <Play size={16} fill="currentColor" />}
        </span>
      </div>

      <div className="track-row__art-wrap">
        <img
          src={track.thumbnailSmall || track.thumbnail}
          alt={track.title}
          className="track-row__art"
          loading="lazy"
        />
      </div>

      <div className="track-row__meta">
        <div className="track-row__title">{track.title}</div>
        <div className="track-row__artist">
          {track.artist}
          {track.album?.name ? ` • ${track.album.name}` : ''}
          {track.addedBy ? ` • Added by ${track.addedBy}` : ''}
        </div>
      </div>

      <div className="track-row__actions" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`icon-btn ${isLiked ? 'is-liked' : ''}`}
          onClick={() => onToggleLike(track)}
          title={isLiked ? 'Remove from Liked' : 'Like song'}
          aria-label={isLiked ? 'Remove from Liked' : 'Like song'}
        >
          <Heart size={16} fill={isLiked ? 'currentColor' : 'none'} />
        </button>

        {onPlayNext && (
          <button
            type="button"
            className="icon-btn hide-xs"
            onClick={() => onPlayNext(track)}
            title="Play next"
            aria-label="Play next"
          >
            <ListStart size={16} />
          </button>
        )}

        {onAddToQueue && (
          <button
            type="button"
            className="icon-btn hide-xs"
            onClick={() => onAddToQueue(track)}
            title="Add to queue"
            aria-label="Add to queue"
          >
            <Plus size={16} />
          </button>
        )}

        {onStartRadio && (
          <button
            type="button"
            className="icon-btn hide-xs"
            onClick={() => onStartRadio(track)}
            title="Start radio mix"
            aria-label="Start radio mix"
          >
            <Radio size={16} />
          </button>
        )}

        {onMoveUp && (
          <button
            type="button"
            className="icon-btn"
            onClick={onMoveUp}
            title="Move up"
            aria-label="Move up"
          >
            <ArrowUp size={15} />
          </button>
        )}

        {onMoveDown && (
          <button
            type="button"
            className="icon-btn"
            onClick={onMoveDown}
            title="Move down"
            aria-label="Move down"
          >
            <ArrowDown size={15} />
          </button>
        )}

        {onOpenPlaylistModal && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onOpenPlaylistModal(track)}
            title="Save to playlist"
            aria-label="Save to playlist"
          >
            <ListPlus size={16} />
          </button>
        )}

        {onRemove && (
          <button
            type="button"
            className="icon-btn"
            onClick={() => onRemove(track)}
            title="Remove"
            aria-label="Remove"
          >
            <Trash2 size={16} />
          </button>
        )}

        {durationLabel && <span className="track-row__duration">{durationLabel}</span>}
      </div>
    </div>
  );
}
