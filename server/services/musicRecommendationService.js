import {
  buildRecommendationQueries,
  getTrackMetadata,
  getUpNextTracks,
  searchSongs
} from './youtubeSearchService.js';
import { DEFAULT_RANKING_WEIGHTS, rankRecommendations } from './recommendationRankingEngine.js';

const recCache = new Map();
const REC_TTL_MS = 10 * 60 * 1000;

function getCachedRec(key) {
  const entry = recCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    recCache.delete(key);
    return null;
  }
  return entry.value;
}

function setCachedRec(key, value) {
  if (recCache.size >= 150) {
    const firstKey = recCache.keys().next().value;
    if (firstKey !== undefined) recCache.delete(firstKey);
  }
  recCache.set(key, { value, expiresAt: Date.now() + REC_TTL_MS });
}

export async function getRankedNextRecommendations(yt, {
  currentTrack,
  excludeIds = [],
  historyProfile = {},
  weights = DEFAULT_RANKING_WEIGHTS,
  limit = 12
}) {
  if (!currentTrack?.videoId) return [];

  const excludeSet = new Set(excludeIds);
  const cacheKey = `next:${currentTrack.videoId}`;
  let candidates = getCachedRec(cacheKey);
  let currentMeta = null;

  if (!candidates) {
    currentMeta = await getTrackMetadata(yt, currentTrack.videoId);
    const strategies = buildRecommendationQueries(currentTrack, currentMeta).slice(0, 4);

    const [upNextRes, ...searchResults] = await Promise.allSettled([
      getUpNextTracks(yt, currentTrack.videoId),
      ...strategies.map((s) => searchSongs(yt, s.query, 'song'))
    ]);

    const pool = [];
    if (upNextRes.status === 'fulfilled') {
      upNextRes.value.forEach((t, idx) => {
        pool.push({ ...t, _source: 'upnext', _reason: 'Similar Songs', _rankIndex: idx });
      });
    }

    searchResults.forEach((res, sIdx) => {
      if (res.status !== 'fulfilled') return;
      const strategyLabel = strategies[sIdx]?.strategy || 'Discover New Music';
      res.value.forEach((t, idx) => {
        pool.push({ ...t, _source: 'search', _reason: strategyLabel, _rankIndex: idx });
      });
    });

    // Fallback search if pool is still sparse
    if (pool.length < 8) {
      const fallback = await searchSongs(
        yt,
        `${currentTrack.artist || ''} ${currentTrack.title || ''} music`.trim(),
        'song'
      );
      fallback.forEach((t, idx) => {
        pool.push({ ...t, _source: 'fallback', _reason: 'Discover New Music', _rankIndex: idx });
      });
    }

    candidates = pool;
    setCachedRec(cacheKey, candidates);
  }

  return rankRecommendations({
    candidates,
    currentTrack,
    currentMeta,
    excludeIds: excludeSet,
    historyProfile,
    weights,
    limit
  });
}

export async function getHomeRecommendations(yt, {
  seeds = [],
  excludeIds = [],
  historyProfile = {}
}) {
  if (!Array.isArray(seeds) || seeds.length === 0) return [];
  const excludeSet = new Set(excludeIds);
  const settled = await Promise.allSettled(
    seeds.slice(0, 5).map(async (seed) => {
      const items = await getRankedNextRecommendations(yt, {
        currentTrack: seed,
        excludeIds: Array.from(excludeSet),
        historyProfile,
        limit: 12
      });
      return { seed, items };
    })
  );

  const sections = [];
  const seen = new Set(excludeSet);
  const perSeedLists = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled') continue;
    const { seed, items } = res.value;
    const unique = [];
    for (const item of items) {
      if (!seen.has(item.videoId)) {
        seen.add(item.videoId);
        unique.push(item);
      }
    }
    if (unique.length > 0) {
      perSeedLists.push(unique);
      sections.push({
        title: `Because you listened to ${seed.title}`,
        items: unique
      });
    }
  }

  // Interleave across seeds for a balanced "Recommended for You" mix
  const blended = [];
  let round = 0;
  while (blended.length < 20 && perSeedLists.length > 0) {
    let added = false;
    for (const list of perSeedLists) {
      if (round < list.length) {
        blended.push(list[round]);
        added = true;
        if (blended.length >= 20) break;
      }
    }
    if (!added) break;
    round++;
  }

  if (blended.length > 0) {
    sections.unshift({
      title: 'Recommended for You',
      items: blended
    });
  }

  return sections;
}
