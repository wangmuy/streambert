## 1. Dependency & Bootstrap

- [x] 1.1 Add `global-agent` to `package.json` dependencies
- [x] 1.2 In `index.js`, bootstrap `global-agent` before app ready: `require('global-agent').bootstrap()`
- [x] 1.3 Add `PROXY_URL` and `PROXY_ENABLED` keys to `STORAGE_KEYS` in `src/utils/storage.js`

## 2. IPC Module: Proxy Configuration

- [x] 2.1 Create `src/ipc/proxy.js` with `getProxyConfig()` / `setProxyConfig()` functions that read/write localStorage via Electron's `ipcMain`
- [x] 2.2 Implement the reconfiguration flow in `setProxyConfig()`:
  - Save to localStorage
  - Set or delete `process.env.HTTP_PROXY` / `process.env.HTTPS_PROXY` / `process.env.NO_PROXY`
  - Call `session.setProxy()` on all 3 sessions (`defaultSession`, `persist:player`, `persist:trailer`) with `proxyRules` and `proxyBypassRules: "<local>"`
- [x] 2.3 Implement `applyProxyConfig()` helper that reads stored config and applies it (used at startup)
- [x] 2.4 Register IPC handlers `get-proxy-config` (read) and `set-proxy-config` (write) via `ipcMain.handle()`
- [x] 2.5 Wire `proxy.js` into `index.js`: register IPC, call `applyProxyConfig()` during startup

## 3. Preload Bridge

- [x] 3.1 Expose `getProxyConfig()` and `setProxyConfig()` in `preload.js` via `contextBridge`

## 4. Settings Page UI

- [x] 4.1 Add "Network" settings section in `SettingsPage.jsx` with:
  - Toggle switch for enable/disable
  - Text input for proxy URL (placeholder: `http://user:pass@host:port`)
  - Warning indicator when toggle is ON but URL is empty
  - "✓ Saved" feedback after save
- [x] 4.2 Implement save handler: calls `window.electron.setProxyConfig({ url, enabled })`
- [x] 4.3 Add `--proxy` CLI argument parsing in `index.js` before `createWindow()`; if provided, override stored config

## 5. Subprocess Proxy Support

- [x] 5.1 In `allmanga.js` `resolveWithYtdlp()`: read `process.env.HTTP_PROXY` and pass `--proxy` flag to `yt-dlp` if set

## 6. Verification

- [x] 6.1 Build the app (`npm run dev`) and verify no compilation errors
- [ ] 6.2 Verify proxy setting persists across restart (check localStorage)
- [ ] 6.3 Verify CLI `--proxy` argument overrides saved setting
- [ ] 6.4 Verify toggling proxy on/off works without restart
