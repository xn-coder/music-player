export const DEFAULT_RANKING_WEIGHTS = {
  titleSimilarity: 0.20,
  artistSimilarity: 0.25,
  genreSimilarity: 0.15,
  currentContext: 0.15,
  listeningHistory: 0.10,
  popularity: 0.10,
  diversity: 0.05
};

function tokenize(text) {
  return new Set(
    String(text || '')
      .toLowerCase()
      .replace(/[^\w\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length > 2 && !['official', 'audio', 'video', 'lyric', 'lyrics', 'song', 'full'].includes(w))
  );
}

function jaccard(setA, setB) {
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const item of setA) {
    if (setB.has(item)) inter++;
  }
  return inter / (setA.size + setB.size - inter);
}

function normalizeArtist(artist) {
  return String(artist || '').toLowerCase().split(',')[0].trim();
}

export function rankRecommendations({
  candidates,
  currentTrack,
  currentMeta = null,
  excludeIds = new Set(),
  historyProfile = {},
  weights = DEFAULT_RANKING_WEIGHTS,
  limit = 15
}) {
  const curTitleTokens = tokenize(currentTrack?.title);
  const curArtist = normalizeArtist(currentTrack?.artist);
  const curKeywords = new Set((currentMeta?.keywords || []).map((k) => k.toLowerCase()));
  const curAlbum = String(currentTrack?.album?.name || '').toLowerCase();

  const likedIds = new Set(historyProfile.likedIds || []);
  const skippedIds = new Set(historyProfile.skippedIds || []);
  const dislikedIds = new Set(historyProfile.dislikedIds || []);
  const excludedTracks = new Set(historyProfile.excludedTrackIds || []);
  const excludedArtists = new Set((historyProfile.excludedArtists || []).map((a) => a.toLowerCase()));
  const topArtists = new Map(Object.entries(historyProfile.artistAffinity || {}));

  const seenIds = new Set(excludeIds);
  if (currentTrack?.videoId) seenIds.add(currentTrack.videoId);

  const scored = [];
  for (const item of candidates) {
    if (!item?.videoId || seenIds.has(item.videoId)) continue;
    if (dislikedIds.has(item.videoId) || excludedTracks.has(item.videoId)) continue;

    const itemArtist = normalizeArtist(item.artist);
    if (itemArtist && excludedArtists.has(itemArtist)) continue;

    seenIds.add(item.videoId);

    // 1. Title similarity (20%)
    const itemTitleTokens = tokenize(item.title);
    const titleScore = jaccard(curTitleTokens, itemTitleTokens);

    // 2. Artist similarity (25%)
    let artistScore = 0;
    if (curArtist && itemArtist) {
      if (itemArtist === curArtist) artistScore = 0.9;
      else if (item.artist.toLowerCase().includes(curArtist)) artistScore = 0.7;
      else if (topArtists.has(itemArtist)) artistScore = 0.5;
      else artistScore = 0.25; // exploration baseline
    }

    // 3. Genre / keyword similarity (15%)
    let genreScore = 0.25;
    if (curKeywords.size > 0) {
      const overlap = [...itemTitleTokens].filter((t) => curKeywords.has(t)).length;
      genreScore = Math.min(1, 0.25 + overlap * 0.25);
    }

    // 4. Current context (15%) - UpNext source & album match
    let contextScore = item._source === 'upnext' ? 0.95 : 0.6;
    if (curAlbum && item.album?.name?.toLowerCase() === curAlbum) {
      contextScore = Math.min(1, contextScore + 0.15);
    }

    // 5. Listening history (10%)
    let historyScore = 0.3;
    if (likedIds.has(item.videoId)) historyScore += 0.5;
    if (topArtists.has(itemArtist)) {
      historyScore += Math.min(0.4, (topArtists.get(itemArtist) || 0) * 0.1);
    }
    if (skippedIds.has(item.videoId)) historyScore -= 0.45;
    historyScore = Math.max(0, Math.min(1, historyScore));

    // 6. Popularity (10%)
    let popularityScore = item._rankIndex !== undefined ? Math.max(0.2, 1 - item._rankIndex * 0.04) : 0.5;

    // 7. Diversity bonus (5%) - rewards discovering new artists
    const diversityScore = itemArtist && itemArtist !== curArtist && !topArtists.has(itemArtist) ? 1.0 : 0.3;

    const totalScore =
      titleScore * weights.titleSimilarity +
      artistScore * weights.artistSimilarity +
      genreScore * weights.genreSimilarity +
      contextScore * weights.currentContext +
      historyScore * weights.listeningHistory +
      popularityScore * weights.popularity +
      diversityScore * weights.diversity;

    scored.push({
      ...item,
      recommendationReason: item._reason || (itemArtist === curArtist ? 'More From This Artist' : 'Similar Songs'),
      score: Number(totalScore.toFixed(4))
    });
  }

  // Sort by score descending, then enforce artist diversity cap (max 3 per artist in one batch)
  scored.sort((a, b) => b.score - a.score);
  const final = [];
  const artistCounts = new Map();
  const overflow = [];

  for (const track of scored) {
    const a = normalizeArtist(track.artist) || 'unknown';
    const count = artistCounts.get(a) || 0;
    if (count < 3) {
      artistCounts.set(a, count + 1);
      final.push(track);
    } else {
      overflow.push(track);
    }
    if (final.length >= limit) break;
  }

  // Fill remaining slots from overflow if needed
  for (const track of overflow) {
    if (final.length >= limit) break;
    final.push(track);
  }

  return final.map(({ _source, _reason, _rankIndex, ...clean }) => clean);
}
