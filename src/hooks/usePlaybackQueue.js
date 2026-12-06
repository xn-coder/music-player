import { useCallback, useRef, useState } from 'react';

/**
 * Priority-ordered Queue Manager:
 * 1. playNext (manually selected Play Next)
 * 2. playlist (explicit playlist/album context)
 * 3. manual (manually added to queue)
 * 4. recommended (auto-fetched recommendations; never override manual songs)
 */
const PRIORITY = {
  playNext: 1,
  playlist: 2,
  manual: 3,
  recommended: 4
};

export function usePlaybackQueue() {
  const [queue, setQueue] = useState([]);
  const queueRef = useRef([]);

  const commit = useCallback((updater) => {
    setQueue((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      queueRef.current = next;
      return next;
    });
  }, []);

  const setFromContext = useCallback(
    (track, contextList = null) => {
      if (Array.isArray(contextList) && contextList.length > 0) {
        const tagged = contextList
          .filter((t) => t?.videoId)
          .map((t) => ({ ...t, _queueSource: t._queueSource || 'playlist' }));
        commit(tagged);
        return tagged;
      }
      const single = [{ ...track, _queueSource: 'manual' }];
      commit(single);
      return single;
    },
    [commit]
  );

  const addToQueue = useCallback(
    (track) => {
      if (!track?.videoId) return false;
      let added = false;
      commit((prev) => {
        if (prev.some((t) => t.videoId === track.videoId)) return prev;
        added = true;
        // Insert manual track before recommended tracks, preserving all existing manual order
        const firstRecIdx = prev.findIndex((t) => t._queueSource === 'recommended');
        const tagged = { ...track, _queueSource: 'manual' };
        if (firstRecIdx === -1) return [...prev, tagged];
        const copy = [...prev];
        copy.splice(firstRecIdx, 0, tagged);
        return copy;
      });
      return added;
    },
    [commit]
  );

  const playNext = useCallback(
    (track, currentVideoId) => {
      if (!track?.videoId) return;
      commit((prev) => {
        const filtered = prev.filter((t) => t.videoId !== track.videoId);
        const curIdx = currentVideoId
          ? filtered.findIndex((t) => t.videoId === currentVideoId)
          : -1;
        // Insert right after current song (or after existing playNext items)
        let insertIdx = curIdx + 1;
        while (
          insertIdx < filtered.length &&
          filtered[insertIdx]._queueSource === 'playNext'
        ) {
          insertIdx++;
        }
        filtered.splice(insertIdx, 0, { ...track, _queueSource: 'playNext' });
        return filtered;
      });
    },
    [commit]
  );

  const appendRecommendations = useCallback(
    (items) => {
      if (!Array.isArray(items) || items.length === 0) return;
      commit((prev) => {
        const existing = new Set(prev.map((t) => t.videoId));
        const additions = items
          .filter((t) => t?.videoId && !existing.has(t.videoId))
          .map((t) => ({ ...t, _queueSource: 'recommended' }));
        if (additions.length === 0) return prev;
        return [...prev, ...additions].slice(0, 60);
      });
    },
    [commit]
  );

  const moveItem = useCallback(
    (fromIdx, toIdx) => {
      commit((prev) => {
        if (
          fromIdx === toIdx ||
          fromIdx < 0 ||
          toIdx < 0 ||
          fromIdx >= prev.length ||
          toIdx >= prev.length
        ) {
          return prev;
        }
        const copy = [...prev];
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        return copy;
      });
    },
    [commit]
  );

  const removeItem = useCallback(
    (idx) => {
      commit((prev) => {
        if (idx < 0 || idx >= prev.length) return prev;
        const copy = [...prev];
        copy.splice(idx, 1);
        return copy;
      });
    },
    [commit]
  );

  const removeByVideoId = useCallback(
    (videoId) => {
      commit((prev) => prev.filter((t) => t.videoId !== videoId));
    },
    [commit]
  );

  const clearUpcoming = useCallback(
    (currentTrack) => {
      commit(currentTrack ? [currentTrack] : []);
    },
    [commit]
  );

  const shuffleUpcoming = useCallback(
    (currentVideoId) => {
      commit((prev) => {
        const curIdx = currentVideoId
          ? prev.findIndex((t) => t.videoId === currentVideoId)
          : -1;
        if (curIdx < 0 || curIdx >= prev.length - 1) return prev;
        const head = prev.slice(0, curIdx + 1);
        const tail = [...prev.slice(curIdx + 1)];
        for (let i = tail.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [tail[i], tail[j]] = [tail[j], tail[i]];
        }
        // Keep priority ordering intact if desired, or shuffled tail
        tail.sort((a, b) => (PRIORITY[a._queueSource] || 3) - (PRIORITY[b._queueSource] || 3));
        return [...head, ...tail];
      });
    },
    [commit]
  );

  const replaceQueue = useCallback(
    (next) => {
      commit(Array.isArray(next) ? next : []);
    },
    [commit]
  );

  return {
    queue,
    queueRef,
    setFromContext,
    addToQueue,
    playNext,
    appendRecommendations,
    moveItem,
    removeItem,
    removeByVideoId,
    clearUpcoming,
    shuffleUpcoming,
    replaceQueue
  };
}
