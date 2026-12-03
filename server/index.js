import express from 'express';
import cors from 'cors';
import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { Readable } from 'stream';
import { WebSocketServer } from 'ws';
import { Innertube, UniversalCache } from 'youtubei.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3001;

const app = express();
app.use(cors());
app.use(express.json());

let ytPromise = null;
function getYT() {
  if (!ytPromise) {
    ytPromise = Innertube.create({
      cache: new UniversalCache(false),
      generate_session_locally: true
    }).catch((err) => {
      ytPromise = null;
      throw err;
    });
  }
  return ytPromise;
}

// Cache resolved audio stream URLs (YouTube URLs typically last ~6h; cache for 2h)
const streamCache = new Map();
const STREAM_TTL_MS = 2 * 60 * 60 * 1000;

function upscaleThumb(url, videoId) {
  if (!url) {
    return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
  }
  if (url.includes('googleusercontent.com') && /=w\d+-h\d+/.test(url)) {
    return url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj');
  }
  return url;
}

function extractText(val) {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (typeof val.text === 'string') return val.text;
  if (Array.isArray(val.runs)) return val.runs.map((r) => r.text).join('');
  return String(val);
}

function normalizeTrack(item) {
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
    thumbnail: upscaleThumb(lastThumb, id),
    thumbnailSmall: lastThumb || (id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '')
  };
}

async function resolveAudioStream(videoId) {
  const cached = streamCache.get(videoId);
  if (cached && cached.expiresAt > Date.now()) {
    return cached;
  }

  const yt = await getYT();
  const clients = ['IOS', 'ANDROID', undefined];
  let lastError = null;

  for (const client of clients) {
    try {
      const info = await yt.getBasicInfo(videoId, client ? { client } : undefined);
      const format = info.chooseFormat({ type: 'audio', quality: 'best' });
      let url = format?.url;
      if (!url && format && yt.session?.player) {
        url = format.decipher(yt.session.player);
      }
      if (url) {
        const entry = {
          url,
          mimeType: format.mime_type?.split(';')[0] || 'audio/mp4',
          contentLength: format.content_length ? Number(format.content_length) : null,
          expiresAt: Date.now() + STREAM_TTL_MS
        };
        streamCache.set(videoId, entry);
        return entry;
      }
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError || new Error('Unable to resolve audio stream');
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: Date.now() });
});

app.get('/api/home', async (_req, res) => {
  try {
    const yt = await getYT();
    const sections = [];

    try {
      const home = await yt.music.getHomeFeed();
      for (const sec of home.sections || []) {
        const title = extractText(sec.header?.title) || 'Recommended';
        const rawItems = sec.contents || [];
        const items = rawItems
          .map(normalizeTrack)
          .filter((t) => t && t.videoId && /^[\w-]{11}$/.test(t.videoId));
        if (items.length > 0) {
          sections.push({ title, items });
        }
      }
    } catch {
      // Fallback below if getHomeFeed fails on serverless/datacenter IPs
    }

    // Ensure Home always has directly playable song sections
    if (sections.length < 2) {
      const queries = [
        { title: 'Trending Songs', q: 'trending top hits songs' },
        { title: 'Chill & Lofi Picks', q: 'chill lofi beats' }
      ];
      for (const entry of queries) {
        try {
          const search = await yt.music.search(entry.q, { type: 'song' });
          const items = (search.songs?.contents || [])
            .map(normalizeTrack)
            .filter((t) => t && t.videoId && /^[\w-]{11}$/.test(t.videoId));
          if (items.length > 0) {
            sections.push({ title: entry.title, items });
          }
        } catch {
          // continue
        }
      }
    }

    res.json({ sections });
  } catch (err) {
    console.error('Home feed error:', err.message);
    res.status(500).json({ error: 'Failed to load home feed', details: err.message });
  }
});

app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const type = String(req.query.type || 'song');
  if (!q) {
    return res.json({ items: [], query: '' });
  }

  try {
    const yt = await getYT();
    const validTypes = ['song', 'video', 'album', 'playlist', 'artist', 'all'];
    const searchType = validTypes.includes(type) ? type : 'song';
    const result = await yt.music.search(q, searchType === 'all' ? undefined : { type: searchType });

    let rawItems = [];
    if (searchType === 'song') {
      rawItems = result.songs?.contents || [];
    } else if (searchType === 'video') {
      rawItems = result.videos?.contents || [];
    } else if (searchType === 'album') {
      rawItems = result.albums?.contents || [];
    } else if (searchType === 'playlist') {
      rawItems = result.playlists?.contents || [];
    } else {
      for (const shelf of result.contents || []) {
        if (Array.isArray(shelf.contents)) {
          rawItems.push(...shelf.contents);
        }
      }
    }

    const items = rawItems.map(normalizeTrack).filter(Boolean);
    res.json({ items, query: q, type: searchType });
  } catch (err) {
    console.error('Search error:', err.message);
    res.status(500).json({ error: 'Search failed', details: err.message });
  }
});

