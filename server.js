#!/usr/bin/env node
// ── Streambert Server Mode ────────────────────────────────────────────────────
// Runs as a standalone Node.js HTTP server.
//
// Modes:
//   local-stream (default) - Browser handles player directly (iframe).
//     Server provides SPA + TMDB proxy + AllManga resolution.
//     Requires browser to have direct internet access.
//
//   server-stream - Playwright on server handles player sources.
//     Server intercepts m3u8 via headless Chromium and proxies content.
//     Browser only needs LAN access to the server.
//
// Usage:
//   PORT=8080 node server.js                                    (local-stream)
//   PORT=8080 node server.js --mode server-stream --proxy ...   (server-stream)
//   npm run server
//
// Environment:
//   PORT          - HTTP server port (default 8080)
//   HOST          - bind address (default 0.0.0.0)
//   STREAMBERT_DATA_DIR - data directory (default ./userData)
//   HTTP_PROXY    - HTTP proxy URL for outgoing requests
//
// CLI arguments:
//   --proxy <url> - override HTTP_PROXY env
//   --mode <local-stream|server-stream> - player mode (default: local-stream)

const STREAMBERT_MODE = (() => {
  const modeIdx = process.argv.indexOf("--mode");
  if (modeIdx !== -1 && process.argv[modeIdx + 1] === "server-stream") {
    return "server-stream";
  }
  return "local-stream";
})();
console.log(`[server] mode: ${STREAMBERT_MODE}`);

// Parse --proxy CLI arg BEFORE bootstrapping global-agent (env must be set first)
// global-agent v3 reads GLOBAL_AGENT_HTTP_PROXY, not HTTP_PROXY directly.
const proxyArgIdx = process.argv.indexOf("--proxy");
if (proxyArgIdx !== -1 && process.argv[proxyArgIdx + 1]) {
  const proxyUrl = process.argv[proxyArgIdx + 1];
  process.env.GLOBAL_AGENT_HTTP_PROXY = proxyUrl;
  process.env.GLOBAL_AGENT_HTTPS_PROXY = proxyUrl;
  // Also set HTTP_PROXY/HTTPS_PROXY for subprocesses (yt-dlp, downloader, etc.)
  process.env.HTTP_PROXY = proxyUrl;
  process.env.HTTPS_PROXY = proxyUrl;
  process.env.NO_PROXY = "localhost,127.0.0.1,[::1]";
}

// Bootstrap global-agent for Node.js http/https proxy support
// (affects allmanga resolver, subtitle downloads, tmdb, etc.)
// MUST happen after HTTP_PROXY env is set.
try {
  require("global-agent").bootstrap();
  const proxyUrl = process.env.HTTP_PROXY;
  if (proxyUrl) console.log(`[server] global-agent proxy: ${proxyUrl}`);
} catch (e) {
  console.warn("[server] global-agent not available:", e.message);
}

const express = require("express");
const http = require("http");
const { WebSocketServer } = require("ws");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const tmdb = require("./src/lib/tmdb");
const anilist = require("./src/lib/anilist");
const settings = require("./src/lib/settings");
const streamProxy = require("./src/lib/streamProxy");

const PORT = parseInt(process.env.PORT || "8080", 10);
const HOST = process.env.HOST || "0.0.0.0";

// ── Playwright (lazy-loaded) ──────────────────────────────────────────────────
let _playwright = null;
let _browser = null;

async function getBrowser() {
  if (_browser) return _browser;
  try {
    _playwright = require("playwright");
    _browser = await _playwright.chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });
    console.log("[server] Playwright Chromium launched");
    return _browser;
  } catch (e) {
    console.error("[server] Playwright not available:", e.message);
    console.error("[server] Install with: npx playwright install chromium");
    return null;
  }
}

// ── Player page handler (Videasy/VidSrc/Vidking) ─────────────────────────────
// Loads a streaming site in a hidden Playwright page and intercepts m3u8 URLs.

const BLOCKED_HOSTS = [
  "google-analytics.com", "doubleclick.net", "googletagmanager.com",
  "googlesyndication.com", "googleapis.com", "gstatic.com",
  "fonts.googleapis.com", "fonts.gstatic.com",
];

