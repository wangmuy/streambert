## Context

Streambert uses three independent network stacks:

1. **Electron Chromium sessions** (`session.defaultSession`, `persist:player`, `persist:trailer`) — handle renderer `fetch()`, TMDB image loading, webview media playback, and YouTube trailers. These support `session.setProxy()` natively.

2. **Node.js `http`/`https` modules** — used extensively in `allmanga.js` (20+ `https.request()` calls for the AllAnime API, clock endpoints, redirect following), `downloads.js` (subtitle file downloads with `http.get()`/`https.get()`), and the AllManga local player proxy server. These do NOT inherit Electron's proxy settings and have no built-in proxy support.

3. **Subprocess CLI tools** — `yt-dlp` (spawned in `allmanga.js` for YouTube stream resolution) and the downloader binary (spawned in `downloads.js` for m3u8→mp4 conversion). These inherit environment variables from the parent process.

The challenge is unifying proxy configuration across all three stacks with minimal code changes and support for runtime toggling.

## Goals / Non-Goals

**Goals:**
- User can configure an HTTP proxy URL via the Settings UI
- CLI `--proxy <url>` argument overrides the UI setting on launch
- Toggling proxy on/off takes effect immediately (no restart)
- All outbound HTTP/HTTPS traffic respects the proxy
- `localhost`, `127.0.0.1`, `[::1]` always bypass the proxy

**Non-Goals:**
- CIDR-based bypass list (`192.168.3.0/24`) — deferred
- Proxy authentication UI (basic auth via URL `user:pass@host` is sufficient)
- SOCKS proxy support (HTTP/HTTPS only)
- Proxy health checking / test button
- Per-session proxy configuration (single proxy for all sessions)

## Decisions

### Decision 1: `global-agent` for Node.js http/https proxy

| Option | Verdict |
|--------|---------|
| `global-agent` | ✅ **Selected** |
| `https-proxy-agent` per-request | ❌ Rejected |
| Electron `net.fetch()` replacement | ❌ Rejected |

**Rationale:** `global-agent` is a battle-tested npm package that monkey-patches Node.js's `http` and `https` modules globally by bootstrapping once. After calling `bootstrap()`, it monitors `process.env.HTTP_PROXY` / `HTTPS_PROXY` / `NO_PROXY` and routes all `http.request()` / `https.request()` calls through the proxy. This means:
- Zero changes to any of the 20+ `https.request()` calls in `allmanga.js`
- Zero changes to `http.get()` / `https.get()` in `downloads.js`
- The AllManga player server proxy (`getPlayerServer()` → `http.createServer()` → `https.request()` for proxying video) automatically routes through the proxy when it fetches upstream
- Toggling is just `process.env.HTTP_PROXY = newUrl` or `delete process.env.HTTP_PROXY`

Alternatives considered:
- `https-proxy-agent` requires modifying every `https.request()` call to pass `{ agent: new HttpsProxyAgent(url) }` — far too invasive
- Replacing all calls with `net.fetch()` (Electron's proxy-aware API) would require a complete rewrite of all networking code

### Decision 2: `session.setProxy()` for Electron sessions

Use Electron's built-in `session.setProxy()` on all three sessions. This is the standard, documented approach. Each session gets its own proxy config, but we apply the same settings to all three.

```js
await Promise.all([
  session.defaultSession.setProxy(config),
  session.fromPartition("persist:player").setProxy(config),
  session.fromPartition("persist:trailer").setProxy(config),
]);
```

The proxy config object uses `proxyRules` and `proxyBypassRules`:
```js
{
  proxyRules: `http=${proxyUrl};https=${proxyUrl}`,
  proxyBypassRules: "<local>",  // bypasses localhost/127.0.0.1/[::1]
}
```

### Decision 3: Subprocess proxy via environment variables

CLI subprocesses (yt-dlp, downloader binary) inherit `process.env.HTTP_PROXY` / `HTTPS_PROXY` automatically — no code changes needed for the downloader.

For yt-dlp specifically (in `allmanga.js:resolveWithYtdlp()`), it also supports `--proxy` argument which is more reliable since yt-dlp sometimes ignores environment variables in certain configurations. We pass `--proxy` explicitly.

### Decision 4: Dynamic reconfiguration IPC flow

```
Renderer                           Main Process
   │                                    │
   ├─ setProxyConfig({url, enabled}) ──→│
   │                                    ├─ 1. localStorage save
   │                                    ├─ 2. process.env.HTTP_PROXY = url|delete
   │                                    ├─ 3. global-agent auto-updates (env watcher)
   │                                    ├─ 4. session.defaultSession.setProxy(config)
   │                                    ├─ 5. persist:player session.setProxy(config)
   │                                    └─ 6. persist:trailer session.setProxy(config)
   │                                    │
   │←─ { ok: true } ───────────────────│
```

`global-agent` watches `process.env.HTTP_PROXY` changes via a `data`-event listener on the env object and reconfigures itself automatically — no re-bootstrap needed.

### Decision 5: CLI argument parsing

```js
const argv = process.argv.slice(2);
const proxyIdx = argv.indexOf('--proxy');
if (proxyIdx !== -1 && argv[proxyIdx + 1]) {
  proxyUrl = argv[proxyIdx + 1];
  proxyEnabled = true;
}
```

Parsed in `index.js` before `createWindow()`. If `--proxy` is provided, it overwrites the localStorage value and forces proxy enabled.

The `--proxy-bypass` argument is reserved for future use (CIDR bypass) but not parsed yet.

### Decision 6: Storage

| Key | Type | Location | Notes |
|-----|------|----------|-------|
| `PROXY_URL` | string | localStorage | e.g. `"http://proxy.example.com:8080"` |
| `PROXY_ENABLED` | boolean | localStorage | `true`/`false` |

Proxy URL may contain `user:pass@` for basic auth. Stored in plain localStorage (not secure storage) for simplicity — the proxy password is a routing credential, not an application secret. If users want encrypted storage, they can use OS-level environment variables instead.

## Risks / Trade-offs

| Risk | Mitigation |
|------|-----------|
| `global-agent` patches global `http`/`https` — could interfere with native Electron internal HTTP requests | `global-agent` respects `NO_PROXY` env var and the `global-agent/bootstrap` is designed for Electron. Electron's internal requests (auto-updater, etc.) use their own stack. |
| `session.setProxy()` is async — race condition if requests start before proxy is applied | Call `setProxy()` in `createWindow()` before `loadFile()`. For dynamic changes, the IPC handler awaits all sessions. |
| Proxy URL with authentication in localStorage is not encrypted | Proxy credentials are low-risk routing credentials. Document that users can use CLI `--proxy` or system env vars for sensitive proxies. |
| `global-agent` only monitors env at bootstrap time — env changes after bootstrap may not be reflected | Actually `global-agent` v3.x monitors `process.env` changes via a `Proxy` on `process.env` — setting `process.env.HTTP_PROXY` is sufficient. Verified in source. |
| `--proxy` CLI arg conflicts with Electron's `--js-flags` and other internal args | Electron's `--` separator or filtering on `process.argv` slices internal flags. Use `process.argv.slice(1).filter(a => !a.startsWith('--js-'))` to get user args. |