app.get('/api/suggestions', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) return res.json({ suggestions: [] });

  try {
    const yt = await getYT();
    const resSug = await yt.music.getSearchSuggestions(q);
    const suggestions = [];
    for (const group of resSug || []) {
      for (const item of group.contents || []) {
        const text = extractText(item.suggestion || item.title || item);
        if (text) suggestions.push(text);
      }
    }
    res.json({ suggestions: suggestions.slice(0, 8) });
  } catch {
    res.json({ suggestions: [] });
  }
});

async function fetchRelatedTracks(yt, videoId, fallbackQuery = '') {
  const isValidId = typeof videoId === 'string' && /^[\w-]{11}$/.test(videoId);
  if (isValidId) {
    try {
      const upNext = await yt.music.getUpNext(videoId);
      const items = (upNext.contents || [])
        .map(normalizeTrack)
        .filter((t) => t && t.videoId && t.videoId !== videoId);
      if (items.length > 0) return items;
    } catch {
      // Fallback below when YTMusic UpNext queue is unavailable for this video ID
    }
  }

  const q = String(fallbackQuery || '').trim();
  if (q) {
    try {
      const search = await yt.music.search(q, { type: 'song' });
      return (search.songs?.contents || [])
        .map(normalizeTrack)
        .filter((t) => t && t.videoId && t.videoId !== videoId);
    } catch {
      return [];
    }
  }

  return [];
}

app.get('/api/upnext/:videoId', async (req, res) => {
  try {
    const yt = await getYT();
    const fallbackQuery = String(req.query.q || '');
    const items = await fetchRelatedTracks(yt, req.params.videoId, fallbackQuery);
    res.json({ items });
  } catch {
    res.json({ items: [] });
  }
});

// Personalized YouTube-like recommendations from recent/liked seed tracks
app.post('/api/recommendations', async (req, res) => {
  try {
    const seeds = Array.isArray(req.body?.seeds) ? req.body.seeds.slice(0, 5) : [];
    const exclude = new Set(Array.isArray(req.body?.exclude) ? req.body.exclude : []);
    if (seeds.length === 0) {
      return res.json({ sections: [] });
    }

    const yt = await getYT();
    const settled = await Promise.allSettled(
      seeds.map(async (seed) => {
        const raw = await fetchRelatedTracks(
          yt,
          seed.videoId,
          `${seed.title || ''} ${seed.artist || ''}`
        );
        const items = raw.filter((t) => !exclude.has(t.videoId));
        return { seed, items };
      })
    );

    const sections = [];
    const seen = new Set(exclude);
    const perSeedLists = [];

    for (const result of settled) {
      if (result.status !== 'fulfilled') continue;
      const { seed, items } = result.value;
      const uniqueForSeed = [];
      for (const item of items) {
        if (!seen.has(item.videoId)) {
          seen.add(item.videoId);
          uniqueForSeed.push(item);
        }
        if (uniqueForSeed.length >= 14) break;
      }
      if (uniqueForSeed.length > 0) {
        perSeedLists.push(uniqueForSeed);
        sections.push({
          title: `Because you listened to ${seed.title}`,
          items: uniqueForSeed
        });
      }
    }

    // Interleave tracks across all seeds for a diverse, fresh "Recommended Mix for You"
    const blended = [];
    let round = 0;
    while (blended.length < 20 && perSeedLists.length > 0) {
      let addedInRound = false;
      for (const list of perSeedLists) {
        if (round < list.length) {
          blended.push(list[round]);
          addedInRound = true;
          if (blended.length >= 20) break;
        }
      }
      if (!addedInRound) break;
      round++;
    }

    if (blended.length > 0) {
      sections.unshift({
        title: 'Recommended for You',
        items: blended
      });
    }

    res.json({ sections });
  } catch (err) {
    console.error('Recommendations error:', err.message);
    res.json({ sections: [] });
  }
});

