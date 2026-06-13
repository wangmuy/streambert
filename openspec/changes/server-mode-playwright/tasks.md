## 1. Project Setup

- [x] 1.1 Add `express`, `ws`, and `playwright` to `package.json` dependencies
- [x] 1.2 Add `"server": "node server.js"` script to `package.json`
- [x] 1.3 Create `src/lib/` directory structure for extracted business logic

## 2. Extract Business Logic into src/lib/

- [x] 2.1 Extract AllManga resolver functions from `src/ipc/allmanga.js` into `src/lib/allmanga.js` (httpsGet, allanimeGQL, allanimeGQLEpisode, decodeAllanimeUrl, decodeTobeparsed, parseEpisodeSourceUrls, followRedirects, trySourceUrls, resolveEpisodeFromId, anilistSeasonTitle, resolveWithYtdlp, resolveAllmanga)
- [x] 2.2 Extract download queue logic from `src/ipc/downloads.js` into `src/lib/downloads.js` (downloads array, load/save, killAllDownloads, downloadSubtitleFile)
- [x] 2.3 Extract subtitle search logic from `src/ipc/subtitles.js` into `src/lib/subtitles.js` (searchSubtitles, getSubtitleUrl)
- [x] 2.4 Extract stream proxy logic from `src/ipc/allmanga.js` (getPlayerServer, proxy handler) into `src/lib/streamProxy.js`
- [x] 2.5 Extract settings store logic from `src/ipc/storage.js` into `src/lib/settings.js` (JSON file read/write, safeStorage alternative)
- [ ] 2.6 Update `src/ipc/allmanga.js` to delegate to `src/lib/allmanga.js`
- [ ] 2.7 Update `src/ipc/downloads.js` to delegate to `src/lib/downloads.js`
- [ ] 2.8 Update `src/ipc/subtitles.js` to delegate to `src/lib/subtitles.js`

## 3. Create server.js

- [x] 3.1 Create `server.js` with Express setup: static file serving from `dist/`, CORS headers, port configuration via `PORT` env var
- [x] 3.2 Add TMDB REST API routes (`/api/tmdb/*`) using `fetch()` with stored API key
- [x] 3.3 Add AniList REST API routes (`/api/anilist/*`) using `fetch()` to GraphQL endpoint
- [x] 3.4 Add AllManga REST API route (`POST /api/resolve-allmanga`) using `src/lib/allmanga.js`
- [x] 3.5 Add download REST API routes (`/api/downloads/*`) using `src/lib/downloads.js`
- [x] 3.6 Add subtitle REST API routes (`/api/subtitles/*`) using `src/lib/subtitles.js`
- [x] 3.7 Add settings REST API routes (`/api/settings`) using `src/lib/settings.js`
- [x] 3.8 Add stream proxy route (`GET /api/proxy/stream`) using `src/lib/streamProxy.js`
- [x] 3.9 Add WebSocket server with event channels: m3u8-found, subtitle-found, download-progress

## 4. Playwright Integration in server.js

- [x] 4.1 Initialize Playwright browser instance (lazy, single instance)
- [x] 4.2 Implement `context.route('**/*.m3u8*')` for m3u8 interception, forwarding URL via WebSocket
- [x] 4.3 Implement `context.route('**/.vtt*')` for subtitle interception
- [x] 4.4 Implement ad-blocking via `context.route()` with the blocked hosts list
- [x] 4.5 Implement CSP/X-Frame-Options stripping via `route.fulfill()`
- [x] 4.6 Implement `openPlayerPage(sourceUrl)` function: creates new page, navigates, waits for m3u8 capture, then destroys page

## 5. Dual-Mode React SPA

- [x] 5.1 Create `src/utils/env.js` with `isElectron` detection and `API_BASE` constant
- [x] 5.2 Modify `src/utils/api.js`: `tmdbFetch()`, `fetchAnilistData()` to use server REST API when in browser mode
- [x] 5.3 Create `src/utils/ws.js` WebSocket client with connectWS/onWS/sendWS
- [x] 5.4 Add WebSocket client integration in MoviePage and TVPage: listen for m3u8-found events in browser mode
- [x] 5.5 Add dual-mode player rendering: `<video>` in browser mode, `<webview>` in Electron mode
- [x] 5.6 Fix `secureStorage` to use server REST API in browser mode (API key save/load)
- [x] 5.7 Fix `ExternalLink` in SetupScreen to use normal `<a>` in browser mode
- [x] 5.8 Add `--proxy` CLI arg and `global-agent` bootstrap to server.js

## 6. Verification

- [x] 6.1 Run `npm run dev` and verify no compilation errors (desktop mode unaffected)
- [x] 6.2 Server starts and serves SPA + API correctly (verified on port 8081/8082)
- [x] 6.3 Playwright launches and page navigation works (verified with example.com)
- [ ] 6.4 Browse TMDB trending/movies/TV shows via browser
- [ ] 6.5 Open a movie and verify playback works (non-anime source via Playwright)
- [ ] 6.6 Open an anime and verify AllManga playback works
- [ ] 6.7 Start a download and verify progress updates via WebSocket
- [ ] 6.8 Run `npm start` and verify desktop mode still works identically
