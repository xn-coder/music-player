const HISTORY_KEY = 'xncoder_listening_history_v1';

const DEFAULT_STATE = {
  tracks: {}, // videoId -> { videoId, title, artist, playCount, completedCount, skipCount, totalListenSec, lastPlayedAt }
  artists: {}, // lowerArtist -> { name, score, playCount }
  dislikedIds: [],
  excludedTrackIds: [],
  excludedArtists: []
};

function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    return raw ? { ...DEFAULT_STATE, ...JSON.parse(raw) } : { ...DEFAULT_STATE };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function saveHistory(state) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(state));
  } catch {
    // ignore quota errors
  }
}

function normArtist(artist) {
  return String(artist || '').toLowerCase().split(',')[0].trim();
}

export const listeningHistoryService = {
  getState() {
    return loadHistory();
  },

  recordPlayStart(track) {
    if (!track?.videoId) return;
    const state = loadHistory();
    const prev = state.tracks[track.videoId] || {
      videoId: track.videoId,
      title: track.title,
      artist: track.artist,
      playCount: 0,
      completedCount: 0,
      skipCount: 0,
      totalListenSec: 0,
      lastPlayedAt: 0
    };
    state.tracks[track.videoId] = {
      ...prev,
      title: track.title || prev.title,
      artist: track.artist || prev.artist,
      playCount: prev.playCount + 1,
      lastPlayedAt: Date.now()
    };

    const aKey = normArtist(track.artist);
    if (aKey && aKey !== 'youtube music') {
      const prevA = state.artists[aKey] || { name: track.artist, score: 0, playCount: 0 };
      state.artists[aKey] = {
        name: track.artist,
        playCount: prevA.playCount + 1,
        score: prevA.score + 0.5 // modest increment on play start
      };
    }

    // Keep track map bounded to 250 recent entries
    const keys = Object.keys(state.tracks);
    if (keys.length > 250) {
      keys
        .sort((a, b) => (state.tracks[a].lastPlayedAt || 0) - (state.tracks[b].lastPlayedAt || 0))
        .slice(0, keys.length - 250)
        .forEach((k) => delete state.tracks[k]);
    }

    saveHistory(state);
  },

  recordCompletion(track, listenedSec = 0) {
    if (!track?.videoId) return;
    const state = loadHistory();
    const prev = state.tracks[track.videoId];
    if (prev) {
      prev.completedCount += 1;
      prev.totalListenSec += Math.max(0, Math.round(listenedSec));
    }
    const aKey = normArtist(track.artist);
    if (aKey && state.artists[aKey]) {
      state.artists[aKey].score += 1.5; // strong affinity only when completed
    }
    saveHistory(state);
  },

  recordSkip(track, listenedSec = 0) {
    if (!track?.videoId) return;
    const state = loadHistory();
    const prev = state.tracks[track.videoId];
    if (prev) {
      prev.skipCount += 1;
      prev.totalListenSec += Math.max(0, Math.round(listenedSec));
    }
    const aKey = normArtist(track.artist);
    if (aKey && state.artists[aKey]) {
      state.artists[aKey].score = Math.max(0, state.artists[aKey].score - 0.5);
    }
    saveHistory(state);
  },

  toggleDislike(track) {
    if (!track?.videoId) return false;
    const state = loadHistory();
    const idx = state.dislikedIds.indexOf(track.videoId);
    let disliked = false;
    if (idx >= 0) {
      state.dislikedIds.splice(idx, 1);
    } else {
      state.dislikedIds.push(track.videoId);
      disliked = true;
    }
    saveHistory(state);
    return disliked;
  },

  excludeTrack(videoId) {
    if (!videoId) return;
    const state = loadHistory();
    if (!state.excludedTrackIds.includes(videoId)) {
      state.excludedTrackIds.push(videoId);
    }
    saveHistory(state);
  },

  excludeArtist(artist) {
    const aKey = normArtist(artist);
    if (!aKey) return;
    const state = loadHistory();
    if (!state.excludedArtists.includes(aKey)) {
      state.excludedArtists.push(aKey);
    }
    saveHistory(state);
  },

  clearHistory() {
    saveHistory({ ...DEFAULT_STATE });
  },

  getProfileSummary(likedTracks = []) {
    const state = loadHistory();
    const skippedIds = Object.values(state.tracks)
      .filter((t) => t.skipCount >= 2 && t.completedCount === 0)
      .map((t) => t.videoId);

    const artistAffinity = {};
    for (const [k, v] of Object.entries(state.artists)) {
      if (v.playCount >= 2 || v.score >= 2) {
        artistAffinity[k] = Number(v.score.toFixed(2));
      }
    }

    return {
      likedIds: likedTracks.map((t) => t.videoId).filter(Boolean),
      skippedIds,
      dislikedIds: state.dislikedIds,
      excludedTrackIds: state.excludedTrackIds,
      excludedArtists: state.excludedArtists,
      artistAffinity
    };
  }
};
