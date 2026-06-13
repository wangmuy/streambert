## Context

Streambert's current architecture runs a React SPA inside an Electron renderer process. All data flows through IPC (`ipcMain.handle` / `ipcRenderer.invoke`), with Electron's `session.webRequest` API handling ad blocking, m3u8 interception, and CSP stripping for player webviews.

The business logic in `src/ipc/*.js` is already mostly pure Node.js — only the `ipcMain` registration wrapper and a few Electron-specific APIs (safeStorage, shell, dialog, session) tie it to Electron.

For a server mode, we need to:
1. Keep the existing desktop mode completely untouched
2. Create a new entry point that serves the React SPA over HTTP
3. Replace Electron IPC with REST API + WebSocket
4. Replace `session.webRequest` with Playwright's `context.route()`
5. Proxy video streams without decoding

## Goals / Non-Goals

**Goals:**
- `npm run server` starts a LAN-accessible HTTP server on configurable port (default 8080)
- All TMDB/AniList browsing, search, and metadata work from a browser
- All 4 player sources (AllManga, Videasy, VidSrc, Vidking) work
- Download management works (start, monitor, manage queue)
- Subtitle search and download works
- Settings persistence works (JSON files on server, same as desktop userData)
- Desktop mode is completely unmodified
- Video streams are transparently proxied (no decode/transcode)

**Non-Goals:**
- Authentication layer (can be added via reverse proxy)
- Multi-user support
- Hardware transcoding
- Mobile app (responsive web UI is sufficient)
- Persistent WebSocket reconnection (browser refresh is acceptable)

## Decisions

### Decision 1: Playwright for player sources

| Option | Verdict |
|--------|---------|
| Playwright | ✅ **Selected** |
| Headless Electron | ❌ Rejected |
| Pure Node.js scraping | ❌ Rejected (can't render JS-heavy streaming sites) |

**Rationale:**
- Playwright's `context.route()` provides full request interception — equivalent to Electron's `session.webRequest.onBeforeRequest`
- `route.fulfill()` allows modifying response headers — equivalent to `onHeadersReceived` for CSP stripping
- No xvfb needed (true headless mode)
- Docker support is first-class (`mcr.microsoft.com/playwright`)
- Only one Playwright browser instance is needed; each playback creates a new page/context

**Tradeoff:** Requires installing Chromium (~300MB via `npx playwright install chromium`).

### Decision 2: Business logic extraction pattern

Create `src/lib/` directory that extracts pure-logic functions from `src/ipc/*.js`. The IPC files remain as thin wrappers around `src/lib/`.

```
src/ipc/allmanga.js  →  require(../lib/allmanga)  +  ipcMain.handle()
src/ipc/downloads.js →  require(../lib/downloads) +  ipcMain.handle()
...
```

The server mode uses `src/lib/*` directly via HTTP handlers.

**Not extracting:** Functions that fundamentally depend on Electron (safeStorage, webContents.executeJavaScript for progress querying). These are desktop-only.

### Decision 3: Express + ws for HTTP/WebSocket

Express for REST API, `ws` library for WebSocket. The WebSocket handles server-pushed events:

| Event | Direction | Payload |
|-------|-----------|---------|
| `m3u8-found` | Server → Client | `{ url, sourceId }` |
| `subtitle-found` | Server → Client | `{ url, lang }` |
| `download-progress` | Server → Client | `{ id, progress, status, ... }` |
| `player-stopped` | Client → Server | (triggers page cleanup) |

### Decision 4: Video stream proxying

The server proxies video streams without decoding:

- **HLS (.m3u8)**: The browser client receives the m3u8 URL. If CORS allows, it plays directly. If not, the server proxies `.ts` segments via `/proxy/stream?url=...`.
- **MP4 direct**: Server proxies range requests via `/proxy/stream?url=...`.

The existing `getPlayerServer()` in allmanga.js already implements `/proxy?url=...` — this logic is extracted to `src/lib/streamProxy.js`.

### Decision 5: Dual-mode React SPA

Add a runtime detection utility:

```js
// src/utils/env.js
export const isElectron = typeof window !== 'undefined' && !!window.electron;
export const API_BASE = isElectron ? null : window.location.origin;
```

In `api.js`, `tmdbFetch()` and friends check `isElectron`:
- Electron mode: call existing IPC (unchanged)
- Browser mode: `fetch('/api/tmdb/...')`

This requires minimal changes to the existing React components — most already import from `api.js`.

### Decision 6: Server mode architecture

```
server.js
│
├── Playwright browser (1 instance, lazy-initialized)
│   └── context (per-playback, isolated)
│       ├── route('**/*.m3u8*', ...)  → intercept + notify via WS
│       ├── route(blocked, ...)       → abort ads
│       ├── route('**')               → strip CSP headers
│       └── page.goto(sourceUrl)
│
├── Express HTTP
│   ├── static files (dist/)
│   ├── /api/tmdb/*       → tmdbFetch (server-side fetch)
│   ├── /api/anilist/*    → anilistFetch
│   ├── /api/allmanga/*   → allmanga resolve
│   ├── /api/downloads/*  → download queue CRUD
│   ├── /api/subtitles/*  → subtitle search
│   ├── /api/settings/*   → JSON file read/write
│   └── /proxy/stream     → video stream proxy
│
├── WebSocket server
│   └── event bridge (m3u8, subtitle, progress)
│
└── File store (userData/)
    ├── settings.json
    ├── downloads.json
    └── cache/
```

## Risks / Trade-offs

| Risk | Mitigation |
|------|-----------|
| Playwright Chromium ~300MB install size | Listed as server-only dependency (`optionalDependencies` or `devDependencies`), not bundled into desktop builds |
| Streaming sites may detect Playwright | Use `chromium.launch({ headless: true })` with custom user-agent; sites already accept the Electron UA which is also Chromium-based |
| Memory: each Playwright page ~50-100MB | Pages destroyed after m3u8 captured; single browser instance; max 3 concurrent pages limit |
| WebSocket reconnect on client refresh | Browser handles natively; server drops stale connections |
| AllManga decryption (AES-CTR) CPU cost | Negligible (~1ms per episode resolve) |
| CSP stripping with Playwright | `route.fulfill()` removes CSP/X-Frame-Options headers before forwarding to client |
