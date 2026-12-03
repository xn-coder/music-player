const KEYS = {
  LIKED: 'wavetube_liked_v1',
  PLAYLISTS: 'wavetube_playlists_v1',
  RECENT: 'wavetube_recent_v1',
  PREFS: 'wavetube_prefs_v1'
};

export function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export const storage = {
  getLiked: () => loadJSON(KEYS.LIKED, []),
  setLiked: (tracks) => saveJSON(KEYS.LIKED, tracks),

  getPlaylists: () => loadJSON(KEYS.PLAYLISTS, []),
  setPlaylists: (playlists) => saveJSON(KEYS.PLAYLISTS, playlists),

  getRecent: () => loadJSON(KEYS.RECENT, []),
  setRecent: (tracks) => saveJSON(KEYS.RECENT, tracks),

  getPrefs: () => loadJSON(KEYS.PREFS, { volume: 0.85, shuffle: false, repeat: 'off' }),
  setPrefs: (prefs) => saveJSON(KEYS.PREFS, prefs)
};