// =========================================================
// Collab Play (WebSocket Real-Time Sync + Access Control)
// =========================================================
const collabRooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function getParticipantsList(room) {
  const map = new Map();
  for (const info of room.sockets.values()) {
    if (!info?.clientId) continue;
    map.set(info.clientId, {
      clientId: info.clientId,
      name: info.name || 'Listener',
      isHost: info.clientId === room.hostId,
      canControl: info.clientId === room.hostId || room.allowedControllers.has(info.clientId)
    });
  }
  return Array.from(map.values());
}

function serializeRoom(room) {
  const now = Date.now();
  const elapsed = room.isPlaying ? (now - room.updatedAt) / 1000 : 0;
  return {
    id: room.id,
    hostId: room.hostId,
    hostName: room.hostName,
    currentTrack: room.currentTrack,
    isPlaying: room.isPlaying,
    position: Math.max(0, room.position + elapsed),
    updatedAt: now,
    queue: room.queue,
    listeners: room.sockets.size || room.clients.size,
    participants: getParticipantsList(room),
    allowedControllers: Array.from(room.allowedControllers)
  };
}

function broadcastRoom(room) {
  const stateObj = { type: 'state', room: serializeRoom(room), serverTime: Date.now() };
  const wsPayload = JSON.stringify(stateObj);
  for (const ws of room.sockets.keys()) {
    if (ws.readyState === 1) {
      try {
        ws.send(wsPayload);
      } catch {
        room.sockets.delete(ws);
      }
    }
  }
  const ssePayload = `data: ${wsPayload}\n\n`;
  for (const client of room.clients) {
    try {
      client.write(ssePayload);
    } catch {
      room.clients.delete(client);
    }
  }
}

function canClientControl(room, clientId) {
  if (!clientId) return false;
  return clientId === room.hostId || room.allowedControllers.has(clientId);
}

function applyCollabAction(room, clientId, payload) {
  const { type, track, position, queue, index, addedBy, targetClientId } = payload || {};
  const now = Date.now();
  const currentElapsed = room.isPlaying ? (now - room.updatedAt) / 1000 : 0;
  const livePos = Math.max(0, room.position + currentElapsed);

  // Host-only access management
  if (type === 'grant_control' && clientId === room.hostId && targetClientId) {
    room.allowedControllers.add(targetClientId);
    broadcastRoom(room);
    return true;
  }
  if (type === 'revoke_control' && clientId === room.hostId && targetClientId) {
    room.allowedControllers.delete(targetClientId);
    broadcastRoom(room);
    return true;
  }

  // Playback control actions require host or granted control access
  const playbackActions = new Set(['track', 'play', 'pause', 'seek', 'queue_remove', 'queue_set']);
  if (playbackActions.has(type) && !canClientControl(room, clientId)) {
    return false;
  }

  switch (type) {
    case 'track':
      if (track?.videoId) {
        room.currentTrack = track;
        room.position = 0;
        room.isPlaying = true;
        room.updatedAt = now;
        if (Array.isArray(queue)) room.queue = queue.slice(0, 50);
      }
      break;
    case 'play':
      room.isPlaying = true;
      room.position = Number.isFinite(position) ? position : livePos;
      room.updatedAt = now;
      break;
    case 'pause':
      room.isPlaying = false;
      room.position = Number.isFinite(position) ? position : livePos;
      room.updatedAt = now;
      break;
    case 'seek':
      room.position = Math.max(0, Number(position || 0));
      room.updatedAt = now;
      break;
    case 'queue_add':
      if (track?.videoId && !room.queue.some((t) => t.videoId === track.videoId)) {
        room.queue.push({ ...track, addedBy: addedBy || 'Guest' });
      }
      break;
    case 'queue_next':
      if (track?.videoId) {
        const filtered = room.queue.filter((t) => t.videoId !== track.videoId);
        const curIdx = room.currentTrack
          ? filtered.findIndex((t) => t.videoId === room.currentTrack.videoId)
          : -1;
        filtered.splice(curIdx + 1, 0, { ...track, addedBy: addedBy || 'Guest' });
        room.queue = filtered;
      }
      break;
    case 'queue_remove':
      if (typeof index === 'number' && index >= 0 && index < room.queue.length) {
        room.queue.splice(index, 1);
      }
      break;
    case 'queue_set':
      if (Array.isArray(queue)) {
        room.queue = queue.slice(0, 50);
      }
      break;
    default:
      break;
  }

  broadcastRoom(room);
  return true;
}

// Cleanup stale rooms older than 6 hours
setInterval(() => {
  const cutoff = Date.now() - 6 * 60 * 60 * 1000;
  for (const [id, room] of collabRooms.entries()) {
    if (room.sockets.size === 0 && room.clients.size === 0 && room.updatedAt < cutoff) {
      collabRooms.delete(id);
    }
  }
}, 30 * 60 * 1000);

