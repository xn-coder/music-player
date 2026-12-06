import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Disc3,
  Heart,
  Home,
  Library,
  ListMusic,
  Loader2,
  Maximize2,
  Mic2,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { storage } from './utils/storage';
import { formatTime } from './utils/format';
import { TrackRow } from './components/TrackRow';
import { CollectionView } from './components/CollectionView';
import { NowPlayingModal } from './components/NowPlayingModal';
import { PlaylistModal } from './components/PlaylistModal';
import { CollabModal } from './components/CollabModal';
import { AudioVisualizer } from './components/AudioVisualizer';
import { LyricsView } from './components/LyricsView';
import { useYouTubePlayer } from './hooks/useYouTubePlayer';
import { useCollabPeer } from './hooks/useCollabPeer';
import { usePlaybackQueue } from './hooks/usePlaybackQueue';
import { useMusicRecommendations } from './hooks/useMusicRecommendations';
import { listeningHistoryService } from './services/listeningHistoryService';
import xncoderHeader from './img/xncoder-header.webp';
import xncoderIcon from './img/xncoder-favicon.png';

const MOOD_CHIPS = [
  { label: 'Lofi Beats', query: 'lofi hip hop beats' },
  { label: 'Chill Vibes', query: 'chill indie pop' },
  { label: 'Focus', query: 'deep focus ambient music' },
  { label: 'Workout', query: 'high energy workout hits' },
  { label: 'Jazz', query: 'smooth jazz cafe' },
  { label: 'Acoustic', query: 'acoustic guitar hits' },
  { label: 'Synthwave', query: 'synthwave retrowave' }
];

