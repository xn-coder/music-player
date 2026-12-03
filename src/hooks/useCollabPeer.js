import { useCallback, useEffect, useRef, useState } from 'react';
import Peer from 'peerjs';

const PEER_PREFIX = 'xncoder-cola-';
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' }
];

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

export function useCollabPeer({
  clientId,
  userName,
  onRemoteState,
  onRemoteSync,
  onToast
}) {
  const [collabRoom, setCollabRoom] = useState(null);
  const peerRef = useRef(null);
  const hostConnsRef = useRef(new Map()); // conn -> { clientId, name }
  const guestConnRef = useRef(null);
  const hostStateRef = useRef(null);
  const isHostRef = useRef(false);

  // Clock calibration refs (for guest)
  const hostOffsetRef = useRef(0);
  const oneWayLatencyRef = useRef(0);
  const bestRttRef = useRef(Infinity);

  const callbacksRef = useRef({ onRemoteState, onRemoteSync, onToast });
  callbacksRef.current = { onRemoteState, onRemoteSync, onToast };

  const buildHostRoomSnapshot = useCallback(() => {
    const st = hostStateRef.current;
    if (!st) return null;
    const now = Date.now();
    const elapsed = st.isPlaying ? (now - st.updatedAt) / 1000 : 0;

    const participantsMap = new Map();
    participantsMap.set(clientId, {
      clientId,
      name: userName || 'Host',
      isHost: true,
      canControl: true
    });
    for (const info of hostConnsRef.current.values()) {
      if (!info?.clientId) continue;
      participantsMap.set(info.clientId, {
        clientId: info.clientId,
        name: info.name || 'Listener',
        isHost: false,
        canControl: st.allowedControllers.includes(info.clientId)
      });
    }

    return {
      id: st.id,
      hostId: st.hostId,
      hostName: st.hostName,
      currentTrack: st.currentTrack,
      isPlaying: st.isPlaying,
      position: Math.max(0, st.position + elapsed),
      updatedAt: now,
      queue: st.queue,
      listeners: participantsMap.size,
      participants: Array.from(participantsMap.values()),
      allowedControllers: [...st.allowedControllers]
    };
  }, [clientId, userName]);

  const broadcastHostState = useCallback(() => {
    const snapshot = buildHostRoomSnapshot();
    if (!snapshot) return;
    setCollabRoom(snapshot);
    const msg = { type: 'state', room: snapshot };
    for (const conn of hostConnsRef.current.keys()) {
      if (conn.open) {
        try {
          conn.send(msg);
        } catch {
          // ignore
        }
      }
    }
  }, [buildHostRoomSnapshot]);

  const applyHostAction = useCallback(
    (senderId, payload) => {
      const st = hostStateRef.current;
      if (!st || !payload) return;
      const { type, track, position, queue, index, addedBy, targetClientId } = payload;
      const now = Date.now();
      const elapsed = st.isPlaying ? (now - st.updatedAt) / 1000 : 0;
      const livePos = Math.max(0, st.position + elapsed);

      if (type === 'grant_control' && senderId === st.hostId && targetClientId) {
        if (!st.allowedControllers.includes(targetClientId)) {
          st.allowedControllers.push(targetClientId);
        }
        broadcastHostState();
        return;
      }
      if (type === 'revoke_control' && senderId === st.hostId && targetClientId) {
        st.allowedControllers = st.allowedControllers.filter((id) => id !== targetClientId);
        broadcastHostState();
        return;
      }

      const canControl = senderId === st.hostId || st.allowedControllers.includes(senderId);
      const playbackActions = new Set(['track', 'play', 'pause', 'seek', 'queue_remove', 'queue_set']);
      if (playbackActions.has(type) && !canControl) {
        return;
      }

      switch (type) {
        case 'track':
          if (track?.videoId) {
            st.currentTrack = track;
            st.position = 0;
            st.isPlaying = true;
            st.updatedAt = now;
            if (Array.isArray(queue)) st.queue = queue.slice(0, 50);
          }
          break;
        case 'play':
          st.isPlaying = true;
          st.position = Number.isFinite(position) ? position : livePos;
          st.updatedAt = now;
          break;
        case 'pause':
          st.isPlaying = false;
          st.position = Number.isFinite(position) ? position : livePos;
          st.updatedAt = now;
          break;
        case 'seek':
          st.position = Math.max(0, Number(position || 0));
          st.updatedAt = now;
          break;
        case 'queue_add':
          if (track?.videoId && !st.queue.some((t) => t.videoId === track.videoId)) {
            st.queue.push({ ...track, addedBy: addedBy || 'Guest' });
          }
          break;
        case 'queue_next':
          if (track?.videoId) {
            const filtered = st.queue.filter((t) => t.videoId !== track.videoId);
            const curIdx = st.currentTrack
              ? filtered.findIndex((t) => t.videoId === st.currentTrack.videoId)
              : -1;
            filtered.splice(curIdx + 1, 0, { ...track, addedBy: addedBy || 'Guest' });
            st.queue = filtered;
          }
          break;
        case 'queue_remove':
          if (typeof index === 'number' && index >= 0 && index < st.queue.length) {
            st.queue.splice(index, 1);
          }
          break;
        case 'queue_set':
          if (Array.isArray(queue)) {
            st.queue = queue.slice(0, 50);
          }
          break;
        default:
          break;
      }

      broadcastHostState();
      // If a remote authorized controller changed state, update host player too
      if (senderId !== st.hostId) {
        const snapshot = buildHostRoomSnapshot();
        if (snapshot) callbacksRef.current.onRemoteState?.(snapshot, 0, 0);
      }
    },
    [broadcastHostState, buildHostRoomSnapshot]
  );

  const leaveRoom = useCallback(() => {
    try {
      for (const conn of hostConnsRef.current.keys()) conn.close();
      hostConnsRef.current.clear();
      guestConnRef.current?.close();
      guestConnRef.current = null;
      peerRef.current?.destroy();
      peerRef.current = null;
    } catch {
      // ignore
    }
    hostStateRef.current = null;
    isHostRef.current = false;
    setCollabRoom(null);
  }, []);

  const createRoom = useCallback(
    ({ currentTrack, isPlaying, position, queue }) => {
      return new Promise((resolve, reject) => {
        leaveRoom();
        const code = generateRoomCode();
        const peer = new Peer(`${PEER_PREFIX}${code}`, {
          debug: 0,
          config: { iceServers: ICE_SERVERS }
        });
        peerRef.current = peer;
        isHostRef.current = true;

        hostStateRef.current = {
          id: code,
          hostId: clientId,
          hostName: userName || 'Host',
          currentTrack: currentTrack || null,
          isPlaying: Boolean(isPlaying),
          position: Number(position || 0),
          updatedAt: Date.now(),
          queue: Array.isArray(queue) ? queue.slice(0, 50) : [],
          allowedControllers: [clientId]
        };

        peer.on('open', () => {
          const snapshot = buildHostRoomSnapshot();
          setCollabRoom(snapshot);
          callbacksRef.current.onToast?.(`Started Collab Room ${code}`);
          resolve(snapshot);
        });

        peer.on('connection', (conn) => {
          const meta = conn.metadata || {};
          hostConnsRef.current.set(conn, {
            clientId: meta.clientId || conn.peer,
            name: meta.name || 'Listener'
          });

          conn.on('open', () => {
            broadcastHostState();
          });

          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'ping') {
              conn.send({ type: 'pong', t0: msg.t0, hostTime: Date.now() });
              return;
            }
            if (msg.type === 'hello') {
              hostConnsRef.current.set(conn, {
                clientId: msg.clientId || conn.peer,
                name: msg.name || 'Listener'
              });
              broadcastHostState();
              return;
            }
            if (msg.type === 'action') {
              const info = hostConnsRef.current.get(conn);
              applyHostAction(info?.clientId || msg.payload?.clientId, msg.payload);
            }
          });

          conn.on('close', () => {
            hostConnsRef.current.delete(conn);
            broadcastHostState();
          });
        });

        peer.on('error', (err) => {
          callbacksRef.current.onToast?.('Collab connection error');
          reject(err);
        });
      });
    },
    [applyHostAction, broadcastHostState, buildHostRoomSnapshot, clientId, leaveRoom, userName]
  );

  const joinRoom = useCallback(
    (rawCode) => {
      return new Promise((resolve, reject) => {
        const code = String(rawCode || '').trim().toUpperCase();
        if (!code) return reject(new Error('Invalid code'));

        leaveRoom();
        const peer = new Peer({
          debug: 0,
          config: { iceServers: ICE_SERVERS }
        });
        peerRef.current = peer;
        isHostRef.current = false;
        bestRttRef.current = Infinity;
        hostOffsetRef.current = 0;
        oneWayLatencyRef.current = 0;

        let pingTimer = null;

        peer.on('open', () => {
          const conn = peer.connect(`${PEER_PREFIX}${code}`, {
            reliable: true,
            metadata: { clientId, name: userName || 'Listener' }
          });
          guestConnRef.current = conn;

          const sendPing = () => {
            if (conn.open) conn.send({ type: 'ping', t0: Date.now() });
          };

          conn.on('open', () => {
            conn.send({ type: 'hello', clientId, name: userName || 'Listener' });
            sendPing();
            setTimeout(sendPing, 150);
            setTimeout(sendPing, 350);
            pingTimer = setInterval(sendPing, 4000);
            callbacksRef.current.onToast?.(`Joined Collab Room ${code}`);
          });

          conn.on('data', (msg) => {
            if (!msg || typeof msg !== 'object') return;
            if (msg.type === 'pong') {
              const rtt = Date.now() - msg.t0;
              const sampleOffset = msg.hostTime + rtt / 2 - Date.now();
              if (rtt <= bestRttRef.current) {
                bestRttRef.current = rtt;
                hostOffsetRef.current = sampleOffset;
                oneWayLatencyRef.current = rtt / 2000;
              } else {
                hostOffsetRef.current = hostOffsetRef.current * 0.8 + sampleOffset * 0.2;
              }
              return;
            }
            if (msg.type === 'state' && msg.room) {
              setCollabRoom(msg.room);
              callbacksRef.current.onRemoteState?.(
                msg.room,
                hostOffsetRef.current,
                oneWayLatencyRef.current
              );
              resolve(msg.room);
              return;
            }
            if (msg.type === 'sync') {
              callbacksRef.current.onRemoteSync?.(
                msg,
                hostOffsetRef.current,
                oneWayLatencyRef.current
              );
            }
          });

          conn.on('close', () => {
            if (pingTimer) clearInterval(pingTimer);
            setCollabRoom(null);
            callbacksRef.current.onToast?.('Host ended Collab Room');
          });
        });

        peer.on('error', (err) => {
          if (pingTimer) clearInterval(pingTimer);
          callbacksRef.current.onToast?.('Collab room not found or unreachable');
          reject(err);
        });
      });
    },
    [clientId, leaveRoom, userName]
  );

  const sendAction = useCallback(
    (payload) => {
      if (!collabRoom) return;
      const body = { ...payload, clientId, addedBy: userName };
      if (isHostRef.current) {
        applyHostAction(clientId, body);
      } else if (guestConnRef.current?.open) {
        guestConnRef.current.send({ type: 'action', payload: body });
      }
    },
    [applyHostAction, clientId, collabRoom, userName]
  );

  const sendHeartbeat = useCallback((position, isPlaying) => {
    if (!isHostRef.current || !hostStateRef.current) return;
    const now = Date.now();
    hostStateRef.current.position = Math.max(0, Number(position || 0));
    hostStateRef.current.isPlaying = Boolean(isPlaying);
    hostStateRef.current.updatedAt = now;
    const syncMsg = {
      type: 'sync',
      position: hostStateRef.current.position,
      isPlaying: hostStateRef.current.isPlaying,
      updatedAt: now
    };
    for (const conn of hostConnsRef.current.keys()) {
      if (conn.open) {
        try {
          conn.send(syncMsg);
        } catch {
          // ignore
        }
      }
    }
  }, []);

  useEffect(() => {
    return () => leaveRoom();
  }, [leaveRoom]);

  return {
    collabRoom,
    isHost: Boolean(collabRoom && collabRoom.hostId === clientId),
    createRoom,
    joinRoom,
    leaveRoom,
    sendAction,
    sendHeartbeat
  };
}