async function openPlayerPage(sourceUrl, wsClients) {
  const browser = await getBrowser();
  if (!browser) return { ok: false, error: "Playwright not available" };

  console.log(`[playwright] opening page: ${sourceUrl.slice(0, 100)}`);

  const contextOptions = {
    userAgent:
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  };

  // Pass HTTP_PROXY to Playwright if configured
  const proxyUrl = process.env.HTTP_PROXY;
  if (proxyUrl) {
    contextOptions.proxy = { server: proxyUrl };
  }

  const context = await browser.newContext(contextOptions);

  // ── Route interception ──
  // Use a single handler for ad blocking and m3u8/vtt capture.
  // CSP stripping is omitted in server mode (browser handles it for proxied streams).
  await context.route("**/*", async (route) => {
    const url = route.request().url();
    try {
      const hostname = new URL(url).hostname;

      // Ad blocking
      if (BLOCKED_HOSTS.some((h) => hostname.includes(h))) {
        await route.abort();
        return;
      }

      // Capture m3u8 and notify connected WS clients
      if (url.includes(".m3u8")) {
        console.log(`[playwright] +++ m3u8 CAPTURED: ${url.slice(0, 120)}`);
        broadcastWS(wsClients, { type: "m3u8-found", url });
      }

      // Capture subtitles
      if (url.includes(".vtt")) {
        console.log(`[playwright] vtt found: ${url.slice(0, 80)}`);
        broadcastWS(wsClients, { type: "subtitle-found", url });
      }
    } catch {}

    // Continue normally for all non-blocked requests
    await route.continue().catch(() => {});
  });

  const page = await context.newPage();

  // Set a timeout for m3u8 discovery
  const m3u8Timeout = new Promise((resolve) => {
    setTimeout(() => resolve(null), 25000); // 25s timeout
  });

  try {
    console.log(`[playwright] navigating to ${sourceUrl.slice(0, 80)}...`);
    const response = await page.goto(sourceUrl, { waitUntil: "domcontentloaded", timeout: 20000 });
    const status = response ? response.status() : "no response";
    console.log(`[playwright] page loaded: HTTP ${status}`);

    // Try to click the play button (many sites require interaction to load video)
    try {
      // Wait a moment for the page JS to initialize
      await page.waitForTimeout(1000);
      // Try clicking the video element or common play button selectors
      const playSelectors = [
        "video",
        ".play-button",
        ".player-play",
        "[class*='play']",
        "button[aria-label*='Play']",
        "#play-btn",
        ".vjs-big-play-button",
        ".mejs-overlay-button",
      ];
      for (const selector of playSelectors) {
        const btn = await page.$(selector);
        if (btn) {
          await btn.click().catch(() => {});
          console.log(`[playwright] clicked: ${selector}`);
          break;
        }
      }
    } catch {
      // Play button click is best-effort
    }
  } catch (e) {
    console.log(`[playwright] page goto error: ${e.message}`);
  }

  // Wait for m3u8 to be captured (the route handler sends it via WS)
  console.log(`[playwright] waiting for m3u8...`);
  await m3u8Timeout;
  console.log(`[playwright] m3u8 wait complete`);

  // Close page after timeout
  try { await page.close(); } catch {}
  try { await context.close(); } catch {}

  return { ok: true };
}

// ── WebSocket broadcast ───────────────────────────────────────────────────────
function broadcastWS(clients, data) {
  const msg = JSON.stringify(data);
  for (const ws of clients || []) {
    try {
      if (ws.readyState === 1) ws.send(msg);
    } catch {}
  }
}

// ── Express app ───────────────────────────────────────────────────────────────
const app = express();
app.use(express.json());

// CORS for LAN access
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ── Static files (React SPA) ──
const distPath = path.join(__dirname, "dist");
app.use(express.static(distPath));

// ── TMDB API routes ──
// TMDB API key is sent by the browser client (api_key query param),
// the server NEVER stores client API keys.
function getApiKey(req) {
  return req.query.api_key || null;
}