export default function App() {
  // Navigation & Views
  const [nav, setNav] = useState('home'); // 'home' | 'search' | 'library' | 'queue'
  const [activeCollection, setActiveCollection] = useState(null);
  const [collectionLoading, setCollectionLoading] = useState(false);

  // Home Feed & Recommendations
  const [homeSections, setHomeSections] = useState([]);
  const [recommendedSections, setRecommendedSections] = useState([]);
  const [homeLoading, setHomeLoading] = useState(true);
  const [homeError, setHomeError] = useState(null);
  const [autoplay, setAutoplay] = useState(true);

  // Search
  const [searchQuery, setSearchQuery] = useState('');
  const [searchType, setSearchType] = useState('song');
  const [searchResults, setSearchResults] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const searchInputRef = useRef(null);

  // Library & Persistence
  const [likedTracks, setLikedTracks] = useState(() => storage.getLiked());
  const [playlists, setPlaylists] = useState(() => storage.getPlaylists());
  const [recentTracks, setRecentTracks] = useState(() => storage.getRecent());
  const [selectedPlaylistId, setSelectedPlaylistId] = useState(null);
  const [playlistModalTrack, setPlaylistModalTrack] = useState(null);

  // Player State
  const initialPrefs = useMemo(() => storage.getPrefs(), []);
  const {
    queue,
    setFromContext,
    addToQueue: queueAdd,
    playNext: queuePlayNext,
    appendRecommendations,
    moveItem: queueMoveItem,
    removeItem: queueRemoveItem,
    removeByVideoId: queueRemoveById,
    clearUpcoming,
    shuffleUpcoming,
    replaceQueue
  } = usePlaybackQueue();
  const [currentTrack, setCurrentTrack] = useState(null);
  const endingGuardRef = useRef(false);
  const dragIdxRef = useRef(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(initialPrefs.volume ?? 0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(Boolean(initialPrefs.shuffle));
  const [repeat, setRepeat] = useState(initialPrefs.repeat || 'off'); // 'off' | 'all' | 'one'

  // Right Panel & Modals
  const [rightPanelOpen, setRightPanelOpen] = useState(false);
  const [rightTab, setRightTab] = useState('queue'); // 'queue' | 'foryou' | 'lyrics'
  const [nowPlayingOpen, setNowPlayingOpen] = useState(false);
  const [lyrics, setLyrics] = useState(null);
  const [lyricsLoading, setLyricsLoading] = useState(false);

  // Collab Play State
  const [clientId] = useState(() => {
    let id = localStorage.getItem('wavetube_client_id');
    if (!id) {
      id = `dev_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem('wavetube_client_id', id);
    }
    return id;
  });
  const [collabModalOpen, setCollabModalOpen] = useState(false);
  const [userName, setUserName] = useState(() => localStorage.getItem('wavetube_username') || 'Listener');
  const serverOffsetRef = useRef(0);
  const oneWayLatencyRef = useRef(0);
  const collabSyncRef = useRef(null);
  const currentTrackIdRef = useRef(null);
  const isPlayingRef = useRef(false);
  const lastCollabSeekRef = useRef(0);
  const playbackRateRef = useRef(1);
  const needsInitialSyncRef = useRef(false);
  const homeRecsLoadedRef = useRef(false);
  const applyingRemoteRef = useRef(false);
  const ytPlayerRef = useRef(null);
  const collabRoomRef = useRef(null);

  useEffect(() => {
    currentTrackIdRef.current = currentTrack?.videoId || null;
  }, [currentTrack?.videoId]);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Toast notifications
  const [toast, setToast] = useState(null);
  const playNextRef = useRef(null);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 2600);
  }, []);

  const likedIds = useMemo(() => new Set(likedTracks.map((t) => t.videoId)), [likedTracks]);

  // Persist library & preferences
  useEffect(() => storage.setLiked(likedTracks), [likedTracks]);
  useEffect(() => storage.setPlaylists(playlists), [playlists]);
  useEffect(() => storage.setRecent(recentTracks), [recentTracks]);
  useEffect(() => storage.setPrefs({ volume, shuffle, repeat }), [volume, shuffle, repeat]);

  // Load Home Feed
  const fetchHome = useCallback(async () => {
    setHomeLoading(true);
    setHomeError(null);
    try {
      const res = await fetch('/api/home');
      if (!res.ok) throw new Error('Failed to load home feed');
      const data = await res.json();
      setHomeSections(data.sections || []);
    } catch (err) {
      setHomeError(err.message);
    } finally {
      setHomeLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHome();
  }, [fetchHome]);

  // Fetch personalized YouTube-like recommendations on load/refresh and as user listens
  const fetchRecommendations = useCallback(async () => {
    const seeds = [];
    const seen = new Set();
    const fallbackSeeds = homeSections.flatMap((s) => s.items || []).slice(0, 6);
    const pool = [...(currentTrack ? [currentTrack] : []), ...recentTracks, ...likedTracks];
    const source = pool.length > 0 ? pool : fallbackSeeds;

    for (const t of source) {
      if (t?.videoId && !seen.has(t.videoId)) {
        seen.add(t.videoId);
        seeds.push({ videoId: t.videoId, title: t.title, artist: t.artist });
      }
      if (seeds.length >= 5) break;
    }
    if (seeds.length === 0) {
      setRecommendedSections([]);
      return;
    }
    try {
      const res = await fetch('/api/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          seeds,
          exclude: recentTracks.slice(0, 8).map((t) => t.videoId)
        })
      });
      if (res.ok) {
        const data = await res.json();
        setRecommendedSections(data.sections || []);
      }
    } catch {
      // ignore
    }
  }, [currentTrack, recentTracks, likedTracks, homeSections]);

  useEffect(() => {
    if (homeSections.length > 0 && !homeRecsLoadedRef.current) {
      homeRecsLoadedRef.current = true;
      fetchRecommendations();
    }
  }, [homeSections.length, fetchRecommendations]);

  // Infinite ranked recommendations for side panel & autoplay queue
  const {
    recommendations: sideRecs,
    loading: sideRecsLoading,
    refreshRecommendations
  } = useMusicRecommendations({
    currentTrack,
    queue,
    likedTracks,
    autoplay,
    onAppendRecommendations: appendRecommendations
  });

  useEffect(() => {
    localStorage.setItem('wavetube_username', userName);
  }, [userName]);

  const applySmartDrift = useCallback((position, playing, updatedAt, offsetMs, latencySec, isHost) => {
    collabSyncRef.current = { position, isPlaying: playing, updatedAt, isHost };
    if (isHost) return;
    const player = ytPlayerRef.current;
    if (!player) return;

    const now = Date.now();
    const estHostNow = now + offsetMs;
    const elapsed = playing ? Math.max(0, (estHostNow - updatedAt) / 1000) + latencySec : 0;
    const targetPos = Math.max(0, position + elapsed);
    const localPos = player.getCurrentTime();
    const drift = targetPos - localPos;
    const absDrift = Math.abs(drift);

    // Only change play/pause state when it actually differs (never spam playVideo)
    if (playing && !isPlayingRef.current) {
      player.play();
    } else if (!playing && isPlayingRef.current) {
      player.pause();
    }

    // Cooldown prevents seek-buffering from triggering another seek loop
    if (absDrift > 1.5 && now - lastCollabSeekRef.current > 4000) {
      lastCollabSeekRef.current = now;
      if (playbackRateRef.current !== 1) {
        playbackRateRef.current = 1;
        player.setPlaybackRate?.(1);
      }
      player.seekTo(targetPos);
    } else if (absDrift > 0.45 && absDrift <= 1.5 && playing) {
      const nextRate = drift > 0 ? 1.05 : 0.95;
      if (playbackRateRef.current !== nextRate) {
        playbackRateRef.current = nextRate;
        player.setPlaybackRate?.(nextRate);
      }
    } else if (playbackRateRef.current !== 1) {
      playbackRateRef.current = 1;
      player.setPlaybackRate?.(1);
    }
  }, []);

  const handleRemoteState = useCallback(
    (room, offsetMs, latencySec) => {
      serverOffsetRef.current = offsetMs;
      oneWayLatencyRef.current = latencySec;
      const isHost = room.hostId === clientId;

      applyingRemoteRef.current = true;
      if (Array.isArray(room.queue)) {
        replaceQueue(room.queue);
      }

      if (room.currentTrack?.videoId) {
        const player = ytPlayerRef.current;
        const estHostNow = Date.now() + offsetMs;
        const elapsed = room.isPlaying ? Math.max(0, (estHostNow - room.updatedAt) / 1000) + latencySec : 0;
        const targetPos = Math.max(0, room.position + elapsed);
        collabSyncRef.current = {
          position: room.position,
          isPlaying: room.isPlaying,
          updatedAt: room.updatedAt,
          isHost
        };

        const isNewTrack = currentTrackIdRef.current !== room.currentTrack.videoId;
        if (isNewTrack) {
          currentTrackIdRef.current = room.currentTrack.videoId;
          lastCollabSeekRef.current = Date.now();
          needsInitialSyncRef.current = !isHost;
          playbackRateRef.current = 1;
          setCurrentTrack(room.currentTrack);
          player?.loadAndPlay(room.currentTrack.videoId);
          if (targetPos > 0.5) {
            setTimeout(() => player?.seekTo(targetPos), 350);
          }
        } else {
          setCurrentTrack(room.currentTrack);
          if (!isHost && needsInitialSyncRef.current) {
            needsInitialSyncRef.current = false;
            applySmartDrift(room.position, room.isPlaying, room.updatedAt, offsetMs, latencySec, false);
          } else if (!isHost) {
            // Only sync explicit play/pause state changes
            if (room.isPlaying && !isPlayingRef.current) player?.play();
            else if (!room.isPlaying && isPlayingRef.current) player?.pause();
          }
        }

        if (room.isPlaying && !isPlayingRef.current) player?.play();
        else if (!room.isPlaying && isPlayingRef.current) player?.pause();
      }

      setTimeout(() => {
        applyingRemoteRef.current = false;
      }, 80);
    },
    [applySmartDrift, clientId]
  );

  const handleRemoteSync = useCallback(
    (syncMsg, offsetMs, latencySec) => {
      serverOffsetRef.current = offsetMs;
      oneWayLatencyRef.current = latencySec;
      applySmartDrift(syncMsg.position, syncMsg.isPlaying, syncMsg.updatedAt, offsetMs, latencySec, false);
    },
    [applySmartDrift]
  );

  const {
    collabRoom,
    createRoom: createCollabPeerRoom,
    joinRoom: joinCollabPeerRoom,
    leaveRoom: leaveCollabRoom,
    sendAction: sendPeerAction,
    sendHeartbeat
  } = useCollabPeer({
    clientId,
    userName,
    onRemoteState: handleRemoteState,
    onRemoteSync: handleRemoteSync,
    onToast: showToast
  });

  useEffect(() => {
    collabRoomRef.current = collabRoom;
  }, [collabRoom]);

  const canControlCollab = useMemo(() => {
    if (!collabRoom) return true;
    return (
      collabRoom.hostId === clientId ||
      (Array.isArray(collabRoom.allowedControllers) &&
        collabRoom.allowedControllers.includes(clientId))
    );
  }, [collabRoom, clientId]);

  const sendCollabAction = useCallback(
    (payload) => {
      if (!collabRoomRef.current || applyingRemoteRef.current) return;
      sendPeerAction(payload);
    },
    [sendPeerAction]
  );

  // Search Suggestions
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || !showSuggestions) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`/api/suggestions?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        setSuggestions(data.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [searchQuery, showSuggestions]);

  const executeSearch = useCallback(async (query, type = searchType) => {
    const q = query.trim();
    if (!q) return;
    setNav('search');
    setActiveCollection(null);
    setShowSuggestions(false);
    setSearchLoading(true);
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(type)}`
      );
      const data = await res.json();
      setSearchResults(data.items || []);
    } catch {
      showToast('Search failed. Please try again.');
    } finally {
      setSearchLoading(false);
    }
  }, [searchType, showToast]);

  const openCollection = useCallback(async (browseId) => {
    if (!browseId) return;
    setCollectionLoading(true);
    setActiveCollection({ id: browseId, title: '', items: [] });
    try {
      const res = await fetch(`/api/collection/${encodeURIComponent(browseId)}`);
      if (!res.ok) throw new Error('Failed to load');
      const data = await res.json();
      setActiveCollection(data);
    } catch {
      showToast('Could not open album or playlist');
      setActiveCollection(null);
    } finally {
      setCollectionLoading(false);
    }
  }, [showToast]);

  // Fetch Lyrics when track changes
  useEffect(() => {
    if (!currentTrack?.videoId) {
      setLyrics(null);
      return;
    }
    let cancelled = false;
    setLyricsLoading(true);
    fetch(`/api/lyrics/${encodeURIComponent(currentTrack.videoId)}`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) setLyrics(data);
      })
      .catch(() => {
        if (!cancelled) setLyrics(null);
      })
      .finally(() => {
        if (!cancelled) setLyricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [currentTrack?.videoId]);

  // YouTube IFrame Player for reliable cross-device playback & seeking
  const ytPlayer = useYouTubePlayer({
    containerId: 'yt-player-host',
    volume,
    muted,
    onPlay: () => {
      setIsPlaying(true);
      setIsBuffering(false);
      // One-time snap to Collab clock after initial buffering finishes
      const sync = collabSyncRef.current;
      const now = Date.now();
      if (
        sync &&
        collabRoomRef.current &&
        sync.isPlaying &&
        !sync.isHost &&
        needsInitialSyncRef.current
      ) {
        needsInitialSyncRef.current = false;
        const estNow = now + serverOffsetRef.current;
        const target = Math.max(0, sync.position + (estNow - sync.updatedAt) / 1000 + oneWayLatencyRef.current);
        const local = ytPlayerRef.current?.getCurrentTime?.() || 0;
        if (Math.abs(local - target) > 0.5) {
          lastCollabSeekRef.current = now;
          ytPlayerRef.current?.seekTo?.(target);
        }
      }
    },
    onPause: () => setIsPlaying(false),
    onBuffering: () => setIsBuffering(true),
    onTimeUpdate: (t) => setCurrentTime(t),
    onDuration: (d) => setDuration(d),
    onEnded: () => {
      if (endingGuardRef.current) return;
      endingGuardRef.current = true;
      setTimeout(() => {
        endingGuardRef.current = false;
      }, 1000);
      if (currentTrack) {
        listeningHistoryService.recordCompletion(currentTrack, duration);
      }
      playNextRef.current?.();
    },
    onError: () => {
      setIsBuffering(false);
      const badId = currentTrack?.videoId;
      if (badId) {
        queueRemoveById(badId);
        listeningHistoryService.excludeTrack(badId);
        const dropBad = (list) => list.filter((t) => t.videoId !== badId);
        setHomeSections((secs) =>
          secs
            .map((s) => ({ ...s, items: dropBad(s.items) }))
            .filter((s) => s.items.length > 0)
        );
        setRecommendedSections((secs) =>
          secs
            .map((s) => ({ ...s, items: dropBad(s.items) }))
            .filter((s) => s.items.length > 0)
        );
        setRecentTracks((prev) => dropBad(prev));
      }
      showToast('Track unavailable, skipping...');
      playNextRef.current?.();
    }
  });
  ytPlayerRef.current = ytPlayer;

  // Play a track
  const playTrack = useCallback(
    async (track, contextList = null) => {
      if (!track) return;
      if (!track.videoId && track.browseId) {
        openCollection(track.browseId);
        return;
      }
      if (!track.videoId) return;

      if (!canControlCollab) {
        showToast('Only the host or authorized devices can change playback');
        return;
      }

      if (currentTrack?.videoId === track.videoId) {
        if (isPlaying) {
          ytPlayer.pause();
          sendCollabAction({ type: 'pause', position: currentTime });
        } else {
          ytPlayer.play();
          sendCollabAction({ type: 'play', position: currentTime });
        }
        return;
      }

      setCurrentTrack(track);
      setIsBuffering(true);
      setCurrentTime(0);
      setDuration(track.duration || 0);
      listeningHistoryService.recordPlayStart(track);

      // Update recent tracks
      setRecentTracks((prev) => {
        const filtered = prev.filter((t) => t.videoId !== track.videoId);
        return [track, ...filtered].slice(0, 30);
      });

      // Priority queue: explicit context vs single song + useMusicRecommendations
      const nextQueue = setFromContext(track, contextList);

      ytPlayer.loadAndPlay(track.videoId);
      sendCollabAction({ type: 'track', track, queue: nextQueue });
    },
    [canControlCollab, currentTrack?.videoId, currentTime, isPlaying, openCollection, sendCollabAction, setFromContext, showToast, ytPlayer]
  );

  const togglePlay = useCallback(() => {
    if (!currentTrack) return;
    if (!canControlCollab) {
      showToast('Only the host or authorized devices can control playback');
      return;
    }
    if (isPlaying) {
      ytPlayer.pause();
      sendCollabAction({ type: 'pause', position: currentTime });
    } else {
      ytPlayer.play();
      sendCollabAction({ type: 'play', position: currentTime });
    }
  }, [canControlCollab, currentTrack, currentTime, isPlaying, sendCollabAction, showToast, ytPlayer]);

  const playNext = useCallback(() => {
    if (!currentTrack || queue.length === 0) return;
    if (!canControlCollab) return;

    // Record skip if user manually skipped early (< 30% of song)
    if (duration > 15 && currentTime < duration * 0.3 && !endingGuardRef.current) {
      listeningHistoryService.recordSkip(currentTrack, currentTime);
    }

    if (repeat === 'one') {
      ytPlayer.seekTo(0);
      ytPlayer.play();
      sendCollabAction({ type: 'seek', position: 0 });
      return;
    }

    const idx = queue.findIndex((t) => t.videoId === currentTrack.videoId);

    if (shuffle && queue.length > 1) {
      let randIdx = Math.floor(Math.random() * queue.length);
      if (randIdx === idx) randIdx = (idx + 1) % queue.length;
      playTrack(queue[randIdx], queue);
      return;
    }

    if (idx >= 0 && idx + 1 < queue.length) {
      playTrack(queue[idx + 1], queue);
    } else if (repeat === 'all' && queue.length > 0) {
      playTrack(queue[0], queue);
    } else {
      setIsPlaying(false);
    }
  }, [canControlCollab, currentTime, currentTrack, duration, queue, repeat, shuffle, playTrack, sendCollabAction, ytPlayer]);

  playNextRef.current = playNext;

  const playPrev = useCallback(() => {
    if (!canControlCollab) {
      showToast('Only the host or authorized devices can control playback');
      return;
    }
    if (currentTime > 3) {
      ytPlayer.seekTo(0);
      setCurrentTime(0);
      sendCollabAction({ type: 'seek', position: 0 });
      return;
    }
    if (!currentTrack || queue.length === 0) return;
    const idx = queue.findIndex((t) => t.videoId === currentTrack.videoId);
    if (idx > 0) {
      playTrack(queue[idx - 1], queue);
    } else if (repeat === 'all') {
      playTrack(queue[queue.length - 1], queue);
    }
  }, [canControlCollab, currentTime, currentTrack, queue, repeat, playTrack, sendCollabAction, showToast, ytPlayer]);

  const handleSeek = useCallback(
    (time) => {
      if (!canControlCollab) {
        showToast('Only the host or authorized devices can seek');
        return;
      }
      ytPlayer.seekTo(time);
      setCurrentTime(time);
      sendCollabAction({ type: 'seek', position: time });
    },
    [canControlCollab, sendCollabAction, showToast, ytPlayer]
  );

  // Media Session API for OS/lock-screen/headphone controls + background position state
  useEffect(() => {
    if (!('mediaSession' in navigator) || !currentTrack) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album?.name || 'Xncoder Music Player',
      artwork: currentTrack.thumbnail
        ? [{ src: currentTrack.thumbnail, sizes: '512x512', type: 'image/jpeg' }]
        : []
    });
    navigator.mediaSession.setActionHandler('play', () => ytPlayer.play());
    navigator.mediaSession.setActionHandler('pause', () => ytPlayer.pause());
    navigator.mediaSession.setActionHandler('previoustrack', playPrev);
    navigator.mediaSession.setActionHandler('nexttrack', playNext);
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (Number.isFinite(details.seekTime)) {
        handleSeek(details.seekTime);
      }
    });
  }, [currentTrack, playPrev, playNext, handleSeek, ytPlayer]);

  useEffect(() => {
    if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
    if (!currentTrack || !Number.isFinite(duration) || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: 1,
        position: Math.min(currentTime, duration)
      });
    } catch {
      // ignore
    }
  }, [currentTrack, currentTime, duration]);

  // Keyboard shortcuts for desktop/laptop
  useEffect(() => {
    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') {
        if (e.key === 'Escape') document.activeElement.blur();
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowRight') {
        handleSeek(Math.min(duration, currentTime + 5));
      } else if (e.key === 'ArrowLeft') {
        handleSeek(Math.max(0, currentTime - 5));
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((m) => !m);
      } else if (e.key === '/') {
        e.preventDefault();
        setNav('search');
        setTimeout(() => searchInputRef.current?.focus(), 50);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [togglePlay, handleSeek, duration, currentTime]);

  // Library actions
  const toggleLike = useCallback(
    (track) => {
      if (!track?.videoId) return;
      setLikedTracks((prev) => {
        const exists = prev.some((t) => t.videoId === track.videoId);
        if (exists) {
          showToast('Removed from Liked Songs');
          return prev.filter((t) => t.videoId !== track.videoId);
        }
        showToast('Added to Liked Songs');
        return [track, ...prev];
      });
    },
    [showToast]
  );

  const addToQueue = useCallback(
    (track) => {
      if (!track?.videoId) return;
      const added = queueAdd(track);
      if (!added) {
        showToast('Already in queue');
        return;
      }
      showToast(`Added "${track.title}" to queue`);
      sendCollabAction({ type: 'queue_add', track });
    },
    [queueAdd, sendCollabAction, showToast]
  );

  const playNextInQueue = useCallback(
    (track) => {
      if (!track?.videoId) return;
      queuePlayNext(track, currentTrack?.videoId);
      showToast(`"${track.title}" will play next`);
      sendCollabAction({ type: 'queue_next', track });
    },
    [currentTrack?.videoId, queuePlayNext, sendCollabAction, showToast]
  );

  const moveQueueItem = useCallback(
    (fromIdx, toIdx) => {
      if (!canControlCollab) {
        showToast('Only host or authorized devices can reorder queue');
        return;
      }
      queueMoveItem(fromIdx, toIdx);
      const copy = [...queue];
      if (toIdx >= 0 && toIdx < copy.length) {
        const [moved] = copy.splice(fromIdx, 1);
        copy.splice(toIdx, 0, moved);
        sendCollabAction({ type: 'queue_set', queue: copy });
      }
    },
    [canControlCollab, queue, queueMoveItem, sendCollabAction, showToast]
  );

  const removeQueueItem = useCallback(
    (idx) => {
      if (!canControlCollab) {
        showToast('Only host or authorized devices can edit queue');
        return;
      }
      queueRemoveItem(idx);
      sendCollabAction({ type: 'queue_remove', index: idx });
    },
    [canControlCollab, queueRemoveItem, sendCollabAction, showToast]
  );

  const clearQueue = useCallback(() => {
    if (!canControlCollab) {
      showToast('Only host or authorized devices can clear queue');
      return;
    }
    clearUpcoming(currentTrack);
    sendCollabAction({ type: 'queue_set', queue: currentTrack ? [currentTrack] : [] });
    showToast('Cleared upcoming queue');
  }, [canControlCollab, clearUpcoming, currentTrack, sendCollabAction, showToast]);

  const handleDislikeTrack = useCallback(
    (track) => {
      if (!track?.videoId) return;
      const disliked = listeningHistoryService.toggleDislike(track);
      if (disliked) {
        queueRemoveById(track.videoId);
        showToast(`Disliked "${track.title}" — excluded from recommendations`);
        if (currentTrack?.videoId === track.videoId) {
          playNextRef.current?.();
        }
      } else {
        showToast('Removed dislike');
      }
    },
    [currentTrack?.videoId, queueRemoveById, showToast]
  );

  const handleExcludeArtist = useCallback(
    (artist) => {
      if (!artist) return;
      listeningHistoryService.excludeArtist(artist);
      showToast(`Excluded "${artist}" from recommendations`);
      refreshRecommendations();
    },
    [refreshRecommendations, showToast]
  );

  const handleClearHistory = useCallback(() => {
    listeningHistoryService.clearHistory();
    setRecentTracks([]);
    showToast('Cleared listening history');
  }, [showToast]);

  const startRadio = useCallback(
    async (track) => {
      if (!track?.videoId) return;
      showToast(`Starting radio for "${track.title}"...`);
      try {
        const q = encodeURIComponent(`${track.title || ''} ${track.artist || ''}`.trim());
        const res = await fetch(`/api/upnext/${encodeURIComponent(track.videoId)}?q=${q}`);
        const data = await res.json();
        const radioList = [track, ...(data.items || [])];
        playTrack(track, radioList);
      } catch {
        playTrack(track);
      }
    },
    [playTrack, showToast]
  );

  const createCollabRoom = useCallback(async () => {
    await createCollabPeerRoom({
      currentTrack,
      isPlaying,
      position: currentTime,
      queue
    });
  }, [createCollabPeerRoom, currentTime, currentTrack, isPlaying, queue]);

  const joinCollabRoom = useCallback(
    async (roomId) => {
      needsInitialSyncRef.current = true;
      await joinCollabPeerRoom(roomId);
    },
    [joinCollabPeerRoom]
  );

  const toggleCollabControl = useCallback(
    (targetClientId, allow) => {
      sendCollabAction({
        type: allow ? 'grant_control' : 'revoke_control',
        targetClientId
      });
    },
    [sendCollabAction]
  );

  // Auto-join ?room=CODE from URL if present
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      joinCollabRoom(roomParam.toUpperCase()).catch(() => {});
    }
  }, []);

  const createPlaylist = useCallback(
    (name, initialTrack = null) => {
      const newPl = {
        id: `pl_${Date.now()}`,
        name,
        tracks: initialTrack ? [initialTrack] : []
      };
      setPlaylists((prev) => [newPl, ...prev]);
      showToast(`Created playlist "${name}"`);
    },
    [showToast]
  );

  const toggleTrackInPlaylist = useCallback(
    (playlistId, track) => {
      setPlaylists((prev) =>
        prev.map((pl) => {
          if (pl.id !== playlistId) return pl;
          const exists = pl.tracks.some((t) => t.videoId === track.videoId);
          showToast(exists ? `Removed from "${pl.name}"` : `Added to "${pl.name}"`);
          return {
            ...pl,
            tracks: exists
              ? pl.tracks.filter((t) => t.videoId !== track.videoId)
              : [...pl.tracks, track]
          };
        })
      );
    },
    [showToast]
  );

  const deletePlaylist = useCallback(
    (playlistId) => {
      setPlaylists((prev) => prev.filter((p) => p.id !== playlistId));
      if (selectedPlaylistId === playlistId) setSelectedPlaylistId(null);
      showToast('Playlist deleted');
    },
    [selectedPlaylistId, showToast]
  );

  const playAll = useCallback(
    (list) => {
      const playable = list.filter((t) => t.videoId);
      if (playable.length === 0) return;
      playTrack(playable[0], playable);
    },
    [playTrack]
  );

  const shuffleAll = useCallback(
    (list) => {
      const playable = [...list.filter((t) => t.videoId)];
      if (playable.length === 0) return;
      for (let i = playable.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [playable[i], playable[j]] = [playable[j], playable[i]];
      }
      setShuffle(true);
      playTrack(playable[0], playable);
    },
    [playTrack]
  );

  const cycleRepeat = () => {
    setRepeat((r) => (r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'));
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const selectedPlaylist = playlists.find((p) => p.id === selectedPlaylistId) || null;

  return (
    <div className="app-shell">
      <div
        id="yt-player-host"
        style={{
          position: 'fixed',
          bottom: 0,
          right: 0,
          width: 200,
          height: 200,
          opacity: 0.001,
          pointerEvents: 'none',
          zIndex: -1
        }}
      />

      {/* Left Sidebar (Desktop/Laptop/Tablet Rail) */}
      <aside className="sidebar">
        <div className="brand" onClick={() => { setNav('home'); setActiveCollection(null); }}>
          <img src={xncoderHeader} alt="Xncoder Music Player" className="brand__header-img" />
          <img src={xncoderIcon} alt="Xncoder" className="brand__icon-img" />
        </div>

        <nav className="sidebar__nav">
          <button
            type="button"
            className={`nav-item ${nav === 'home' && !activeCollection ? 'is-active' : ''}`}
            onClick={() => { setNav('home'); setActiveCollection(null); }}
          >
            <Home size={20} />
            <span>Home</span>
          </button>
          <button
            type="button"
            className={`nav-item ${nav === 'search' && !activeCollection ? 'is-active' : ''}`}
            onClick={() => {
              setNav('search');
              setActiveCollection(null);
              setTimeout(() => searchInputRef.current?.focus(), 60);
            }}
          >
            <Search size={20} />
            <span>Search</span>
          </button>
          <button
            type="button"
            className={`nav-item ${nav === 'library' && !activeCollection ? 'is-active' : ''}`}
            onClick={() => { setNav('library'); setActiveCollection(null); setSelectedPlaylistId(null); }}
          >
            <Library size={20} />
            <span>Library</span>
          </button>
        </nav>

        <div className="sidebar__section hide-tablet">
          <div className="sidebar__heading">
            <span>Playlists</span>
            <button
              type="button"
              className="icon-btn"
              title="New Playlist"
              onClick={() => {
                const name = window.prompt('New playlist name:');
                if (name?.trim()) createPlaylist(name.trim());
              }}
            >
              <Plus size={16} />
            </button>
          </div>

          <button
            type="button"
            className="sidebar__pl-item"
            onClick={() => {
              setNav('library');
              setActiveCollection(null);
              setSelectedPlaylistId('__liked__');
            }}
          >
            <Heart size={15} className="accent-text" />
            <span>Liked Songs ({likedTracks.length})</span>
          </button>

          {playlists.map((pl) => (
            <button
              key={pl.id}
              type="button"
              className={`sidebar__pl-item ${selectedPlaylistId === pl.id && nav === 'library' ? 'is-active' : ''}`}
              onClick={() => {
                setNav('library');
                setActiveCollection(null);
                setSelectedPlaylistId(pl.id);
              }}
            >
              <Music2 size={15} />
              <span>{pl.name}</span>
            </button>
          ))}
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="main-area">
        {/* Top Search Header (Sticky) */}
        <header className="top-bar">
          <div className="brand brand--mobile" onClick={() => { setNav('home'); setActiveCollection(null); }}>
            <img src={xncoderIcon} alt="Xncoder" className="brand__mobile-icon" />
          </div>

          <div className="search-box-wrap">
            <form
              className="search-box"
              onSubmit={(e) => {
                e.preventDefault();
                executeSearch(searchQuery);
              }}
            >
              <Search size={18} className="search-box__icon" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search songs, artists, albums..."
                value={searchQuery}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setShowSuggestions(true);
                }}
              />
              {!searchQuery && <kbd className="search-kbd hide-xs">/</kbd>}
              {searchQuery && (
                <button
                  type="button"
                  className="icon-btn search-clear-btn"
                  onClick={() => {
                    setSearchQuery('');
                    setSuggestions([]);
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </form>

            {showSuggestions && suggestions.length > 0 && (
              <div className="suggestions-dropdown">
                {suggestions.map((sug, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className="suggestion-item"
                    onMouseDown={() => {
                      setSearchQuery(sug);
                      executeSearch(sug);
                    }}
                  >
                    <Search size={14} />
                    <span>{sug}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            className={`collab-pill ${collabRoom ? 'is-active' : ''}`}
            onClick={() => setCollabModalOpen(true)}
            title="Collab Play (Listen Together)"
          >
            <Users size={16} />
            <span className="hide-xs">
              {collabRoom ? `${collabRoom.id} (${collabRoom.listeners})` : 'Collab'}
            </span>
          </button>

          <button
            type="button"
            className={`icon-btn queue-toggle-btn ${rightPanelOpen ? 'is-accent' : ''}`}
            onClick={() => setRightPanelOpen((o) => !o)}
            title="Toggle Queue & Lyrics"
            aria-label="Toggle Queue & Lyrics"
          >
            <ListMusic size={20} />
          </button>
        </header>

        <div className="main-scroll">
          {activeCollection ? (
            <CollectionView
              collection={activeCollection}
              loading={collectionLoading}
              currentTrack={currentTrack}
              isPlaying={isPlaying}
              likedIds={likedIds}
              onBack={() => setActiveCollection(null)}
              onPlayTrack={playTrack}
              onPlayAll={playAll}
              onShuffleAll={shuffleAll}
              onToggleLike={toggleLike}
              onAddToQueue={addToQueue}
              onOpenPlaylistModal={setPlaylistModalTrack}
            />
          ) : nav === 'home' ? (
            <div className="view-section">
              {/* Mood / Quick Pick Chips */}
              <div className="chip-row">
                {MOOD_CHIPS.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    className="mood-chip"
                    onClick={() => {
                      setSearchQuery(chip.query);
                      executeSearch(chip.query, 'song');
                    }}
                  >
                    {chip.label}
                  </button>
                ))}
              </div>

              {recommendedSections.map((section, sIdx) => (
                <section key={`rec-${sIdx}`} className="feed-section">
                  <div className="section-header">
                    <h2>{section.title}</h2>
                  </div>
                  <div className="card-grid">
                    {section.items.slice(0, 12).map((item, iIdx) => (
                      <div
                        key={`${item.id}-${iIdx}`}
                        className={`media-card ${currentTrack?.videoId === item.videoId ? 'is-active' : ''}`}
                        onClick={() => playTrack(item, section.items)}
                      >
                        <div className="media-card__art-wrap">
                          <img src={item.thumbnail} alt={item.title} loading="lazy" />
                          <span className="media-card__play">
                            {currentTrack?.videoId === item.videoId && isPlaying ? (
                              <Pause size={20} fill="currentColor" />
                            ) : (
                              <Play size={20} fill="currentColor" />
                            )}
                          </span>
                        </div>
                        <div className="media-card__title">{item.title}</div>
                        <div className="media-card__sub">{item.artist}</div>
                      </div>
                    ))}
                  </div>
                </section>
              ))}

              {homeLoading ? (
                <div className="feed-section">
                  <div className="skeleton-title" />
                  <div className="card-grid">
                    {Array.from({ length: 8 }).map((_, i) => (
                      <div key={i} className="skeleton-card" />
                    ))}
                  </div>
                </div>
              ) : homeError ? (
                <div className="empty-state">
                  <Disc3 size={42} />
                  <h3>Could not load YouTube Music feed</h3>
                  <p className="muted-text">{homeError}</p>
                  <button type="button" className="btn-primary" onClick={fetchHome}>
                    Retry
                  </button>
                </div>
              ) : (
                homeSections.map((section, sIdx) => (
                  <section key={sIdx} className="feed-section">
                    <div className="section-header">
                      <h2>{section.title}</h2>
                    </div>
                    <div className="card-grid">
                      {section.items.slice(0, 12).map((item, iIdx) => (
                        <div
                          key={`${item.id}-${iIdx}`}
                          className={`media-card ${currentTrack?.videoId && currentTrack?.videoId === item.videoId ? 'is-active' : ''}`}
                          onClick={() => playTrack(item, section.items.filter((x) => x.videoId))}
                        >
                          <div className="media-card__art-wrap">
                            <img src={item.thumbnail} alt={item.title} loading="lazy" />
                            <span className="media-card__play">
                              {currentTrack?.videoId === item.videoId && isPlaying ? (
                                <Pause size={20} fill="currentColor" />
                              ) : (
                                <Play size={20} fill="currentColor" />
                              )}
                            </span>
                          </div>
                          <div className="media-card__title">{item.title}</div>
                          <div className="media-card__sub">{item.artist}</div>
                        </div>
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          ) : nav === 'search' ? (
            <div className="view-section">
              <div className="filter-pills">
                {[
                  { id: 'song', label: 'Songs' },
                  { id: 'video', label: 'Videos' },
                  { id: 'album', label: 'Albums' },
                  { id: 'playlist', label: 'Playlists' }
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`filter-pill ${searchType === f.id ? 'is-active' : ''}`}
                    onClick={() => {
                      setSearchType(f.id);
                      if (searchQuery.trim()) executeSearch(searchQuery, f.id);
                    }}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {searchLoading ? (
                <div className="skeleton-list">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="skeleton-row" />
                  ))}
                </div>
              ) : searchResults.length === 0 ? (
                <div className="empty-state">
                  <Search size={42} />
                  <h3>{searchQuery ? 'No results found' : 'Search YouTube Music'}</h3>
                  <p className="muted-text">
                    Find songs, artists, albums, and playlists powered by youtubei.js
                  </p>
                </div>
              ) : searchType === 'album' || searchType === 'playlist' ? (
                <div className="card-grid">
                  {searchResults.map((item, idx) => (
                    <div
                      key={`${item.id}-${idx}`}
                      className="media-card"
                      onClick={() => openCollection(item.browseId || item.id)}
                    >
                      <div className="media-card__art-wrap">
                        <img src={item.thumbnail} alt={item.title} loading="lazy" />
                        <span className="media-card__play">
                          <Play size={20} fill="currentColor" />
                        </span>
                      </div>
                      <div className="media-card__title">{item.title}</div>
                      <div className="media-card__sub">{item.artist}</div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="track-list">
                  {searchResults.map((track, idx) => (
                    <TrackRow
                      key={`${track.videoId || track.id}-${idx}`}
                      track={track}
                      index={idx}
                      isActive={currentTrack?.videoId === track.videoId}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.videoId)}
                      onPlay={(t) => playTrack(t)}
                      onToggleLike={toggleLike}
                      onPlayNext={playNextInQueue}
                      onAddToQueue={addToQueue}
                      onStartRadio={startRadio}
                      onOpenPlaylistModal={setPlaylistModalTrack}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : nav === 'library' ? (
            <div className="view-section">
              {selectedPlaylistId === '__liked__' ? (
                <>
                  <div className="section-header">
                    <h2>Liked Songs ({likedTracks.length})</h2>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => playAll(likedTracks)}
                        disabled={likedTracks.length === 0}
                      >
                        <Play size={16} fill="currentColor" /> Play All
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setSelectedPlaylistId(null)}
                      >
                        All Library
                      </button>
                    </div>
                  </div>
                  {likedTracks.length === 0 ? (
                    <p className="muted-text">Tap the heart icon on any song to save it here.</p>
                  ) : (
                    <div className="track-list">
                      {likedTracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.videoId}-${idx}`}
                          track={track}
                          index={idx}
                          isActive={currentTrack?.videoId === track.videoId}
                          isPlaying={isPlaying}
                          isLiked
                          onPlay={(t) => playTrack(t, likedTracks)}
                          onToggleLike={toggleLike}
                          onAddToQueue={addToQueue}
                          onOpenPlaylistModal={setPlaylistModalTrack}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : selectedPlaylist ? (
                <>
                  <div className="section-header">
                    <div>
                      <h2>{selectedPlaylist.name}</h2>
                      <p className="muted-text">{selectedPlaylist.tracks.length} songs</p>
                    </div>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => playAll(selectedPlaylist.tracks)}
                        disabled={selectedPlaylist.tracks.length === 0}
                      >
                        <Play size={16} fill="currentColor" /> Play
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => deletePlaylist(selectedPlaylist.id)}
                      >
                        <Trash2 size={16} />
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={() => setSelectedPlaylistId(null)}
                      >
                        Back
                      </button>
                    </div>
                  </div>
                  {selectedPlaylist.tracks.length === 0 ? (
                    <p className="muted-text">This playlist is empty.</p>
                  ) : (
                    <div className="track-list">
                      {selectedPlaylist.tracks.map((track, idx) => (
                        <TrackRow
                          key={`${track.videoId}-${idx}`}
                          track={track}
                          index={idx}
                          isActive={currentTrack?.videoId === track.videoId}
                          isPlaying={isPlaying}
                          isLiked={likedIds.has(track.videoId)}
                          onPlay={(t) => playTrack(t, selectedPlaylist.tracks)}
                          onToggleLike={toggleLike}
                          onAddToQueue={addToQueue}
                          onRemove={() => toggleTrackInPlaylist(selectedPlaylist.id, track)}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="section-header">
                    <h2>Your Library</h2>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn-secondary"
                        onClick={handleClearHistory}
                        title="Clear listening history & personalization"
                      >
                        <Trash2 size={15} /> Clear History
                      </button>
                      <button
                        type="button"
                        className="btn-primary"
                        onClick={() => {
                          const name = window.prompt('New playlist name:');
                          if (name?.trim()) createPlaylist(name.trim());
                        }}
                      >
                        <Plus size={16} /> New Playlist
                      </button>
                    </div>
                  </div>

                  <div className="library-grid">
                    <div
                      className="library-card library-card--liked"
                      onClick={() => setSelectedPlaylistId('__liked__')}
                    >
                      <Heart size={28} fill="currentColor" />
                      <div>
                        <h3>Liked Songs</h3>
                        <p>{likedTracks.length} songs</p>
                      </div>
                    </div>

                    {playlists.map((pl) => (
                      <div
                        key={pl.id}
                        className="library-card"
                        onClick={() => setSelectedPlaylistId(pl.id)}
                      >
                        <Music2 size={28} />
                        <div>
                          <h3>{pl.name}</h3>
                          <p>{pl.tracks.length} songs</p>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          ) : (
            /* Mobile Queue Tab */
            <div className="view-section">
              <div className="section-header">
                <h2>Queue ({queue.length})</h2>
                <div className="row-actions">
                  <button
                    type="button"
                    className={`filter-pill ${autoplay ? 'is-active' : ''}`}
                    onClick={() => setAutoplay((a) => !a)}
                  >
                    Autoplay {autoplay ? 'On' : 'Off'}
                  </button>
                  {queue.length > 1 && (
                    <button type="button" className="btn-secondary" onClick={clearQueue}>
                      Clear
                    </button>
                  )}
                </div>
              </div>
              {queue.length === 0 ? (
                <p className="muted-text">Play a song to start your queue.</p>
              ) : (
                <div className="track-list">
                  {queue.map((track, idx) => (
                    <TrackRow
                      key={`${track.videoId}-${idx}`}
                      track={track}
                      index={idx}
                      isActive={currentTrack?.videoId === track.videoId}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.videoId)}
                      onPlay={(t) => playTrack(t, queue)}
                      onToggleLike={toggleLike}
                      onMoveUp={idx > 0 ? () => moveQueueItem(idx, idx - 1) : undefined}
                      onMoveDown={idx < queue.length - 1 ? () => moveQueueItem(idx, idx + 1) : undefined}
                      onRemove={() => removeQueueItem(idx)}
                      onOpenPlaylistModal={setPlaylistModalTrack}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </main>

      {/* Right Docked Queue & Lyrics Panel (Desktop / Toggleable Drawer) */}
      {rightPanelOpen && (
        <aside className="right-panel">
          <div className="right-panel__header">
            <div className="right-panel__tabs">
              <button
                type="button"
                className={`np-tab ${rightTab === 'queue' ? 'is-active' : ''}`}
                onClick={() => setRightTab('queue')}
              >
                <ListMusic size={15} /> Queue
              </button>
              <button
                type="button"
                className={`np-tab ${rightTab === 'foryou' ? 'is-active' : ''}`}
                onClick={() => setRightTab('foryou')}
              >
                <Sparkles size={15} /> For You
              </button>
              <button
                type="button"
                className={`np-tab ${rightTab === 'lyrics' ? 'is-active' : ''}`}
                onClick={() => setRightTab('lyrics')}
              >
                <Mic2 size={15} /> Lyrics
              </button>
            </div>
            <button
              type="button"
              className="icon-btn"
              onClick={() => setRightPanelOpen(false)}
              aria-label="Close panel"
            >
              <X size={18} />
            </button>
          </div>

          <div className="right-panel__body">
            {rightTab === 'queue' ? (
              queue.length === 0 ? (
                <p className="muted-text center-text" style={{ marginTop: 40 }}>
                  Queue is empty. Pick any track to start listening.
                </p>
              ) : (
                <>
                  <div className="queue-toolbar">
                    <button
                      type="button"
                      className={`queue-chip ${autoplay ? 'is-active' : ''}`}
                      onClick={() => setAutoplay((a) => !a)}
                    >
                      <Radio size={13} /> Autoplay {autoplay ? 'On' : 'Off'}
                    </button>
                    <div className="row-actions">
                      {queue.length > 2 && (
                        <button
                          type="button"
                          className="queue-chip"
                          onClick={() => shuffleUpcoming(currentTrack?.videoId)}
                          title="Shuffle upcoming queue"
                        >
                          <Shuffle size={12} /> Shuffle
                        </button>
                      )}
                      {queue.length > 1 && (
                        <button type="button" className="queue-chip" onClick={clearQueue}>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  {queue.map((track, idx) => (
                    <TrackRow
                      key={`${track.videoId}-${idx}`}
                      track={track}
                      index={idx}
                      isActive={currentTrack?.videoId === track.videoId}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.videoId)}
                      badge={
                        track._queueSource === 'playNext'
                          ? 'Next'
                          : track._queueSource === 'recommended'
                            ? 'Auto'
                            : null
                      }
                      draggable
                      onDragStart={() => {
                        dragIdxRef.current = idx;
                      }}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdxRef.current !== null && dragIdxRef.current !== idx) {
                          moveQueueItem(dragIdxRef.current, idx);
                        }
                        dragIdxRef.current = null;
                      }}
                      onPlay={(t) => playTrack(t, queue)}
                      onToggleLike={toggleLike}
                      onMoveUp={idx > 0 ? () => moveQueueItem(idx, idx - 1) : undefined}
                      onMoveDown={idx < queue.length - 1 ? () => moveQueueItem(idx, idx + 1) : undefined}
                      onDislike={handleDislikeTrack}
                      onRemove={() => removeQueueItem(idx)}
                      onOpenPlaylistModal={setPlaylistModalTrack}
                    />
                  ))}
                </>
              )
            ) : rightTab === 'foryou' ? (
              sideRecsLoading ? (
                <div className="center-loader">
                  <Loader2 size={24} className="spin" />
                </div>
              ) : sideRecs.length === 0 ? (
                <p className="muted-text center-text" style={{ marginTop: 40 }}>
                  Play a song to get personalized recommendations here.
                </p>
              ) : (
                <>
                  <div className="queue-toolbar">
                    <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                      Ranked for you
                    </span>
                    <button
                      type="button"
                      className="queue-chip"
                      onClick={refreshRecommendations}
                      title="Refresh recommendations"
                    >
                      <RefreshCw size={12} /> Refresh
                    </button>
                  </div>
                  {sideRecs.map((track, idx) => (
                    <TrackRow
                      key={`${track.videoId}-${idx}`}
                      track={track}
                      index={idx}
                      isActive={currentTrack?.videoId === track.videoId}
                      isPlaying={isPlaying}
                      isLiked={likedIds.has(track.videoId)}
                      badge={track.recommendationReason || null}
                      onPlay={(t) => playTrack(t)}
                      onToggleLike={toggleLike}
                      onPlayNext={playNextInQueue}
                      onAddToQueue={addToQueue}
                      onDislike={handleDislikeTrack}
                      onExcludeArtist={handleExcludeArtist}
                      onOpenPlaylistModal={setPlaylistModalTrack}
                    />
                  ))}
                </>
              )
            ) : (
              <LyricsView
                lyrics={lyrics}
                loading={lyricsLoading}
                currentTime={currentTime}
                duration={duration}
                hasTrack={Boolean(currentTrack)}
              />
            )}
          </div>
        </aside>
      )}

      {/* Persistent Player Bar (Desktop/Laptop/Tablet + Floating Mini-Player on Mobile) */}
      <footer
        className={`player-bar ${currentTrack ? 'has-track' : ''}`}
        onClick={(e) => {
          if (window.innerWidth < 768 && currentTrack && !e.target.closest('button, input')) {
            setNowPlayingOpen(true);
          }
        }}
      >
        {/* Top thin progress bar for mobile mini-player */}
        <div className="player-bar__mobile-progress" style={{ width: `${progressPct}%` }} />

        <div className="player-bar__left">
          {currentTrack ? (
            <>
              <img
                src={currentTrack.thumbnailSmall || currentTrack.thumbnail}
                alt={currentTrack.title}
                className="player-bar__art"
                onClick={() => {
                  if (window.innerWidth < 768) setNowPlayingOpen(true);
                }}
              />
              <div
                className="player-bar__meta"
                onClick={() => {
                  if (window.innerWidth < 768) setNowPlayingOpen(true);
                }}
              >
                <div className="player-bar__title">{currentTrack.title}</div>
                <div className="player-bar__artist">{currentTrack.artist}</div>
              </div>
              <button
                type="button"
                className={`icon-btn hide-xs ${likedIds.has(currentTrack.videoId) ? 'is-liked' : ''}`}
                onClick={() => toggleLike(currentTrack)}
                aria-label="Like"
              >
                <Heart size={18} fill={likedIds.has(currentTrack.videoId) ? 'currentColor' : 'none'} />
              </button>
            </>
          ) : (
            <div className="player-bar__placeholder">
              <Disc3 size={22} />
              <span>Select a song to play</span>
            </div>
          )}
        </div>

        <div className="player-bar__center">
          <div className="player-bar__controls">
            <button
              type="button"
              className={`icon-btn hide-xs ${shuffle ? 'is-accent' : ''}`}
              onClick={() => setShuffle((s) => !s)}
              aria-label="Shuffle"
            >
              <Shuffle size={17} />
            </button>
            <button
              type="button"
              className="icon-btn hide-xs"
              onClick={playPrev}
              disabled={!currentTrack}
              aria-label="Previous"
            >
              <SkipBack size={20} fill="currentColor" />
            </button>
            <button
              type="button"
              className="play-fab"
              onClick={togglePlay}
              disabled={!currentTrack}
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isBuffering ? (
                <Loader2 size={20} className="spin" />
              ) : isPlaying ? (
                <Pause size={20} fill="currentColor" />
              ) : (
                <Play size={20} fill="currentColor" style={{ marginLeft: 2 }} />
              )}
            </button>
            <button
              type="button"
              className="icon-btn"
              onClick={playNext}
              disabled={!currentTrack}
              aria-label="Next"
            >
              <SkipForward size={20} fill="currentColor" />
            </button>
            <button
              type="button"
              className={`icon-btn hide-xs ${repeat !== 'off' ? 'is-accent' : ''}`}
              onClick={cycleRepeat}
              aria-label="Repeat"
            >
              {repeat === 'one' ? <Repeat1 size={17} /> : <Repeat size={17} />}
            </button>
          </div>

          <div className="player-bar__seek hide-xs">
            <span className="time-label">{formatTime(currentTime)}</span>
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.5}
              value={currentTime}
              disabled={!currentTrack}
              onChange={(e) => handleSeek(Number(e.target.value))}
              className="seek-slider"
              style={{ '--progress': `${progressPct}%` }}
              aria-label="Seek"
            />
            <span className="time-label">{formatTime(duration)}</span>
          </div>
        </div>

        <div className="player-bar__right hide-xs">
          {currentTrack && (
            <div className="player-bar__viz hide-tablet">
              <AudioVisualizer isPlaying={isPlaying} bars={16} height={26} />
            </div>
          )}
          <button
            type="button"
            className="icon-btn"
            onClick={() => setMuted((m) => !m)}
            aria-label="Mute"
          >
            {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setMuted(false);
              setVolume(Number(e.target.value));
            }}
            className="volume-slider"
            style={{ '--progress': `${(muted ? 0 : volume) * 100}%` }}
            aria-label="Volume"
          />
          {currentTrack && (
            <button
              type="button"
              className="icon-btn hide-desktop"
              onClick={() => setNowPlayingOpen(true)}
              title="Full screen player"
              aria-label="Expand player"
            >
              <Maximize2 size={17} />
            </button>
          )}
        </div>
      </footer>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="mobile-nav">
        <button
          type="button"
          className={`mobile-nav__item ${nav === 'home' && !activeCollection ? 'is-active' : ''}`}
          onClick={() => { setNav('home'); setActiveCollection(null); }}
        >
          <Home size={20} />
          <span>Home</span>
        </button>
        <button
          type="button"
          className={`mobile-nav__item ${nav === 'search' && !activeCollection ? 'is-active' : ''}`}
          onClick={() => {
            setNav('search');
            setActiveCollection(null);
            setTimeout(() => searchInputRef.current?.focus(), 60);
          }}
        >
          <Search size={20} />
          <span>Search</span>
        </button>
        <button
          type="button"
          className={`mobile-nav__item ${nav === 'library' && !activeCollection ? 'is-active' : ''}`}
          onClick={() => { setNav('library'); setActiveCollection(null); setSelectedPlaylistId(null); }}
        >
          <Library size={20} />
          <span>Library</span>
        </button>
        <button
          type="button"
          className={`mobile-nav__item ${nav === 'queue' && !activeCollection ? 'is-active' : ''}`}
          onClick={() => { setNav('queue'); setActiveCollection(null); }}
        >
          <ListMusic size={20} />
          <span>Queue</span>
        </button>
      </nav>

      {/* Full-screen Now Playing Modal */}
      <NowPlayingModal
        open={nowPlayingOpen}
        onClose={() => setNowPlayingOpen(false)}
        track={currentTrack}
        isPlaying={isPlaying}
        isBuffering={isBuffering}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        muted={muted}
        shuffle={shuffle}
        repeat={repeat}
        isLiked={currentTrack ? likedIds.has(currentTrack.videoId) : false}
        lyrics={lyrics}
        lyricsLoading={lyricsLoading}
        queue={queue}
        likedIds={likedIds}
        onTogglePlay={togglePlay}
        onPrev={playPrev}
        onNext={playNext}
        onSeek={handleSeek}
        onVolumeChange={(v) => {
          setMuted(false);
          setVolume(v);
        }}
        onToggleMute={() => setMuted((m) => !m)}
        onToggleShuffle={() => setShuffle((s) => !s)}
        onCycleRepeat={cycleRepeat}
        onToggleLike={toggleLike}
        onOpenPlaylistModal={setPlaylistModalTrack}
        onPlayFromQueue={(t) => playTrack(t, queue)}
      />

      {/* Save to Playlist Modal */}
      <PlaylistModal
        track={playlistModalTrack}
        playlists={playlists}
        onClose={() => setPlaylistModalTrack(null)}
        onCreatePlaylist={createPlaylist}
        onToggleTrackInPlaylist={toggleTrackInPlaylist}
      />

      {/* Collab Play Modal */}
      <CollabModal
        open={collabModalOpen}
        onClose={() => setCollabModalOpen(false)}
        collabRoom={collabRoom}
        clientId={clientId}
        userName={userName}
        onChangeUserName={setUserName}
        onCreateRoom={createCollabRoom}
        onJoinRoom={joinCollabRoom}
        onLeaveRoom={leaveCollabRoom}
        onToggleControl={toggleCollabControl}
      />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
