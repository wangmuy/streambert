// ── Runtime environment detection ─────────────────────────────────────────────
// Used by api.js and components to switch between Electron IPC and REST API.

export const isElectron = typeof window !== "undefined" && !!window.electron;

/** Base URL for REST API calls (server mode). Empty when in Electron mode. */
export const API_BASE = isElectron ? "" : (window.location.origin || "http://localhost:8080");

export const WS_URL = isElectron ? null : (API_BASE.replace(/^http/, "ws") + "/ws");
