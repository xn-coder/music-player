<p align="center"><img src="https://capsule-render.vercel.app/api?type=waving&color=0:1e3a8a,100:0ea5e9&height=180&section=header&text=music-player&fontSize=42&fontColor=ffffff&animation=fadeIn" alt="music-player Banner" /></p>

# music-player

A YouTube Music client with collaborative playback, local storage persistence, and WebSocket synchronization. Runs as a Vite-React frontend with Node.js/Express backend.

## 🛠️ Tech & Repo Badges

<p align="center">
  <a href="https://github.com/xn-coder/music-player">
    <img src="https://img.shields.io/github/stars/xn-coder/music-player?style=for-the-badge&label=Stars&color=f0c14b" alt="GitHub stars" />
  </a>
  <a href="https://github.com/xn-coder/music-player">
    <img src="https://img.shields.io/github/forks/xn-coder/music-player?style=for-the-badge&label=Forks&color=0ea5e9" alt="GitHub forks" />
  </a>
  <a href="https://github.com/xn-coder/music-player">
    <img src="https://img.shields.io/github/license/xn-coder/music-player?style=for-the-badge&label=License&color=181717" alt="License" />
  </a>
</p>

<p align="center">
  <img src="https://img.shields.io/github/languages/xn-coder/music-player?style=for-the-badge&label=Languages&color=1e3a8a" alt="Languages" />
  <img src="https://img.shields.io/github/commit-activity/m/xn-coder/music-player?style=for-the-badge&label=Activity&color=0ea5e9" alt="Commit Activity" />
  <img src="https://img.shields.io/github/issues/xn-coder/music-player?style=for-the-badge&label=Issues&color=f87171" alt="Issues" />
</p>

## 📖 Overview

**music-player** is a Full-Stack Web Application — a YouTube Music client with collaborative playback, local storage persistence, and WebSocket synchronization. It features a Vite-React frontend and a Node.js/Express backend.

### Core Features
- **YouTube Integration**: Search and play YouTube videos via `youtubei.js` and the YouTube Iframe API
- **Playback Controls**: Play/pause, seek, volume control, shuffle, repeat
- **Queue Management**: Priority-ordered queue with add/remove/reorder operations
- **Social/Collaborative Features**: Real-time collab rooms via PeerJS WebSocket sync, host/guest roles, shared room codes
- **Persistence**: localStorage for liked tracks, playlists, recent history, and user preferences
- **Audio Visualization**: Canvas-based equalizer visualizer reactive to playback state
- **Lyrics Display**: Integrated lyrics viewing with active line highlighting

## 🏗️ Architecture

```mermaid
flowchart TD
    subgraph Client ["Frontend (Vite-React)"]
        A[App.jsx] --> B[useYouTubePlayer]
        B --> C[Track Components]
        C --> D[AudioVisualizer]
        D --> E[NowPlayingModal]
        style Client fill:#e3f2fd,stroke:#1e3a8a,stroke-width:2px
    end

    subgraph Server ["Backend (Node.js/Express)"]
        F[server/index.js] --> G[youtubeSearchService]
        F --> H[musicRecommendationService]
        F --> I[recommendationRankingEngine]
        style Server fill:#e8f5e9,stroke:#388e3c,stroke-width:2px
    end

    subgraph Sync ["WebSocket Sync"]
        J[PeerJS] <--> K[All Clients]
        style Sync fill:#fff3e0,stroke:#fb8c00,stroke-width:2px
    end

    Client <-->|API / WS| Server
```

## 📂 Repository Structure

| Path | Description |
|------|-------------|
| `src/` | Frontend source code |
| `src/App.jsx` | Root component wiring |
| `src/main.jsx` | ReactDOM.render entry |
| `src/components/` | UI components (TrackRow, EqualizerBars, LyricsView, etc.) |
| `src/hooks/` | Custom React hooks (usePlaybackQueue, useYouTubePlayer, etc.) |
| `src/services/` | Listening history storage utility |
| `server/` | Backend source code |
| `server/index.js` | Express server entry |
| `server/services/` | Business logic (music recommendation, YouTube search) |
| `api/index.js` | API proxy route |
| `package.json` | Project config and scripts |
| `vite.config.js` | Vite config with proxy setup |
| `vercel.json` | Vercel deployment config |

## 🛠️ Installation & Setup

### Dependencies Installation
```bash
npm install
```

### Environment Variables
No `.env` file required. The app uses:
- **localStorage** for client-side persistence (liked tracks, playlists, preferences)
- **Default ports**: Vite dev server on port 5173, Express server on port 3001
- **API proxy**: Vite config proxies `/api` and `/ws` to `http://localhost:3001`

### Available npm Scripts

| Script | Description |
|--------|-------------|
| `npm run dev` | Starts both Vite dev server and Node.js server concurrently |
| `npm run server` | Starts only the Express server (`node server/index.js`) |
| `npm run client` | Starts only the Vite dev server |
| `npm run build` | Produces production build (`vite build`) |
| `npm start` | Starts the Express server (production mode) |

### Development Workflow
1. `npm install` - install dependencies
2. `npm run dev` - starts both frontend (Vite) and backend (Express) servers
3. App accessible at `http://localhost:5173` (Vite proxies API/WebSocket to port 3001)

## 📦 Build & Production

- `npm run build` - creates production build in `dist/`
- `vercel.json` configures Vercel deployment with:
  - Build command: `npm run build`
  - Output directory: `dist`
  - Rewrites: `/api/*` routes to `server/index.js`, all other routes to `index.html`

## 📸 Repository Images

![Preview](src/img/xncoder-header.png)

![Preview](src/img/xncoder-header.webp)

![Logo](src/img/xncoder-favicon.png)

## 🔗 Links

- **GitHub Repository**: https://github.com/xn-coder/music-player
- **Live Demo**: (Vercel deployment pending)
- **Report Bug**: https://github.com/xn-coder/music-player/issues
- **Feature Request**: https://github.com/xn-coder/music-player/issues

<!-- readme-builder:fingerprint=3eb663aca690887f -->
