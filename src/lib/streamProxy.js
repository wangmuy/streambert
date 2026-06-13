// ── Stream proxy (forwards video bytes without decoding) ──────────────────────
// Supports range requests for MP4 and direct proxy for HLS .ts segments.
// Extracted from allmanga.js getPlayerServer().

const http = require("http");
const https = require("https");

let _proxyServer = null;

/**
 * Fetch a URL and return its body (used internally).
 */
function fetchUrl(urlStr) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const lib = u.protocol === "https:" ? https : http;
    lib.get(urlStr, { headers: { "User-Agent": "Mozilla/5.0" } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        const loc = res.headers.location.startsWith("http")
          ? res.headers.location
          : new URL(res.headers.location, urlStr).href;
        res.resume();
        fetchUrl(loc).then(resolve).catch(reject);
        return;
      }
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => resolve(data));
    }).on("error", reject);
  });
}

/**
 * Proxy an HLS m3u8 playlist: download, rewrite all .ts segment URLs
 * to go through /api/proxy/stream, so the browser only needs to connect
 * to this server (no client-side proxy required).
 *
 * @param {string} m3u8Url - Original m3u8 URL
 * @param {string} proxyBase - Base URL for the proxy (e.g. "http://server:8080")
 * @returns {string} Rewritten m3u8 content
 */
async function proxyM3u8(m3u8Url, proxyBase) {
  const body = await fetchUrl(m3u8Url);
  const baseUrl = m3u8Url.substring(0, m3u8Url.lastIndexOf("/") + 1);

  // Rewrite each line that is a segment URL (not starting with #)
  const lines = body.split("\n");
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) return line;
    // Resolve relative URLs against the base
    const absUrl = trimmed.startsWith("http")
      ? trimmed
      : new URL(trimmed, baseUrl).href;
    return `/api/proxy/stream?url=${encodeURIComponent(absUrl)}`;
  });
  return rewritten.join("\n");
}

/** Create a local HTTP server that proxies video streams with Range support. */
function createStreamProxy() {
  if (_proxyServer) return Promise.resolve(_proxyServer);

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, "http://localhost");
      const target = url.searchParams.get("url");
      if (!target) {
        res.writeHead(400);
        res.end();
        return;
      }

      try {
        const targetUrl = new URL(target);
        const lib = targetUrl.protocol === "https:" ? https : http;
        const referer = url.searchParams.get("referer") || "https://allmanga.to";

        const proxyReq = lib.request(
          {
            hostname: targetUrl.hostname,
            path: targetUrl.pathname + targetUrl.search,
            method: req.method || "GET",
            headers: {
              "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:109.0) Gecko/20100101 Firefox/121.0",
              Referer: referer,
              Range: req.headers["range"] || "",
              Accept: "*/*",
            },
          },
          (proxyRes) => {
            const passHeaders = {
              "Access-Control-Allow-Origin": "*",
              "Cache-Control": "no-store",
            };
            for (const h of [
              "content-type",
              "content-length",
              "content-range",
              "accept-ranges",
              "last-modified",
              "etag",
            ]) {
              if (proxyRes.headers[h]) passHeaders[h] = proxyRes.headers[h];
            }
            const contentType = passHeaders["content-type"] || "";

            // If the response is an m3u8 playlist, buffer it and rewrite
            // segment URLs to go through this proxy.
            if (contentType.includes("mpegurl") || contentType.includes("x-mpegURL") || target.includes(".m3u8")) {
              let body = "";
              proxyRes.on("data", (c) => (body += c));
              proxyRes.on("end", () => {
                const baseUrl = target.substring(0, target.lastIndexOf("/") + 1);
                const lines = body.split("\n");
                const rewritten = lines.map((line) => {
                  const trimmed = line.trim();
                  if (!trimmed || trimmed.startsWith("#")) return line;
                  const absUrl = trimmed.startsWith("http")
                    ? trimmed
                    : new URL(trimmed, baseUrl).href;
                  return `/api/proxy/stream?url=${encodeURIComponent(absUrl)}`;
                });
                const newBody = rewritten.join("\n");
                passHeaders["content-type"] = "application/vnd.apple.mpegurl";
                passHeaders["Content-Length"] = String(Buffer.byteLength(newBody));
                res.writeHead(proxyRes.statusCode, passHeaders);
                res.end(newBody);
              });
              return;
            }

            // For everything else (.ts, mp4, etc.), stream through
            res.writeHead(proxyRes.statusCode, passHeaders);
            proxyRes.pipe(res);
          },
        );
        proxyReq.on("error", () => {
          res.writeHead(502);
          res.end();
        });
        req.pipe(proxyReq);
      } catch {
        res.writeHead(500);
        res.end();
      }
    });

    server.listen(0, "127.0.0.1", () => {
      _proxyServer = server;
      resolve(server);
    });
    server.on("error", reject);
  });
}

function getProxyUrl() {
  if (!_proxyServer) return null;
  const port = _proxyServer.address().port;
  return `http://127.0.0.1:${port}`;
}

function destroyProxy() {
  if (_proxyServer) {
    try {
      _proxyServer.close();
    } catch {}
    _proxyServer = null;
  }
}

module.exports = { createStreamProxy, getProxyUrl, destroyProxy, proxyM3u8 };
