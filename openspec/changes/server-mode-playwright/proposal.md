## Why

Streambert is currently a single-user Electron desktop app. Users want to access its functionality (browse, search, stream, download) from other devices on their LAN — phones, tablets, TVs — without installing the app on each device. Adding a server mode transforms Streambert into a home media server accessible from any browser on the network.

## What Changes

- **New entry point** `server.js` — runs as a pure Node.js server (with Playwright for player sources), no visible window
- **New npm script** `npm run server` — starts the server mode
- **Existing desktop mode** (`npm start`) — completely untouched
- **React SPA** detects runtime environment (Electron vs browser) and uses IPC or REST API accordingly
- **All four player sources** (AllManga, Videasy, VidSrc, Vidking) work in server mode — AllManga via direct HTTP, the other three via Playwright Chromium route interception
- **Playwright** replaces Electron's `session.webRequest` for m3u8 interception, CSP stripping, and ad blocking in server mode
- **WebSocket** for real-time events (download progress, m3u8 found, subtitle found)
- **Video proxying** — the server transparently proxies video streams without decoding/transcoding

## Capabilities

### New Capabilities
- `server-mode`: Run Streambert as a LAN-accessible HTTP server using Node.js + Playwright, with all player sources and features available through a browser client.

### Modified Capabilities
<!-- No existing specs to modify — this is an entirely new mode of operation that coexists with the existing desktop mode. -->

## Impact

| Area | Impact |
|------|--------|
| **New files** | `server.js` (~200 lines), `src/api/tmdb.js`, `src/api/downloads.js`, `src/api/player.js`, `src/api/settings.js`, `src/api/subtitles.js` |
| **Modified files** | `package.json` (+ `playwright` dep, + `server` script), `src/utils/api.js` (dual-mode fetch), few component files (dual-mode detection) |
| **Dependencies** | + `express`, `ws`, `playwright` |
| **Zero changes** | `index.js`, `preload.js`, `src/ipc/*.js` (all existing desktop code untouched) |
