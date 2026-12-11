---
id: PROG-2-10816
title: 推進一季季報開啟時當機（UIManager 殘留舊場景控制器）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T04:30:00+08:00
doc_id: doc_task_3737
---

# PROG-2-10816 推進一季季報開啟時當機

## 依據
- 整合版實玩兩次重現：推進一季後 `TypeError: Cannot read properties of null (reading 'show')`（季報控制器 show）。

## 根因（已驗證部分）
- `UIManager`（`services().ui`）是程序共用單例，場景切換不清空登記表。
- `LobbyScene.onDestroy` 只 `closeAll()`，不取消本實例登記的控制器；`_createSeasonReportController` 等閉包綁定舊 `LobbyScene` 實例。
- 離開後進入新大廳實例，`open(SeasonReport)` 會直接走舊控制器，不走場景的補建（missing resolver）流程。
- 「`_seasonReportPanel` 為 null」的確切來源未能靜態追到（欄位只在建構子與掛載時賦值），以本修正移除舊控制器為準。

## 範圍
- `assets/scripts/core/managers/UIManager.ts`：新增 `unregister(uiId, controller)`（身分比對，不誤刪新登記）。
- `assets/scripts/ui/scenes/LobbyScene.ts`：登記一律經 `_registerOwnedUi`；`onDestroy` 呼叫 `_unregisterOwnedUi`。
- `tests/UIManager.test.ts`：三個重現與回歸測試。

## 驗收
- `tests/UIManager.test.ts` 新增測試通過；tests/run-cli.ts 全綠。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `compute-gate.js --profile quick` 4/4 通過。

## notes
2026-12-06 | in-progress | 修改 UIManager.unregister、LobbyScene 登記歸屬、新增單元測試 | 未建置 CLI | 無
