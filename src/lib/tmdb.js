// ── TMDB API client (portable, no Electron dependency) ─────────────────────────
// Uses https.request() instead of fetch() so global-agent can intercept and
// route through HTTP_PROXY.

const https = require("https");
const TMDB_BASE = "https://api.themoviedb.org/3";

// ── In-memory response cache ──
const _cache = new Map();
const CACHE_TTL = 5 * 60 * 1000;

function getCached(key) {
  const entry = _cache.get(key);
  if (entry && Date.now() < entry.expiresAt) return entry.data;
  _cache.delete(key);
  return null;
}

function setCache(key, data) {
  _cache.set(key, { data, expiresAt: Date.now() + CACHE_TTL });
  if (_cache.size > 80) {
    const now = Date.now();
    for (const [k, v] of _cache) {
      if (now >= v.expiresAt) _cache.delete(k);
    }
  }
}

/**
 * HTTPS request helper (patched by global-agent → respects HTTP_PROXY).
 */
function httpsGet(urlStr, headers = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(urlStr);
    const req = https.request(
      {
        hostname: u.hostname,
        path: u.pathname + u.search,
        method: "GET",
        headers: {
          "User-Agent": "Streambert/2.5",
          ...headers,
        },
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          resolve({ status: res.statusCode, body: data });
        });
      },
    );
    req.on("error", reject);
    req.setTimeout(15000, () => {
      req.destroy();
      reject(new Error("timeout"));
    });
    req.end();
  });
}

/**
 * Fetch from TMDB API using a pre-built path (including query params).
 * Used by server.js catch-all route to forward all request params directly.
 */
async function tmdbFetchSimplePath(fullPath, apiKey) {
  const cacheKey = `${apiKey}|${fullPath}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `${TMDB_BASE}${fullPath}`;
  console.log(`[tmdb] GET ${url.slice(0, 120)}...`);
  const res = await httpsGet(url, {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  });
  console.log(`[tmdb] response ${res.status} (${res.body.length} bytes)`);

  if (res.status === 401 || res.status === 403) {
    throw new Error("TMDB auth error");
  }
  if (res.status >= 400) throw new Error(`TMDB ${res.status}`);

  let data;
  try {
    data = JSON.parse(res.body);
  } catch (e) {
    console.log(`[tmdb] JSON parse error: ${e.message}, body: ${res.body.slice(0, 200)}`);
    throw new Error("Invalid JSON from TMDB");
  }
  setCache(cacheKey, data);
  return data;
}

/**
 * Fetch from TMDB API via https.request (respects global-agent proxy).
 */
async function tmdbFetch(path, apiKey, options = {}) {
  const lang = options.language || "en-US";
  const sep = path.includes("?") ? "&" : "?";
  let localizedPath = `${path}${sep}language=${lang}`;
  if (options.page) {
    localizedPath += `&page=${options.page}`;
  }

  const cacheKey = `${apiKey}|${localizedPath}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const url = `${TMDB_BASE}${localizedPath}`;
  console.log(`[tmdb] GET ${url.slice(0, 120)}...`);
  const res = await httpsGet(url, {
    Authorization: `Bearer ${apiKey}`,
    Accept: "application/json",
  });
  console.log(`[tmdb] response ${res.status} (${res.body.length} bytes)`);

  if (res.status === 401 || res.status === 403) {
    throw new Error("TMDB auth error");
  }
  if (!res.ok && res.status >= 400) throw new Error(`TMDB ${res.status}`);

  let data;
  try {
    data = JSON.parse(res.body);
  } catch (e) {
    console.log(`[tmdb] JSON parse error: ${e.message}, body: ${res.body.slice(0, 200)}`);
    throw new Error("Invalid JSON from TMDB");
  }
  setCache(cacheKey, data);
  return data;
}

/**
 * Search TMDB for movies/TV.
 */
async function tmdbSearch(query, apiKey, type = "multi", options = {}) {
  const params = new URLSearchParams({ query });
  if (options.language) params.set("language", options.language);
  if (options.page) params.set("page", options.page);
  return tmdbFetch(`/search/${type}?${params}`, apiKey, options);
}

/**
 * Get movie details.
 */
async function getMovie(id, apiKey, options = {}) {
  return tmdbFetch(`/movie/${id}`, apiKey, options);
}

/**
 * Get TV series details.
 */
async function getTV(id, apiKey, options = {}) {
  return tmdbFetch(`/tv/${id}`, apiKey, options);
}

/**
 * Get TV season details.
 */
async function getTVSeason(id, season, apiKey, options = {}) {
  return tmdbFetch(`/tv/${id}/season/${season}`, apiKey, options);
}

/**
 * Get trending.
 */
async function getTrending(mediaType = "all", timeWindow = "week", apiKey, options = {}) {
  return tmdbFetch(`/trending/${mediaType}/${timeWindow}`, apiKey, options);
}

module.exports = {
  tmdbFetch,
  tmdbFetchSimplePath,
  tmdbSearch,
  getMovie,
  getTV,
  getTVSeason,
  getTrending,
};
