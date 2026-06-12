## Why

Streambert users behind corporate networks, restrictive firewalls, or in regions with connectivity issues cannot reliably stream or download media. Adding HTTP proxy support lets users route all application traffic through a proxy server, improving accessibility without requiring OS-level proxy configuration.

## What Changes

- **New HTTP Proxy setting** in the Settings UI (Network section): enable/disable toggle + proxy URL input (`http://host:port` or `http://user:pass@host:port`)
- **CLI argument** `--proxy <url>` to override the GUI setting at launch
- **Three-layer proxy activation** so ALL outbound requests go through the proxy:
  1. Electron sessions (`session.setProxy()`) — covers renderer `fetch()` calls (TMDB, AniList) and webview media playback
  2. Node.js `http`/`https` modules via `global-agent` — covers all main-process HTTP requests (AllManga resolver, subtitle downloads)
  3. Subprocess environment variables (`HTTP_PROXY`/`HTTPS_PROXY`) — covers yt-dlp and downloader CLI
- `localhost`, `127.0.0.1`, `[::1]` always bypassed
- Dynamic: changing the setting takes effect immediately without app restart

## Capabilities

### New Capabilities
- `http-proxy`: Configure an HTTP/HTTPS proxy for all application outbound requests, with on/off toggle, proxy URL input, and CLI override. All network layers respect the setting.

### Modified Capabilities
<!-- No existing specs to modify — this is a new feature. -->

## Impact

| Area | Impact |
|------|--------|
| **New file** | `src/ipc/proxy.js` — proxy IPC handler (save/load/reconfigure all layers) |
| **index.js** | Bootstrap `global-agent` on startup; load proxy config and apply to sessions |
| **preload.js** | Expose `getProxyConfig()` / `setProxyConfig()` to renderer |
| **settings page** | UI section for proxy configuration (~120 lines JSX) |
| **allmanga.js** | Pass `--proxy` flag to `yt-dlp` subprocess invocation |
| **package.json** | +1 runtime dependency: `global-agent` |
| **storage.js** | +2 storage keys: `PROXY_URL`, `PROXY_ENABLED` |
