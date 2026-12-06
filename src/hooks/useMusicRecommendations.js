import { useCallback, useEffect, useRef, useState } from 'react';
import { listeningHistoryService } from '../services/listeningHistoryService';

export function useMusicRecommendations({
  currentTrack,
  queue,
  likedTracks,
  autoplay,
  onAppendRecommendations
}) {
  const [recommendations, setRecommendations] = useState([]);
  const [loading, setLoading] = useState(false);

  const abortRef = useRef(null);
  const fetchingRef = useRef(false);
  const lastSeedRef = useRef(null);
  const lastFetchedCountRef = useRef(0);
  const appendCbRef = useRef(onAppendRecommendations);
  appendCbRef.current = onAppendRecommendations;

  const fetchBatch = useCallback(
    async ({ seedTrack, force = false, appendToQueue = true } = {}) => {
      const target = seedTrack || currentTrack;
      if (!target?.videoId) return [];
      if (fetchingRef.current && !force) return [];

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      fetchingRef.current = true;
      setLoading(true);

      try {
        const excludeIds = Array.from(
          new Set([
            target.videoId,
            ...queue.map((q) => q.videoId).filter(Boolean)
          ])
        );
        const historyProfile = listeningHistoryService.getProfileSummary(likedTracks);

        const res = await fetch('/api/recommendations/next', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            currentTrack: target,
            excludeIds,
            historyProfile,
            limit: 12
          })
        });

        if (!res.ok) return [];
        const data = await res.json();
        const items = Array.isArray(data.items) ? data.items : [];

        setRecommendations((prev) => {
          if (force || lastSeedRef.current !== target.videoId) {
            return items;
          }
          const seen = new Set(prev.map((p) => p.videoId));
          return [...prev, ...items.filter((i) => !seen.has(i.videoId))].slice(0, 30);
        });

        lastSeedRef.current = target.videoId;
        if (appendToQueue && autoplay && items.length > 0) {
          appendCbRef.current?.(items);
        }

        // Preload metadata of the very next track only (not audio streams)
        if (items[0]?.videoId) {
          fetch(`/api/metadata/${encodeURIComponent(items[0].videoId)}`).catch(() => {});
        }

        return items;
      } catch (err) {
        if (err?.name !== 'AbortError') {
          return [];
        }
        return [];
      } finally {
        fetchingRef.current = false;
        setLoading(false);
      }
    },
    [autoplay, currentTrack, likedTracks, queue]
  );

  // Initial fetch when currentTrack changes (debounced 250ms) & autoplay is on
  useEffect(() => {
    if (!currentTrack?.videoId || !autoplay) return;
    if (lastSeedRef.current === currentTrack.videoId) return;

    const timer = setTimeout(() => {
      fetchBatch({ seedTrack: currentTrack, force: true, appendToQueue: true });
    }, 250);

    return () => clearTimeout(timer);
  }, [autoplay, currentTrack?.videoId, fetchBatch]);

  // Infinite queue buffer: when <= 3 upcoming songs remain, fetch next batch
  useEffect(() => {
    if (!autoplay || !currentTrack?.videoId) return;
    const curIdx = queue.findIndex((t) => t.videoId === currentTrack.videoId);
    const remaining = curIdx >= 0 ? queue.length - 1 - curIdx : queue.length;

    if (remaining <= 3 && queue.length !== lastFetchedCountRef.current) {
      lastFetchedCountRef.current = queue.length;
      const seedTrack = queue[queue.length - 1] || currentTrack;
      fetchBatch({ seedTrack, force: false, appendToQueue: true });
    }
  }, [autoplay, currentTrack, queue, fetchBatch]);

  // Cancel any in-flight request on unmount or when autoplay is turned off
  useEffect(() => {
    if (!autoplay) {
      abortRef.current?.abort();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [autoplay]);

  const refreshRecommendations = useCallback(() => {
    return fetchBatch({ seedTrack: currentTrack, force: true, appendToQueue: false });
  }, [currentTrack, fetchBatch]);

  return {
    recommendations,
    loading,
    fetchBatch,
    refreshRecommendations
  };
}