app.get("/api/tmdb/*", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const tmdbPath = "/" + req.params[0];

    // Forward ALL query params (except api_key) to TMDB
    const queryParams = { ...req.query };
    delete queryParams.api_key;
    const queryString = Object.entries(queryParams)
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join("&");
    const fullPath = tmdbPath + (queryString ? "?" + queryString : "");

    const proxyUrl = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || "none";
    console.log(`[tmdb] proxying ${fullPath.slice(0, 120)} (proxy=${proxyUrl})`);
    const start = Date.now();
    const data = await tmdb.tmdbFetchSimplePath(fullPath, apiKey);
    console.log(`[tmdb] OK in ${Date.now() - start}ms`);
    res.json(data);
  } catch (e) {
    console.log(`[tmdb] FAIL ${req.params[0]}: ${e.message}`);
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tmdb/search/:type", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const data = await tmdb.tmdbSearch(req.query.query, apiKey, req.params.type, {
      language: req.query.language,
    });
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tmdb/trending/:mediaType/:timeWindow", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const data = await tmdb.getTrending(
      req.params.mediaType, req.params.timeWindow, apiKey,
      { language: req.query.language }
    );
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tmdb/movie/:id", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const data = await tmdb.getMovie(req.params.id, apiKey, {
      language: req.query.language,
    });
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tmdb/tv/:id", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const data = await tmdb.getTV(req.params.id, apiKey, {
      language: req.query.language,
    });
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/tmdb/tv/:id/season/:season", async (req, res) => {
  try {
    const apiKey = getApiKey(req);
    if (!apiKey) return res.status(401).json({ error: "api_key query param required" });
    const data = await tmdb.getTVSeason(
      req.params.id, parseInt(req.params.season), apiKey,
      { language: req.query.language }
    );
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── AniList routes ──
app.get("/api/anilist/search", async (req, res) => {
  try {
    const data = await anilist.fetchAnilistData(req.query.q, "ANIME");
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Settings routes ──
app.get("/api/settings", (req, res) => {
  try {
    const data = settings.getAllSettings();
    res.json(data);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put("/api/settings", (req, res) => {
  try {
    settings.setAllSettings(req.body);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get("/api/settings/secure/:key", (req, res) => {
  try {
    const value = settings.secureGet(req.params.key);
    res.json({ value });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.put("/api/settings/secure/:key", (req, res) => {
  try {
    settings.secureSet(req.params.key, req.body.value);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── Player routes ──
app.post("/api/player/open", async (req, res) => {
  try {
    const { url, source } = req.body;
    if (!url) return res.status(400).json({ error: "url required" });

    // For AllManga, use the direct resolution + stream proxy
    // For other sources (Videasy/VidSrc/Vidking), use Playwright
    const wsClients = req.wsClients || [];
    const result = await openPlayerPage(url, wsClients);
    res.json(result);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ── M3U8 proxy route ──
// Downloads the m3u8 playlist from the streaming CDN, rewrites all
// .ts segment URLs to go through our /api/proxy/stream, so the browser
// only needs to connect to this server (no client-side proxy needed).
app.get("/api/proxy/m3u8", async (req, res) => {
  try {
    const url = req.query.url;
    if (!url) return res.status(400).send("url required");
    const proxyBase = `${req.protocol}://${req.get("host")}`;
    const content = await streamProxy.proxyM3u8(url, proxyBase);
    res.setHeader("Content-Type", "application/vnd.apple.mpegurl");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");
    res.send(content);
  } catch (e) {
    res.status(502).send("m3u8 proxy error: " + e.message);
  }
});

// ── Stream proxy route ──
app.get("/api/proxy/stream", async (req, res) => {
  try {
    const target = req.query.url;
    if (!target) return res.status(400).send("url required");

    const server = await streamProxy.createStreamProxy();
    const proxyPort = server.address().port;

    // Redirect to the local proxy, which handles Range requests properly
    const proxyUrl = `http://127.0.0.1:${proxyPort}/proxy?url=${encodeURIComponent(target)}&referer=${encodeURIComponent(req.query.referer || "")}`;

    // Forward range headers
    const options = {
      hostname: "127.0.0.1",
      port: proxyPort,
      path: `/proxy?url=${encodeURIComponent(target)}&referer=${encodeURIComponent(req.query.referer || "")}`,
      method: req.method,
      headers: {
        Range: req.headers["range"] || "",
      },
    };

    const http = require("http");
    const proxyReq = http.request(options, (proxyRes) => {
      const passHeaders = {};
      for (const h of [
        "content-type", "content-length", "content-range",
        "accept-ranges", "last-modified", "etag",
      ]) {
        if (proxyRes.headers[h]) passHeaders[h] = proxyRes.headers[h];
      }
      passHeaders["Access-Control-Allow-Origin"] = "*";
      res.writeHead(proxyRes.statusCode, passHeaders);
      proxyRes.pipe(res);
    });
    proxyReq.on("error", () => {
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    req.pipe(proxyReq);
  } catch (e) {
    if (!res.headersSent) res.status(500).send(e.message);
  }
});

// ── Fallback: serve React SPA for all unmatched routes, injecting mode ──
app.get("*", (req, res) => {
  const indexPath = path.join(distPath, "index.html");
  if (!fs.existsSync(indexPath)) return res.status(404).send("Not built yet. Run: npx vite build");
  let html = fs.readFileSync(indexPath, "utf8");
  html = html.replace(
    "</head>",
    `<script>window.__STREAMBERT_MODE='${STREAMBERT_MODE}'</script></head>`,
  );
  res.send(html);
});

// ── Create HTTP server with WebSocket ─────────────────────────────────────────
const server = http.createServer(app);

const wss = new WebSocketServer({ server, path: "/ws" });
const wsClients = new Set();

wss.on("connection", (ws) => {
  wsClients.add(ws);
  console.log("[server] WebSocket client connected");

  ws.on("close", () => {
    wsClients.delete(ws);
    console.log("[server] WebSocket client disconnected");
  });
});

// Make wsClients available to routes via req
app.use((req, res, next) => {
  req.wsClients = wsClients;
  next();
});

// ── Start ─────────────────────────────────────────────────────────────────────
server.listen(PORT, HOST, () => {
  const proxyUrl = process.env.HTTP_PROXY || process.env.HTTPS_PROXY || "none";
  console.log(`[server] Streambert ready at http://${HOST}:${PORT}`);
  console.log(`[server] Mode: ${STREAMBERT_MODE}`);
  console.log(`[server] Data directory: ${settings.DATA_DIR}`);
  console.log(`[server] HTTP proxy: ${proxyUrl}`);
});
