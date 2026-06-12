---
name: electron-best-practices
description: Electron + React best practices for building secure, production-ready desktop applications
disable_model_invocation: false
---

# Electron Best Practices

Guide for building secure, production-ready Electron applications with React. Covers IPC patterns, security, packaging, and multi-window architecture.

## Security

### Context Isolation
```js
// preload.js — always enable contextIsolation
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  invoke: (channel, ...args) => ipcRenderer.invoke(channel, ...args),
  on: (channel, callback) => ipcRenderer.on(channel, callback),
});
```

### IPC Validation
```js
// main process — validate all IPC inputs
ipcMain.handle("download:start", async (event, { url, filename }) => {
  if (typeof url !== "string" || typeof filename !== "string") {
    throw new Error("Invalid arguments");
  }
  // Sanitize filename to prevent path traversal
  const safeName = path.basename(filename);
  // ... proceed
});
```

### CSP (Content Security Policy)
```html
<meta
  http-equiv="Content-Security-Policy"
  content="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'"
/>
```

## IPC Communication (Streambert pattern)

| Process | File | Pattern |
|---------|------|---------|
| Main | src/ipc/*.js | `ipcMain.handle("channel", handler)` |
| Preload | preload.js | `contextBridge.exposeInMainWorld("electronAPI", ...)` |
| Renderer | src/**/*.jsx | `window.electronAPI.invoke("channel", args)` |

## Packaging (Streambert electron-builder config)

```json
{
  "appId": "com.truelockmc.streambert",
  "productName": "Streambert",
  "directories": { "buildResources": "build" },
  "files": ["dist/**/*", "index.js", "preload.js", "src/ipc/**/*"]
}
```

## Multi-Window

- Use `BrowserWindow` for separate windows (popout player)
- Share data via IPC, not globals
- Preload script per window for security

## Testing with Playwright

```js
const { _electron: electron } = require("playwright");
const app = await electron.launch({ args: ["."] });
const window = await app.firstWindow();
await window.screenshot({ path: "screenshot.png" });
```

## Quick Reference

| Topic | Pattern |
|-------|---------|
| Invoke (request-response) | `ipcRenderer.invoke` + `ipcMain.handle` |
| Send (fire-and-forget) | `ipcRenderer.send` + `ipcMain.on` |
| Main → Renderer | `webContents.send` + `ipcRenderer.on` |
| File dialogs | `dialog.showOpenDialog` |
| Auto-update | `electron-updater` with `electron-builder` |
