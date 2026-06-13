// ── Runtime environment detection ─────────────────────────────────────────────
// Used by api.js and components to switch between Electron IPC, server-stream
// (Playwright on server), and local-stream (browser handles everything).

export const isElectron = typeof window !== "undefined" && !!window.electron;

/** Server-stream mode: Playwright on server handles player, TMDB via API */
export const isServerStream =
  !isElectron &&
  typeof window !== "undefined" &&
  window.__STREAMBERT_MODE === "server-stream";

/** Base URL for REST API calls (server-stream mode). Empty when in Electron or local-stream. */
export const API_BASE =
  isElectron || !isServerStream
    ? ""
    : window.location.origin || "http://localhost:8080";

export const WS_URL = isServerStream
  ? (API_BASE.replace(/^http/, "ws") + "/ws")
  : null;
