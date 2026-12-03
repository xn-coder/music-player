import React from 'react';
import { ArrowLeft, Play, Shuffle } from 'lucide-react';
import { TrackRow } from './TrackRow';

export function CollectionView({
  collection,
  loading,
  currentTrack,
  isPlaying,
  likedIds,
  onBack,
  onPlayTrack,
  onPlayAll,
  onShuffleAll,
  onToggleLike,
  onAddToQueue,
  onOpenPlaylistModal
}) {
  if (loading) {
    return (
      <div className="view-section">
        <button type="button" className="back-btn" onClick={onBack}>
          <ArrowLeft size={18} /> Back
        </button>
        <div className="skeleton-hero" />
        <div className="skeleton-list">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="skeleton-row" />
          ))}
        </div>
      </div>
    );
  }

  if (!collection) return null;

  return (
    <div className="view-section">
      <button type="button" className="back-btn" onClick={onBack}>
        <ArrowLeft size={18} /> Back
      </button>

      <div className="collection-hero">
        {collection.thumbnail && (
          <img src={collection.thumbnail} alt={collection.title} className="collection-hero__art" />
        )}
        <div className="collection-hero__info">
          <span className="collection-hero__badge">Collection</span>
          <h1 className="collection-hero__title">{collection.title}</h1>
          {collection.subtitle && <p className="collection-hero__sub">{collection.subtitle}</p>}
          <p className="collection-hero__count">{collection.items.length} tracks</p>
          <div className="collection-hero__actions">
            <button
              type="button"
              className="btn-primary"
              onClick={() => onPlayAll(collection.items)}
              disabled={collection.items.length === 0}
            >
              <Play size={18} fill="currentColor" /> Play All
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => onShuffleAll(collection.items)}
              disabled={collection.items.length === 0}
            >
              <Shuffle size={18} /> Shuffle
            </button>
          </div>
        </div>
      </div>

      <div className="track-list">
        {collection.items.map((track, idx) => (
          <TrackRow
            key={`${track.videoId}-${idx}`}
            track={track}
            index={idx}
            isActive={currentTrack?.videoId === track.videoId}
            isPlaying={isPlaying}
            isLiked={likedIds.has(track.videoId)}
            onPlay={(t) => onPlayTrack(t, collection.items)}
            onToggleLike={onToggleLike}
            onAddToQueue={onAddToQueue}
            onOpenPlaylistModal={onOpenPlaylistModal}
          />
        ))}
      </div>
    </div>
  );
}
