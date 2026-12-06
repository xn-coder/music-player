const metadataCache = new Map();
const searchCache = new Map();
const upNextCache = new Map();
const inFlightRequests = new Map();

const METADATA_TTL_MS = 60 * 60 * 1000; // 1 hour
const SEARCH_TTL_MS = 15 * 60 * 1000; // 15 minutes
const MAX_CACHE_ENTRIES = 300;

function setBoundedCache(map, key, value, ttlMs) {
  if (map.size >= MAX_CACHE_ENTRIES) {
    const firstKey = map.keys().next().value;
    if (firstKey !== undefined) map.delete(firstKey);
  }
  map.set(key, { value, expiresAt: Date.now() + ttlMs });
}

function getCached(map, key) {
  const entry = map.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    map.delete(key);
    return null;
  }
  return entry.value;
}

export function extractText(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val.text === 'string') return val.text;
  if (Array.isArray(val.runs)) return val.runs.map((r) => r.text).join('');
  return String(val);
}

export function upscaleThumb(url, videoId) {
  if (!url) {
    return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  }
  if (url.includes('googleusercontent.com') && /=w\d+-h\d+/.test(url)) {
    return url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj');
  }
  return url;
}

export function normalizeTrack(item) {
  if (!item) return null;
  const id = item.id || item.video_id || item.endpoint?.payload?.videoId;
  const browseId = item.endpoint?.payload?.browseId;
  const title = extractText(item.title || item.name);
  if (!title) return null;

  const artistsArr = item.artists || item.authors || (item.author ? [item.author] : []);
  const artist = Array.isArray(artistsArr)
    ? artistsArr.map((a) => extractText(a?.name || a)).filter(Boolean).join(', ')
    : extractText(artistsArr);

  const subtitle = extractText(item.subtitle);
  const thumbs = item.thumbnails || item.thumbnail?.contents || item.thumbnail || [];
  const lastThumb = Array.isArray(thumbs) ? thumbs[thumbs.length - 1]?.url : thumbs?.url;

  const durationSec = item.duration?.seconds ?? null;
  const durationText = item.duration?.text ?? '';

  const album = item.album
    ? {
        id: item.album.id || item.album.endpoint?.payload?.browseId || null,
        name: extractText(item.album.name || item.album)
      }
    : null;

  const itemType =
    item.item_type ||
    (id ? 'song' : browseId?.startsWith('MPREb_') ? 'album' : browseId ? 'playlist' : 'unknown');

  return {
    id: id || browseId,
    videoId: id || null,
    browseId: browseId || null,
    itemType,
    title,
    artist: artist || subtitle || 'YouTube Music',
    album,
    duration: durationSec,
    durationText,
    views: extractText(item.views) || '',
    year: extractText(item.year) || '',
    thumbnail: upscaleThumb(lastThumb, id),
    thumbnailSmall: lastThumb || (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '')
  };
}

async function dedupedCall(key, fn) {
  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }
  const promise = fn().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export async function searchSongs(yt, query, type = 'song') {
  const q = String(query || '').trim();
  if (!q) return [];
  const cacheKey = `${type}:${q.toLowerCase()}`;
  const cached = getCached(searchCache, cacheKey);
  if (cached) return cached;

  return dedupedCall(`search:${cacheKey}`, async () => {
    try {
      const res = await yt.music.search(q, type === 'all' ? undefined : { type });
      let raw = [];
      if (type === 'song') raw = res.songs?.contents || [];
      else if (type === 'video') raw = res.videos?.contents || [];
      else {
        for (const shelf of res.contents || []) {
          if (Array.isArray(shelf.contents)) raw.push(...shelf.contents);
        }
      }
      const items = raw
        .map(normalizeTrack)
        .filter((t) => t && t.videoId && /^[\w-]{11}$/.test(t.videoId));
      setBoundedCache(searchCache, cacheKey, items, SEARCH_TTL_MS);
      return items;
    } catch {
      return [];
    }
  });
}

export async function getUpNextTracks(yt, videoId) {
  if (!videoId || !/^[\w-]{11}$/.test(videoId)) return [];
  const cached = getCached(upNextCache, videoId);
  if (cached) return cached;

  return dedupedCall(`upnext:${videoId}`, async () => {
    try {
      const upNext = await yt.music.getUpNext(videoId);
      const items = (upNext.contents || [])
        .map(normalizeTrack)
        .filter((t) => t && t.videoId && /^[\w-]{11}$/.test(t.videoId) && t.videoId !== videoId);
      setBoundedCache(upNextCache, videoId, items, SEARCH_TTL_MS);
      return items;
    } catch {
      return [];
    }
  });
}

export async function getTrackMetadata(yt, videoId) {
  if (!videoId || !/^[\w-]{11}$/.test(videoId)) return null;
  const cached = getCached(metadataCache, videoId);
  if (cached) return cached;

  return dedupedCall(`meta:${videoId}`, async () => {
    try {
      const info = await yt.getBasicInfo(videoId);
      const details = info.basic_info || {};
      const meta = {
        videoId,
        title: details.title || '',
        artist: details.author || '',
        category: details.category || 'Music',
        keywords: Array.isArray(details.keywords) ? details.keywords.slice(0, 12) : [],
        viewCount: Number(details.view_count || 0),
        duration: Number(details.duration || 0)
      };
      setBoundedCache(metadataCache, videoId, meta, METADATA_TTL_MS);
      return meta;
    } catch {
      return null;
    }
  });
}

export function buildRecommendationQueries(track, meta = null) {
  const title = String(track?.title || meta?.title || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').trim();
  const artist = String(track?.artist || meta?.artist || '').split(',')[0].trim();
  const genre = meta?.category && meta.category !== 'Music' ? meta.category : '';

  const strategies = [];
  if (title && artist) {
    strategies.push({ query: `${title} ${artist} official audio`, strategy: 'Similar Songs' });
    strategies.push({ query: `${title} similar songs`, strategy: 'Similar Songs' });
    strategies.push({ query: `${title} remix`, strategy: 'Remixes & Covers' });
  }
  if (artist && artist !== 'YouTube Music') {
    strategies.push({ query: `${artist} popular songs`, strategy: 'More From This Artist' });
    strategies.push({ query: `${artist} similar songs`, strategy: 'Related Artists' });
    strategies.push({ query: `${artist} latest songs`, strategy: 'Recently Released' });
    strategies.push({ query: `${artist} acoustic version`, strategy: 'Remixes & Covers' });
    strategies.push({ query: `${artist} live performance`, strategy: 'Live & Sessions' });
  }
  if (genre) {
    strategies.push({ query: `${genre} top songs`, strategy: 'Same Genre' });
  }
  return strategies;
}
