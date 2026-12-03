import React, { useState } from 'react';
import { X, Plus, Check } from 'lucide-react';

export function PlaylistModal({ track, playlists, onClose, onCreatePlaylist, onToggleTrackInPlaylist }) {
  const [name, setName] = useState('');

  if (!track) return null;

  const handleCreate = (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onCreatePlaylist(trimmed, track);
    setName('');
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Save to Playlist</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="modal-track-preview">
          <img src={track.thumbnailSmall || track.thumbnail} alt="" />
          <div>
            <div className="modal-track-title">{track.title}</div>
            <div className="modal-track-artist">{track.artist}</div>
          </div>
        </div>

        <form onSubmit={handleCreate} className="modal-create-form">
          <input
            type="text"
            placeholder="New playlist name..."
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={50}
          />
          <button type="submit" className="btn-primary">
            <Plus size={16} /> Create
          </button>
        </form>

        <div className="modal-playlist-list">
          {playlists.length === 0 ? (
            <p className="muted-text">No playlists yet. Create one above!</p>
          ) : (
            playlists.map((pl) => {
              const hasTrack = pl.tracks.some((t) => t.videoId === track.videoId);
              return (
                <button
                  key={pl.id}
                  type="button"
                  className={`modal-playlist-item ${hasTrack ? 'is-selected' : ''}`}
                  onClick={() => onToggleTrackInPlaylist(pl.id, track)}
                >
                  <div>
                    <div className="modal-pl-name">{pl.name}</div>
                    <div className="modal-pl-count">{pl.tracks.length} songs</div>
                  </div>
                  {hasTrack && <Check size={18} className="accent-text" />}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
