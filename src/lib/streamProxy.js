// ── Stream proxy (forwards video bytes without decoding) ──────────────────────
// Supports range requests for MP4 and direct proxy for HLS .ts segments.
// Extracted from allmanga.js getPlayerServer().

const http = require("http");
const https = require("https");

let _proxyServer = null;

/**
 * Create a local HTTP server that proxies video streams.
 * Same logic as allmanga.js getPlayerServer() but exposed as a standalone module.
 */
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
            const passHeaders = {};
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
            passHeaders["Access-Control-Allow-Origin"] = "*";
            passHeaders["Cache-Control"] = "no-store";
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

module.exports = { createStreamProxy, getProxyUrl, destroyProxy };
