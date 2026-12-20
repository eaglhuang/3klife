---
name: cocos-editor-restart
description: 無人值班時重開 3KLife 的 Cocos Creator Editor（Editor 預覽跑舊程式、MCP 連不上、使用者不在）。先試輕量刷新，不行才用 tools_node/cocos-editor-restart.ps1 重開。USE FOR: 編輯器重開、MCP 連不上、預覽跑舊程式、無人時恢復編輯器。DO NOT USE FOR: 使用者在場且可自行重開時；有未存場景變更時（只回報，不重開）。
---

# Cocos Editor 重開（無人值班用）

## 何時用

- Editor 預覽（7456）跑的是舊程式，刷新後仍不生效。
- Cocos MCP（埠號見 `settings/mcp-server.json`，目前 28113）連不上或工具全部逾時。
- 使用者不在，無法手動重開編輯器。

使用者在場時，優先請使用者自己重開，不要自行重開。

## 步驟

### 1. 先試輕的

用 MCP `mcp__cocos-3klife-e2791d__project_refresh_assets` 刷新資源。
刷新後若預覽與 MCP 都恢復正常，就結束，不重開。

### 2. 檢查未存變更

用 MCP `mcp__cocos-3klife-e2791d__sceneAdvanced_query_scene_dirty` 查場景是否有未存變更。
- 有未存變更：**不重開**，改為回報使用者（列出場景與變更狀態），等待人工處理。
- 查詢失敗（MCP 連不上）：視為無法確認，同樣不重開，回報。

### 3. 取得重開鎖

同一時間只允許一個 session 重開編輯器。鎖檔位置：

`C:\Users\User\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_03120af9-ac62-46b8-9065-0c9ffbccd90e\editor-restart.lock`

- 若鎖檔已存在：讀取內容，若寫入時間在 30 分鐘內，代表另一個 session 正在重開，本次放棄並回報。若超過 30 分鐘，視為殘留，可刪除後重新建立。
- 若不存在：寫入目前時間（RFC3339）與 session 名稱（例如 `session=<名稱>`）。

### 4. 乾跑

先執行乾跑，確認會關哪些 PID、會用哪個編輯器路徑：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/cocos-editor-restart.ps1 -DryRun
```

### 5. 重開

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/cocos-editor-restart.ps1
```

- 只會關閉命令列含本專案路徑的 `CocosCreator.exe`，不碰其他專案的 Cocos。
- 先 CloseMainWindow，等 20 秒，仍在執行才 Stop-Process。
- 之後每 10 秒輪詢，最多 5 分鐘，直到 `http://localhost:7456` 回 200 且 MCP 埠可連。輸出 `READY`（結束碼 0）或 `TIMEOUT`（結束碼 1）。

### 6. 收尾

- 刪除鎖檔（不論成功或失敗都要刪）。
- 用 MCP 再確認一次預覽與 MCP 狀態，並把結果回報。

## 備援：腳本無法關閉編輯器

若腳本回報無法關閉（例如行程仍存在、Stop-Process 失敗），可用 computer-use 點選編輯器視窗的關閉鈕：

1. 先確認步驟 2 的場景沒有未存變更。
2. 呼叫 `request_access` 取得編輯器視窗權限。
3. 點選視窗關閉鈕，等待行程結束後，再執行步驟 5 的腳本重開。

關閉前若有任何疑慮（例如無法確認是否有未存變更），不要點關閉，改為回報。

## 禁止事項

- 不要用 `--force` 或直接殺掉其他專案的 Cocos 行程。
- 不要在場景有未存變更時重開。
- 不要開第二個編輯器實例來取代重開。
- 鎖檔存在且未過期時，不要強行重開。
