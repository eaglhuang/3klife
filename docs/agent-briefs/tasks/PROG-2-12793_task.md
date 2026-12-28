---
doc_id: doc_task_7557
id: PROG-2-12793
title: 繪製次數量測工具（戰場 draw call 每秒取樣、超標快照、console 匯出，預設關）
status: in-progress
type: feat
priority: P2
owner: ClaudeCode_sonnet-5.6
started_at: 2026-12-29T00:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
---

## 目標

戰場開著時每秒記一次 draw call，超過門檻（常數，預設 500）時記下當下各頂層圖層的可渲染元件數與貼圖名分布，供效能排查。預設關，不影響正式包行為。

## 做法

- 數值來源：`director.root.device.numDrawCalls`（與既有 `PerfHud.ts` 同源）。
- 新檔：`assets/scripts/core/dev/DrawCallProbeFormat.ts`（純邏輯、不依賴 cc）與 `assets/scripts/core/dev/DrawCallProbe.ts`（接 cc，走節點樹）。
- 啟用：網址 `?qaDrawProbe=1`（沿用 QA 網址慣例，可與 `?qaBattle=1` 併用）。
- 接線：`ServiceLoader.ts` 首次初始化多呼叫一行 `startDrawCallProbe()`；`QaBattleEntry.ts` 的 `QA_BATTLE_QUERY` 加一個鍵，避免被「不認得的 qa* 參數」擋下。
- 不動 `BattleScene.ts`。
- 超標快照：各圖層的已啟用可渲染元件數與貼圖名分布，「各佔幾次」為推估（每元件以 1 次計，未計批次合併）。
- 記憶體：每秒序列環狀保留 1800 筆；超標快照保留 200 筆。
- console 掛鉤：`__qaDrawProbe.exportJson()`、`__qaDrawProbe.data()`、`__qaDrawProbe.clear()`。

## 驗收

- `tests/DrawCallProbe.test.ts` 單支 7 項通過（假節點走訪、門檻、快照排序、環狀上限、JSON 匯出）。
- 未跑 tsc、整套測試、建置、瀏覽器實測；由使用者於打包版驗收。

## notes

狀態: 實作完成，待打包版驗收。
驗證: `tests/DrawCallProbe.test.ts` 單支 7 項通過（rt.sh）。
變更: 新增 DrawCallProbe.ts、DrawCallProbeFormat.ts（含 .meta）、tests/DrawCallProbe.test.ts；小改 ServiceLoader.ts、QaBattleEntry.ts。BattleScene.ts 未動。
阻塞: cc 實際型別未在工作樹核對（creator-types 不在本機 node_modules），`getComponents(UIRenderer/MeshRenderer)` 與 `enabledInHierarchy` 需實機確認。
12/29 解鎖供併 v66，程式已推；實機部分待另行上鎖。
