# Streambert — Agent Context

## Overview

Cross-platform Electron desktop app for streaming and downloading movies, TV series, and anime. Built with React 18 + Electron 40 + Vite 7. Zero ads/tracking via built-in request blocking.

- **GitHub**: https://github.com/truelockmc/streambert
- **License**: GPL-3.0
- **Package**: `com.truelockmc.streambert`

---

## Quick Start

```bash
npm install          # Install deps
npm run dev          # Watch-mode build (Vite)
npm start            # Build + launch Electron
npm run dist:deb     # Package for Linux (.deb)
npm run dist:mac     # Package for macOS (universal .dmg)
npm run dist:win     # Package for Windows (NSIS .exe)
```

---

## Architecture

### Process Model

```
┌─ Main Process (index.js) ─────────────────────────────────┐
│  Electron app lifecycle, window mgmt, ad-block, sessions   │
│  src/ipc/ ································· IPC handlers   │
│    ├── storage.js     · secure keys, scheduled backups     │
│    ├── downloads.js   · download queue, m3u8 → mp4        │
│    ├── subtitles.js   · subtitle search/download           │
│    ├── player.js      · video progress tracking            │
│    ├── allmanga.js    · anime scraper (AllManga.to)        │
│    └── blockStats.js  · ad/tracker block counters          │
├─ Preload (preload.js) ─────────────────────────────────────│
│  contextBridge → window.electronAPI.*                      │
├─ Popout Preload (popout-preload.js) ───────────────────────│
│  Custom title bar injection for PiP window                 │
├─ Renderer (src/) ──────────────────────────────────────────│
│  React SPA (Vite-build, loaded from dist/index.html)       │
└────────────────────────────────────────────────────────────┘
```

### Key Design Decisions

| Decision | Rationale |
|----------|-----------|
| **No router library** | Single-window SPA with manual page state switching in `App.jsx` |
| **Plain CSS** (78KB global.css) | No CSS-in-JS or Tailwind; all styles in one file |
| **No state management lib** | React `useState` / `useReducer` + localStorage for persistence |
| **No test framework** | No Jest/Playwright configured yet |
| **No ESLint/Prettier** | No linter or formatter configured |
| **RAM-sensitive** | `--max-old-space-size=256`, disk cache capped at 80 MB, renderer limit 3 |
| **Ad blocking** | Session-level `webRequest.onBeforeRequest` with 80+ blocked hosts |

### Session Architecture (Ad Blocking + Media Interception)

```
default session (main window UI)
  └── TMDB images: force 7-day cache

persist:player (webview + popout window)
  ├── Blocked hosts → cancel
  ├── .m3u8 URLs → notify renderer (m3u8-found)
  ├── .vtt URLs → notify renderer (subtitle-found)
  └── Strip X-Frame-Options / CSP headers

persist:trailer (YouTube trailer webview)
  ├── Blocked hosts → cancel
  └── YouTube consent cookie injected
```

---

## Source Map

### `src/pages/` — Route pages

| File | Size | Description |
|------|------|-------------|
| `HomePage.jsx` | 14 KB | Trending carousel, continue watching, discover |
| `MoviePage.jsx` | 45 KB | Movie details, player, related content |
| `TVPage.jsx` | 95 KB | TV show details, season/ep selector, player |
| `SettingsPage.jsx` | 139 KB | All settings (appearance, API, backups, about) |
| `DownloadsPage.jsx` | 48 KB | Download queue & history |
| `LibraryPage.jsx` | 7 KB | Saved/watched items |

### `src/components/` — Reusable UI

| File | Description |
|------|-------------|
| `WindowTitlebar.jsx` | Custom frameless title bar (macOS/Windows) |
| `Sidebar.jsx` | Navigation sidebar |
| `MediaCard.jsx` | Poster card with hover actions |
| `TrendingCarousel.jsx` | Horizontal scrolling carousel |
| `SearchModal.jsx` | Global search overlay |
| `DownloadModal.jsx` | Download start / quality picker |
| `SubtitleDownloaderModal.jsx` | Subtitle search & download |
| `TrailerModal.jsx` | YouTube trailer player |
| `SetupScreen.jsx` | First-run TMDB API key setup |
| `ErrorBoundary.jsx` | React error boundary |
| `UpdateModal.jsx` | App update UI |
| `CloseConfirmModal.jsx` | Confirm close during active downloads |
| `BlockedStatsModal.jsx` | Ad/tracker block statistics |
| `KeyboardShortcutsModal.jsx` | Keyboard shortcuts reference |
| `WyzieKeyModal.jsx` | Wyzie API key redemption |
| `Icons.jsx` | SVG icon components |

### `src/utils/` — Helper modules

| File | Description |
|------|-------------|
| `api.js` | TMDB API client (rate-limited, cached), player source config, AniList API |
| `storage.js` | localStorage wrapper for app settings |
| `appearance.js` | Theme (light/dark), accent color, font scale |
| `backup.js` | Export/import app data as JSON |
| `updates.js` | Update check & download logic |
| `subtitles.js` | Subtitle format detection |
| `ageRating.js` | Age rating label helpers |
| `aniSkip.js` | AniSkip API (opening/ending timestamps) |
| `episodeMappings.js` | TMDB episode group → season mapping |
| `homeLayout.js` | Homepage section layout config |
| `useAutoplay.js` | Auto-play next episode hook |
| `useBlockedStats.js` | Blocked request stats hook |
| `useRatings.js` | Rating/feedback hook |

---

## IPC Communication

