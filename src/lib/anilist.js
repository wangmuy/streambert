// ── AniList API client (portable, no Electron dependency) ──────────────────────

const ANILIST_API = "https://graphql.anilist.co";

const SEARCH_QUERY = `
query ($search: String, $type: MediaType) {
  Media(search: $search, type: $type, sort: SEARCH_MATCH) {
    id
    idMal
    title { romaji english native }
    description(asHtml: false)
    coverImage { extraLarge large }
    bannerImage
    genres
    averageScore
    episodes
    status
    season
    seasonYear
    studios(isMain: true) { nodes { name } }
    startDate { year month }
    relations {
      edges {
        relationType
        node {
          id
          type
          format
          title { romaji english }
          episodes
          startDate { year month }
          seasonYear
        }
      }
    }
  }
}`;

const CACHE_KEY = "streambert_anilistCache";
const CACHE_TTL = 1000 * 60 * 60 * 24 * 7; // 7 days

let _cache = null;

function getCache() {
  if (_cache) return _cache;
  try {
    const raw = typeof localStorage !== "undefined"
      ? localStorage.getItem(CACHE_KEY)
      : null;
    if (!raw && typeof global !== "undefined") {
      // In server mode, try a simple file
      const fs = require("fs");
      const path = require("path");
      const cacheFile = path.join(
        process.env.STREAMBERT_DATA_DIR || process.cwd(),
        "anilist-cache.json"
      );
      try {
        const raw = fs.readFileSync(cacheFile, "utf8");
        _cache = JSON.parse(raw);
        return _cache;
      } catch {}
    }
    _cache = raw ? JSON.parse(raw) : {};
  } catch {
    _cache = {};
  }
  return _cache;
}

function flushCache() {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem(CACHE_KEY, JSON.stringify(_cache));
    }
    const fs = require("fs");
    const path = require("path");
    const cacheFile = path.join(
      process.env.STREAMBERT_DATA_DIR || process.cwd(),
      "anilist-cache.json"
    );
    fs.writeFileSync(cacheFile, JSON.stringify(_cache), "utf8");
  } catch {}
}

async function searchAnime(title) {
  const res = await fetch(ANILIST_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      query: SEARCH_QUERY,
      variables: { search: title, type: "ANIME" },
    }),
  });
  const json = await res.json();
  return json?.data?.Media || null;
}

async function fetchAnilistData(title, type = "ANIME", tmdbId = null) {
  const cacheKey = tmdbId
    ? `${type}__tmdb_${tmdbId}`
    : `${type}__${title.toLowerCase().trim()}`;

  // Evict stale entries on load
  const cache = getCache();
  const entry = cache[cacheKey];
  if (entry && Date.now() - entry.ts <= CACHE_TTL) {
    return entry.data;
  }

  try {
    const data = await searchAnime(title);
    cache[cacheKey] = { data, ts: Date.now() };
    flushCache();
    return data;
  } catch {
    if (entry) return entry.data;
    return null;
  }
}

module.exports = { fetchAnilistData, searchAnime };
