# Server Mode

Run Streambert as a LAN-accessible HTTP server using Node.js + Playwright, with all player sources available through a browser client.

## ADDED Requirements

### Requirement: Server can be started with `npm run server`

The project SHALL provide an `npm run server` script that starts the server mode. The server SHALL listen on a configurable port (default 8080) and bind to `0.0.0.0` by default.

#### Scenario: Default server start
- **WHEN** user runs `npm run server`
- **THEN** an HTTP server starts on port 8080
- **THEN** the React SPA is accessible at `http://localhost:8080`
- **THEN** a log line `[server] listening on http://0.0.0.0:8080` is printed

#### Scenario: Custom port
- **WHEN** user runs `PORT=9090 npm run server`
- **THEN** the server listens on port 9090

### Requirement: All player sources work in server mode

The server SHALL support AllManga (via direct HTTP) and Videasy/VidSrc/Vidking (via Playwright route interception). No video decoding or transcoding SHALL occur on the server.

#### Scenario: AllManga playback
- **WHEN** user opens an AllManga episode in browser
- **THEN** the server resolves the episode via HTTP (allanimeGQL + clock endpoint)
- **THEN** the server proxies the resulting .mp4 stream to the browser

#### Scenario: Videasy/VidSrc/Vidking playback
- **WHEN** user opens a non-anime source in browser
- **THEN** the server launches a Playwright page to load the source URL
- **THEN** the server intercepts `.m3u8` requests via `context.route()`
- **THEN** the m3u8 URL is sent to the browser client via WebSocket
- **THEN** the Playwright page is destroyed

#### Scenario: No video transcoding
- **WHEN** any video stream is proxied
- **THEN** the server CPU usage for video handling is less than 5% (pure network I/O, no decode)

### Requirement: Ad blocking in server mode

The server SHALL block the same ad/tracker domains that the desktop mode blocks, using Playwright `context.route()` with abort.

#### Scenario: Ad request blocked
- **WHEN** a Playwright page makes a request to a blocked domain
- **THEN** the request is aborted, not forwarded

### Requirement: CSP/X-Frame-Options stripping in server mode

The server SHALL strip `Content-Security-Policy` and `X-Frame-Options` headers from responses in Playwright pages, equivalent to the desktop mode's `onHeadersReceived`.

#### Scenario: CSP header removed
- **WHEN** a streaming site response has a CSP header
- **THEN** the header is removed before the page processes it

### Requirement: REST API for TMDB and AniList

The server SHALL expose REST API endpoints for TMDB and AniList data, proxying requests from the browser client.

#### Scenario: Browse trending
- **WHEN** browser client calls `GET /api/tmdb/trending/movie/week`
- **THEN** the server calls TMDB API with the stored API key
- **THEN** the server returns the JSON response to the browser

#### Scenario: Search anime
- **WHEN** browser client calls `GET /api/anilist/search?q=...`
- **THEN** the server calls AniList GraphQL API
- **THEN** the server returns the JSON response to the browser

### Requirement: Download management in server mode

The server SHALL expose REST API endpoints for managing downloads (list, start, delete, monitor progress via WebSocket).

#### Scenario: Start download
- **WHEN** browser client calls `POST /api/downloads/start` with m3u8 URL and metadata
- **THEN** the server spawns the downloader subprocess
- **THEN** progress events are pushed to the browser via WebSocket

### Requirement: Subtitle search in server mode

The server SHALL expose REST API endpoints for subtitle search and download.

#### Scenario: Search subtitles
- **WHEN** browser client calls `GET /api/subtitles/search?tmdbId=...`
- **THEN** the server calls SubDL/Wyzie APIs
- **THEN** the server returns the subtitle results to the browser

### Requirement: Settings persistence in server mode

The server SHALL store settings in a JSON file on the server filesystem, readable and writable via REST API.

#### Scenario: Save setting
- **WHEN** browser client calls `PUT /api/settings` with JSON body
- **THEN** the server writes the settings to a JSON file in the userData directory

### Requirement: Dual-mode React SPA

The React SPA SHALL detect whether it is running inside Electron or in a browser and use the appropriate transport (IPC vs HTTP).

#### Scenario: Electron mode
- **WHEN** the SPA loads inside Electron
- **THEN** it uses `window.electronAPI.*` for all data access

#### Scenario: Browser mode
- **WHEN** the SPA loads in a browser (server mode)
- **THEN** it uses `fetch('/api/...')` for all data access

### Requirement: Desktop mode untouched

The server mode SHALL NOT modify any existing desktop mode code (`index.js`, `preload.js`, `src/ipc/*.js`). All server mode code SHALL be in new files only.

#### Scenario: Desktop still works
- **WHEN** user runs `npm start` after server mode is added
- **THEN** the Electron desktop app works identically to before