app.post('/api/collab/create', (req, res) => {
  let id = generateRoomCode();
  while (collabRooms.has(id)) id = generateRoomCode();

  const hostId = String(req.body?.clientId || `host_${Date.now()}`);
  const room = {
    id,
    hostId,
    hostName: String(req.body?.hostName || 'Host').slice(0, 24),
    currentTrack: req.body?.currentTrack || null,
    isPlaying: Boolean(req.body?.isPlaying),
    position: Number(req.body?.position || 0),
    updatedAt: Date.now(),
    queue: Array.isArray(req.body?.queue) ? req.body.queue.slice(0, 50) : [],
    allowedControllers: new Set([hostId]),
    sockets: new Map(),
    clients: new Set()
  };
  collabRooms.set(id, room);
  res.json({ room: serializeRoom(room) });
});

app.get('/api/collab/:roomId', (req, res) => {
  const room = collabRooms.get(String(req.params.roomId).toUpperCase());
  if (!room) return res.status(404).json({ error: 'Collab room not found' });
  res.json({ room: serializeRoom(room) });
});

app.get('/api/collab/:roomId/events', (req, res) => {
  const room = collabRooms.get(String(req.params.roomId).toUpperCase());
  if (!room) return res.status(404).json({ error: 'Collab room not found' });

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  room.clients.add(res);
  res.write(`data: ${JSON.stringify({ type: 'state', room: serializeRoom(room), serverTime: Date.now() })}\n\n`);
  broadcastRoom(room);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
    }
  }, 20000);

  req.on('close', () => {
    clearInterval(keepAlive);
    room.clients.delete(res);
    broadcastRoom(room);
  });
});

app.post('/api/collab/:roomId/action', (req, res) => {
  const room = collabRooms.get(String(req.params.roomId).toUpperCase());
  if (!room) return res.status(404).json({ error: 'Collab room not found' });

  const clientId = req.body?.clientId;
  const ok = applyCollabAction(room, clientId, req.body);
  if (!ok) {
    return res.status(403).json({ error: 'Only the host or authorized devices can control playback' });
  }
  res.json({ room: serializeRoom(room) });
});

app.get('/api/lyrics/:videoId', async (req, res) => {
  try {
    const yt = await getYT();
    const lyrics = await yt.music.getLyrics(req.params.videoId);
    const text = extractText(lyrics?.description);
    const footer = extractText(lyrics?.footer);
    res.json({ lyrics: text || null, footer: footer || null });
  } catch {
    res.json({ lyrics: null, footer: null });
  }
});

app.get('/api/collection/:browseId', async (req, res) => {
  const { browseId } = req.params;
  try {
    const yt = await getYT();
    const data = browseId.startsWith('MPREb_')
      ? await yt.music.getAlbum(browseId)
      : await yt.music.getPlaylist(browseId);

    const title = extractText(data.header?.title);
    const subtitle = extractText(data.header?.subtitle);
    const thumbs = data.header?.thumbnails || data.header?.thumbnail?.contents || [];
    const lastThumb = Array.isArray(thumbs) ? thumbs[thumbs.length - 1]?.url : '';
    const items = (data.contents || data.items || []).map(normalizeTrack).filter((t) => t && t.videoId);

    res.json({
      id: browseId,
      title: title || 'Collection',
      subtitle,
      thumbnail: upscaleThumb(lastThumb),
      items
    });
  } catch (err) {
    console.error('Collection error:', err.message);
    res.status(500).json({ error: 'Failed to load collection', details: err.message });
  }
});

const CHUNK_SIZE = 1024 * 1024; // 1 MB bounded range chunks for YouTube CDN

