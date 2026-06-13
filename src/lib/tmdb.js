// ── TMDB API client (portable, no Electron dependency) ─────────────────────────
// Extracted from src/utils/api.js for server-side use.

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
 * Fetch from TMDB API using the server-side API key.
 * @param {string} path - e.g. "/trending/movie/week"
 * @param {string} apiKey - TMDB API key
 * @param {object} options - { language, page }
 */
async function tmdbFetch(path, apiKey, options = {}) {
  const lang = options.language || "en-US";
  const sep = path.includes("?") ? "&" : "?";
  const localizedPath = `${path}${sep}language=${lang}`;
  if (options.page) {
    localizedPath + `&page=${options.page}`;
  }

  const cacheKey = `${apiKey}|${localizedPath}`;
  const cached = getCached(cacheKey);
  if (cached) return cached;

  const res = await fetch(`${TMDB_BASE}${localizedPath}`, {
    headers: { Authorization: `Bearer ${apiKey}` },
  });

  if (res.status === 401 || res.status === 403) {
    throw new Error("TMDB auth error");
  }
  if (!res.ok) throw new Error(`TMDB ${res.status}`);

  const data = await res.json();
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
  tmdbSearch,
  getMovie,
  getTV,
  getTVSeason,
  getTrending,
};
