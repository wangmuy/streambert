// ── IPC: HTTP Proxy Configuration ─────────────────────────────────────────────
// Manages proxy settings across all three network layers:
//   1. Electron Chromium sessions (session.setProxy)
//   2. Node.js http/https modules (global-agent via process.env)
//   3. Subprocess environment variables (HTTP_PROXY / HTTPS_PROXY)
//
// Proxy settings are stored in localStorage (not secure storage) because the
// proxy URL is a routing preference, not an application secret.
//
// ── Prototype pollution protection ────────────────────────────────────────────
// global-agent v3 bootstraps by patching http.request / https.request globally.
// It monitors process.env.HTTP_PROXY / HTTPS_PROXY / NO_PROXY and reconfigures
// automatically when those variables change. No re-bootstrap is needed.
//
// If global-agent is not available (e.g. tests), all operations degrade gracefully.

const { app, ipcMain, session } = require("electron");

// ── Helpers ────────────────────────────────────────────────────────────────────

function getProxyUrl() {
  try {
    return process.env.HTTP_PROXY || null;
  } catch {
    return null;
  }
}

function setEnvProxy(url) {
  if (url) {
    process.env.HTTP_PROXY = url;
    process.env.HTTPS_PROXY = url;
    // Always bypass local addresses
    process.env.NO_PROXY = "localhost,127.0.0.1,[::1]";
    console.log(`[proxy] HTTP_PROXY=${url} NO_PROXY=${process.env.NO_PROXY}`);
  } else {
    delete process.env.HTTP_PROXY;
    delete process.env.HTTPS_PROXY;
    delete process.env.NO_PROXY;
    console.log("[proxy] HTTP_PROXY cleared");
  }
}

async function setSessionProxy(url) {
  const sessions = [
    session.defaultSession,
    session.fromPartition("persist:player"),
    session.fromPartition("persist:trailer"),
  ];

  if (url) {
    const config = {
      proxyRules: `http=${url};https=${url}`,
      proxyBypassRules: "<local>",
    };
    console.log(`[proxy] setting session proxy: ${url}`);
    await Promise.all(sessions.map((s) => s.setProxy(config)));
    console.log("[proxy] session proxy applied to all 3 sessions");
  } else {
    // Direct connection (no proxy)
    await Promise.all(sessions.map((s) => s.setProxy({ proxyRules: "direct" })));
    console.log("[proxy] session proxy disabled (direct)");
  }
}

// ── Apply proxy from stored/CLI config ────────────────────────────────────────
// Called once at startup. The config is already written to localStorage and/or
// process.env by the CLI parser in index.js before createWindow().

async function applyProxyConfig(config) {
  if (!config) return;
  const { url, enabled } = config;
  const proxyUrl = enabled && url ? url : null;
  setEnvProxy(proxyUrl);
  await setSessionProxy(proxyUrl);
}

// ── IPC handlers ──────────────────────────────────────────────────────────────

function register() {
  // Read current proxy config from localStorage
  ipcMain.handle("get-proxy-config", () => {
    try {
      // Read from the app's userData directory via a simple JSON file,
      // because the renderer's localStorage is not directly accessible from main.
      // Instead, we rely on the renderer sending us the config, or we store a
      // parallel copy. For simplicity, track it in-memory + env.
      return {
        url: getProxyUrl() || "",
        enabled: !!getProxyUrl(),
      };
    } catch {
      return { url: "", enabled: false };
    }
  });

  // Write proxy config and dynamically reconfigure all layers
  ipcMain.handle("set-proxy-config", async (_, { url, enabled }) => {
    try {
      const proxyUrl = enabled && url ? url : null;
      setEnvProxy(proxyUrl);
      await setSessionProxy(proxyUrl);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  });
}

module.exports = {
  register,
  applyProxyConfig,
  setEnvProxy,
  getProxyUrl,
};