All IPC uses `contextBridge` → `window.electronAPI.*` in the renderer.

### Channel Reference

| Channel | Direction | Payload |
|---------|-----------|---------|
| `get-app-version` | Invoke | → `string` |
| `secure-store-get` / `secure-store-set` | Invoke | `key`/`{key,value}` |
| `run-download` | Invoke | `{url, filename, ...}` |
| `get-downloads` / `delete-download` | Invoke | — / `{id}` |
| `show-in-folder` / `open-path` | Invoke | `filePath` |
| `open-path-at-time` | Invoke | `{filePath, seconds, subtitlePaths}` |
| `resolve-allmanga` / `debug-allmanga` | Invoke | anime slug |
| `set-player-video` | Invoke | stream URL |
| `search-subtitles` / `get-subtitle-url` | Invoke | `{tmdbId, season, episode, ...}` |
| `m3u8-found` | Main → Render | URL string |
| `subtitle-found` | Main → Render | `{url, lang}` |
| `download-progress` | Main → Render | `{id, progress, status, ...}` |
| `confirm-close` | Main → Render | `{count: n}` |
| `player-stopped` | Send | — (triggers memory cleanup) |
| `open-pip-window` / `close-pip-window` | Invoke | `{url, title}` / — |
| `window-minimize` / `window-toggle-maximize` / `window-close` | Invoke | — |
| `get-platform` | Invoke | → `"darwin"|"win32"|"linux"` |
| `get-video-duration` | Invoke | `filePath` → `seconds` |
| `detect-update-format` / `download-and-install-update` | Invoke | platform-specific |
| `show-notification` | Invoke | `{title, body, silent}` |
| `perform-scheduled-backup` | Invoke | `{data, settings}` |
| `clear-watch-data` / `delete-all-downloads` / `reset-app` | Invoke | — |

---

## Player Sources

```js
// Defined in src/utils/api.js
PLAYER_SOURCES = [
  { id: "videasy",  label: "Videasy",  supportsProgress: true },
  { id: "vidsrc",   label: "VidSrc",   supportsProgress: true, progressViaFrames: true },
  { id: "vidking",  label: "Vidking",  supportsProgress: true },
  { id: "allmanga", label: "AllManga", supportsProgress: true, async: true },
];
```

Auto-detection: `isAnimeContent()` → `ANIME_DEFAULT_SOURCE = "allmanga"`, else `NON_ANIME_DEFAULT_SOURCE = "vidking"`.

---

## Data Flow

```
TMDB API ←→ api.js (rate-limited, 5-min TTL cache)
  ├── Movie/TV metadata, images, episode groups
  ├── Trending, search, recommendations
  └── Genre IDs (16 = Animation)

AniList API ←→ api.js (7-day localStorage cache)
  └── Anime metadata, season relations, cover art

VidSrc / Videasy / Vidking ←→ webview (persist:player session)
  └── .m3u8 stream URLs intercepted by main process

AllManga.to ←→ allmanga.js (main process scraper)
  └── .mp4 direct URLs

vid-dl-cli ←→ downloads.js (spawns external CLI)
  └── m3u8 → mp4 conversion via ffmpeg

localStorage ←→ storage.js
  ├── User settings, TMDB language, accent color
  ├── Watch progress, library items
  └── Cached API responses

safeStorage (OS keychain) ←→ storage.js
  └── TMDB API key, Wyzie API key
```

---

## Common Patterns

### Adding a new page
1. Create `src/pages/NewPage.jsx`
2. Add route entry in `App.jsx` page-state switch
3. Add sidebar link in `Sidebar.jsx`
4. Add manualChunk in `vite.config.js` if page is large

### Adding a new IPC channel
1. Add handler in `src/ipc/<module>.js` (`ipcMain.handle`)
2. Expose in `preload.js` via `contextBridge`
3. Call from renderer: `window.electronAPI.channelName(args)`

### Adding a new component
1. Create component in `src/components/`
2. Import and use
3. Follow existing patterns: `export default function`, kebab-case CSS classes

### Adding a new player source
1. Add entry to `PLAYER_SOURCES` in `src/utils/api.js`
2. Implement `movieUrl` / `tvUrl` functions
3. Test in webview with persist:player session

---

## Performance Notes

- **Large files**: `SettingsPage.jsx` (139 KB), `TVPage.jsx` (95 KB) — consider splitting
- **Vite code-split**: Manual chunks for react, settings, movie, tv, downloads
- **TMDB rate limiting**: Max 4 concurrent requests via queue
- **Memory**: 256 MB V8 heap limit, 80 MB disk cache, 3 renderer processes max
- **Player cleanup**: `player-stopped` destroys webviews, clears caches, runs GC
- **CSS**: 78 KB single file — consider modularising

---

## Troubleshooting

| Issue | Likely Cause |
|-------|-------------|
| Login/setup screen on every launch | `ApplySecretMigrationIfNeeded()` corruption; delete `secure-store.json` from userData |
| Player shows blank | Webview blocked by ad-block session rules; check `persist:player` session filters |
| Downloads stall | `vid-dl-cli` not found or ffmpeg missing |
| macOS build fails | Codesigning identity required for `dist:mac` |
| Arch Linux: `libcrypt.so.1` error | `sudo pacman -S libxcrypt-compat` |
| Vite build OOM | Increase Node memory: `NODE_OPTIONS=--max-old-space-size=4096 npm run dev` |
| Pop-out title bar not showing | `popout-preload.js` not injected; check `webPreferences.preload` in `open-pip-window` |
