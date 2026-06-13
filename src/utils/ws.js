// ── WebSocket client for server mode ──────────────────────────────────────────
// Connects to the server's WebSocket and provides event hooks for player
// components. Only used in browser (non-Electron) mode.

import { isElectron, WS_URL } from "./env";

let ws = null;
const listeners = {};

export function connectWS() {
  if (isElectron || !WS_URL) return;
  if (ws && ws.readyState === WebSocket.OPEN) return;

  try {
    ws = new WebSocket(WS_URL);
    ws.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);
        const handlers = listeners[data.type] || [];
        handlers.forEach((fn) => fn(data));
      } catch {}
    };
    ws.onclose = () => {
      ws = null;
      // Auto-reconnect after 3s
      setTimeout(connectWS, 3000);
    };
    ws.onerror = () => {};
  } catch {}
}

export function disconnectWS() {
  if (ws) {
    ws.close();
    ws = null;
  }
}

export function onWS(type, fn) {
  if (!listeners[type]) listeners[type] = [];
  listeners[type].push(fn);
  return () => {
    listeners[type] = listeners[type].filter((f) => f !== fn);
  };
}

export function sendWS(data) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}