app.get('/api/stream/:videoId', async (req, res) => {
  const { videoId } = req.params;
  let aborted = false;
  req.on('close', () => {
    aborted = true;
  });

  try {
    let streamInfo = await resolveAudioStream(videoId);
    let total = streamInfo.contentLength;

    const rangeHeader = req.headers.range;

    if (rangeHeader && total) {
      const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
      const start = match ? Number(match[1]) : 0;
      const requestedEnd = match && match[2] ? Number(match[2]) : total - 1;
      const end = Math.min(requestedEnd, start + CHUNK_SIZE - 1, total - 1);

      if (start >= total) {
        return res.status(416).setHeader('Content-Range', `bytes */${total}`).end();
      }

      let upstream = await fetch(streamInfo.url, {
        headers: { Range: `bytes=${start}-${end}` }
      });

      if (upstream.status === 403 || upstream.status === 410) {
        streamCache.delete(videoId);
        streamInfo = await resolveAudioStream(videoId);
        total = streamInfo.contentLength;
        upstream = await fetch(streamInfo.url, {
          headers: { Range: `bytes=${start}-${end}` }
        });
      }

      if (!upstream.ok && upstream.status !== 206) {
        return res.status(upstream.status).json({ error: 'Upstream stream error' });
      }

      res.status(206);
      res.setHeader('Content-Type', upstream.headers.get('content-type') || streamInfo.mimeType);
      res.setHeader('Accept-Ranges', 'bytes');
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
      res.setHeader('Content-Length', String(end - start + 1));

      if (!upstream.body) return res.end();
      const nodeStream = Readable.fromWeb(upstream.body);
      req.on('close', () => nodeStream.destroy());
      nodeStream.pipe(res);
      return;
    }

    // No Range header (or unknown total): stream in bounded chunks sequentially
    if (!total) {
      return res.status(502).json({ error: 'Audio content length unavailable' });
    }

    res.status(200);
    res.setHeader('Content-Type', streamInfo.mimeType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Length', String(total));

    let offset = 0;
    while (offset < total && !aborted) {
      const end = Math.min(offset + CHUNK_SIZE - 1, total - 1);
      let upstream = await fetch(streamInfo.url, {
        headers: { Range: `bytes=${offset}-${end}` }
      });

      if (upstream.status === 403 || upstream.status === 410) {
        streamCache.delete(videoId);
        streamInfo = await resolveAudioStream(videoId);
        upstream = await fetch(streamInfo.url, {
          headers: { Range: `bytes=${offset}-${end}` }
        });
      }

      if (!upstream.ok && upstream.status !== 206) {
        if (!res.headersSent) {
          res.status(upstream.status).json({ error: 'Upstream stream error' });
        } else {
          res.end();
        }
        return;
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (aborted) return;
      res.write(buf);
      offset = end + 1;
    }
    res.end();
  } catch (err) {
    console.error('Stream error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to stream audio', details: err.message });
    } else {
      res.end();
    }
  }
});

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const familyV4 = net.family === 'IPv4' || net.family === 4;
      if (familyV4 && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

app.get('/api/network-info', (_req, res) => {
  res.json({ lanIps: getLanIps(), port: Number(PORT) });
});

// Serve built frontend in production
const distDir = path.resolve(__dirname, '../dist');
app.use(express.static(distDir));
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(distDir, 'index.html'), (err) => {
    if (err) next();
  });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws, req) => {
  const url = new URL(req.url || '/ws', 'http://localhost');
  const roomId = String(url.searchParams.get('room') || '').toUpperCase();
  const clientId = String(url.searchParams.get('clientId') || '');
  const name = String(url.searchParams.get('name') || 'Listener').slice(0, 24);

  const room = collabRooms.get(roomId);
  if (!room || !clientId) {
    ws.close(1008, 'Invalid room');
    return;
  }

  room.sockets.set(ws, { clientId, name });
  ws.send(JSON.stringify({ type: 'state', room: serializeRoom(room), serverTime: Date.now() }));
  broadcastRoom(room);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg.type === 'ping') {
        ws.send(JSON.stringify({ type: 'pong', t0: msg.t0, serverTime: Date.now() }));
        return;
      }
      if (msg.type === 'heartbeat' && canClientControl(room, clientId)) {
        const now = Date.now();
        room.position = Math.max(0, Number(msg.position || 0));
        room.isPlaying = Boolean(msg.isPlaying);
        room.updatedAt = now;
        const syncPayload = JSON.stringify({
          type: 'sync',
          position: room.position,
          isPlaying: room.isPlaying,
          updatedAt: now
        });
        for (const peer of room.sockets.keys()) {
          if (peer !== ws && peer.readyState === 1) {
            try {
              peer.send(syncPayload);
            } catch {
              room.sockets.delete(peer);
            }
          }
        }
        return;
      }
      applyCollabAction(room, clientId, msg.payload || msg);
    } catch {
      // ignore malformed messages
    }
  });

  ws.on('close', () => {
    room.sockets.delete(ws);
    broadcastRoom(room);
  });
});

if (!process.env.VERCEL) {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Xncoder Music Player server listening:`);
    console.log(`  Local:   http://localhost:${PORT}`);
    for (const ip of getLanIps()) {
      console.log(`  Network: http://${ip}:${PORT}`);
    }
  });
}

export default app;
