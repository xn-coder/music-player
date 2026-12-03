import { useCallback, useEffect, useRef } from 'react';

// Tiny 0.5s silent WAV data URI to keep mobile MediaSession & audio focus alive in background
const SILENT_WAV =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

let apiPromise = null;

function loadYouTubeIframeAPI() {
  if (window.YT && window.YT.Player) {
    return Promise.resolve(window.YT);
  }
  if (!apiPromise) {
    apiPromise = new Promise((resolve) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof prev === 'function') prev();
        resolve(window.YT);
      };
      if (!document.querySelector('script[src="https://www.youtube.com/iframe_api"]')) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        document.head.appendChild(tag);
      }
    });
  }
  return apiPromise;
}

export function useYouTubePlayer({
  containerId,
  volume,
  muted,
  onPlay,
  onPause,
  onBuffering,
  onTimeUpdate,
  onDuration,
  onEnded,
  onError
}) {
  const playerRef = useRef(null);
  const readyRef = useRef(false);
  const pendingVideoRef = useRef(null);
  const shouldPlayRef = useRef(false);
  const wakeLockRef = useRef(null);
  const keepAliveAudioRef = useRef(null);
  const callbacksRef = useRef({
    onPlay,
    onPause,
    onBuffering,
    onTimeUpdate,
    onDuration,
    onEnded,
    onError
  });

  callbacksRef.current = {
    onPlay,
    onPause,
    onBuffering,
    onTimeUpdate,
    onDuration,
    onEnded,
    onError
  };

  useEffect(() => {
    let mounted = true;
    let timer = null;

    loadYouTubeIframeAPI().then((YT) => {
      if (!mounted) return;
      const el = document.getElementById(containerId);
      if (!el) return;

      const player = new YT.Player(containerId, {
        width: '200',
        height: '200',
        host: 'https://www.youtube-nocookie.com',
        playerVars: {
          autoplay: 1,
          controls: 0,
          disablekb: 1,
          enablejsapi: 1,
          fs: 0,
          iv_load_policy: 3,
          modestbranding: 1,
          origin: window.location.origin,
          playsinline: 1,
          rel: 0
        },
        events: {
          onReady: (e) => {
            if (!mounted) return;
            readyRef.current = true;
            playerRef.current = e.target;
            if (muted) e.target.mute();
            else e.target.unMute();
            e.target.setVolume(Math.round(volume * 100));

            if (pendingVideoRef.current) {
              e.target.loadVideoById(pendingVideoRef.current);
              pendingVideoRef.current = null;
            }
          },
          onStateChange: (e) => {
            if (!mounted) return;
            const state = e.data;
            if (state === YT.PlayerState.PLAYING) {
              shouldPlayRef.current = true;
              if (!keepAliveAudioRef.current) {
                const a = new Audio(SILENT_WAV);
                a.loop = true;
                a.volume = 0.01;
                keepAliveAudioRef.current = a;
              }
              keepAliveAudioRef.current.play().catch(() => {});
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'playing';
              }
              if ('wakeLock' in navigator && !wakeLockRef.current) {
                navigator.wakeLock.request('screen').then((wl) => {
                  wakeLockRef.current = wl;
                  wl.addEventListener('release', () => {
                    wakeLockRef.current = null;
                  });
                }).catch(() => {});
              }
              callbacksRef.current.onPlay?.();
              const dur = e.target.getDuration?.();
              if (Number.isFinite(dur) && dur > 0) {
                callbacksRef.current.onDuration?.(dur);
              }
            } else if (state === YT.PlayerState.PAUSED) {
              // Resist mobile browser auto-pause when minimized/backgrounded
              if (document.hidden && shouldPlayRef.current) {
                setTimeout(() => {
                  try {
                    e.target.playVideo?.();
                  } catch {
                    // ignore
                  }
                }, 120);
                return;
              }
              if ('mediaSession' in navigator) {
                navigator.mediaSession.playbackState = 'paused';
              }
              keepAliveAudioRef.current?.pause();
              wakeLockRef.current?.release?.().catch(() => {});
              wakeLockRef.current = null;
              callbacksRef.current.onPause?.();
            } else if (state === YT.PlayerState.BUFFERING) {
              callbacksRef.current.onBuffering?.();
            } else if (state === YT.PlayerState.ENDED) {
              callbacksRef.current.onEnded?.();
            }
          },
          onError: (e) => {
            if (!mounted) return;
            callbacksRef.current.onError?.(e.data);
          }
        }
      });

      playerRef.current = player;

      timer = setInterval(() => {
        const p = playerRef.current;
        if (!readyRef.current || !p || typeof p.getPlayerState !== 'function') return;
        if (p.getPlayerState() === YT.PlayerState.PLAYING) {
          const cur = p.getCurrentTime?.();
          const dur = p.getDuration?.();
          if (Number.isFinite(cur)) callbacksRef.current.onTimeUpdate?.(cur);
          if (Number.isFinite(dur) && dur > 0) callbacksRef.current.onDuration?.(dur);
        }
      }, 250);
    });

    return () => {
      mounted = false;
      if (timer) clearInterval(timer);
      readyRef.current = false;
      try {
        playerRef.current?.destroy?.();
      } catch {
        // ignore
      }
      playerRef.current = null;
    };
  }, [containerId]);

  // Sync volume & mute
  useEffect(() => {
    const p = playerRef.current;
    if (!readyRef.current || !p) return;
    try {
      if (muted) p.mute();
      else p.unMute();
      p.setVolume(Math.round(volume * 100));
    } catch {
      // ignore
    }
  }, [volume, muted]);

  // Resume playback if mobile browser suspends when tab is backgrounded
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && shouldPlayRef.current && readyRef.current) {
        setTimeout(() => {
          try {
            playerRef.current?.playVideo?.();
          } catch {
            // ignore
          }
        }, 150);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      keepAliveAudioRef.current?.pause();
      keepAliveAudioRef.current = null;
      wakeLockRef.current?.release?.().catch(() => {});
    };
  }, []);

  const loadAndPlay = useCallback((videoId) => {
    shouldPlayRef.current = true;
    const p = playerRef.current;
    if (readyRef.current && p && typeof p.loadVideoById === 'function') {
      p.loadVideoById(videoId);
    } else {
      pendingVideoRef.current = videoId;
    }
  }, []);

  const play = useCallback(() => {
    shouldPlayRef.current = true;
    if (readyRef.current && playerRef.current?.playVideo) {
      playerRef.current.playVideo();
    }
  }, []);

  const pause = useCallback(() => {
    shouldPlayRef.current = false;
    if (readyRef.current && playerRef.current?.pauseVideo) {
      playerRef.current.pauseVideo();
    }
  }, []);

  const seekTo = useCallback((seconds) => {
    if (readyRef.current && playerRef.current?.seekTo) {
      playerRef.current.seekTo(seconds, true);
    }
  }, []);

  const getCurrentTime = useCallback(() => {
    if (readyRef.current && playerRef.current?.getCurrentTime) {
      return playerRef.current.getCurrentTime() || 0;
    }
    return 0;
  }, []);

  const setPlaybackRate = useCallback((rate) => {
    if (readyRef.current && playerRef.current?.setPlaybackRate) {
      try {
        playerRef.current.setPlaybackRate(rate);
      } catch {
        // ignore
      }
    }
  }, []);

  return { loadAndPlay, play, pause, seekTo, getCurrentTime, setPlaybackRate };
}
