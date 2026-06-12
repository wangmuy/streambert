---
name: api-endpoint
description: Quick reference for IPC and API endpoint patterns
disable_model_invocation: true
---

# api-endpoint — IPC/API 端点参考

当需要创建或修改 IPC 通信或 API 调用时参考。

## IPC 模式 (src/ipc/)

```js
// 主进程 (main process)
ipcMain.handle("channel-name", async (event, args) => {
  // ...
  return result;
});

// 渲染进程 (renderer)
const result = await window.electronAPI.invoke("channel-name", args);
```

## 现有 IPC 模块

| 模块 | 文件 | 用途 |
|------|------|------|
| allmanga | src/ipc/allmanga.js | 漫画源 |
| blockStats | src/ipc/blockStats.js | 拦截统计 |
| downloads | src/ipc/downloads.js | 下载管理 |
| player | src/ipc/player.js | 播放器控制 |
| storage | src/ipc/storage.js | 本地存储 |
| subtitles | src/ipc/subtitles.js | 字幕管理 |

## TMDB API 模式

```js
const url = `https://api.themoviedb.org/3/${endpoint}`;
const options = {
  method: "GET",
  headers: {
    accept: "application/json",
    Authorization: `Bearer ${TMDB_API_TOKEN}`,
  },
};
```
