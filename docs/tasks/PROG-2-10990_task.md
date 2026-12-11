---
doc_id: doc_task_3879
id: PROG-2-10990
title: 存檔白名單補掛單／成品庫存／入庫季／欠薪警告名單（生活經濟存讀缺口）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T09:30:00+08:00
---

# PROG-2-10990 存檔白名單補缺口

## notes
- 狀態：完成，draft PR #3295（base claude-haiku/int-1207）。

## 依據
- 基底：`origin/claude-haiku/int-1207`。
- 來源：PR #3291（`claude-haiku/life-save-roundtrip-1207`，draft）的往返測試發現，玩家重載後掛單、成品庫存、入庫季、欠薪警告會消失。
- PR #3275（`sync-whitelist-nested`）與 #3280（`sync-item-table`）只改 `server/schema/sync06-*` 與伺服器 `/sync/delta` 白名單，未碰客戶端 `PlayerSaveService`，因此本卡不重做它們的範圍。

## 範圍
- `assets/scripts/core/services/PlayerSaveService.ts`：`validatePlayerSaveSnapshot` 補 `marketListings`、`generalProductStock`、`generalSeasonProductSeason`。
  - 型別嚴格：掛單非陣列、庫存非物件、入庫季非非負整數時拒收（讀檔會退回備份）；`null` 入庫季視同未入庫。
  - 掛單與庫存逐筆交給既有 `EconomySaveGuard`（`guardMarketListings`、`guardGeneralProductStock`）修復，壞筆丟棄。
  - 舊檔缺欄位：不寫出該欄，讀回預設值。未知欄位仍丟棄。
- `assets/scripts/core/managers/GameSession.ts`：存檔寫出 `salaryLedger` 時一併寫入 `warned`（非空才寫）。
- `tests/LifeEconomySaveRoundtrip.test.ts`：取自 PR #3291，原 skip 的掛單／庫存／入庫季、欠薪警告改為實測；新增驗證器舊檔相容、型別拒收、未知欄位丟棄測試。
  - 依賴：PR #3291 測試檔；若 #3291 先合併，本分支的版本應取代它。

## 仍缺（未在本卡）
- 生活圈首次進入引導旗標：本分支沒有該旗標，無存檔欄位可接。
- 粗掃 `GameSession` 存檔欄位與驗證器回傳欄位，未見其他漏欄（`resources` 子欄、`salaryLedger.lastSettledSeason` 已由既有路徑處理）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit`：錯誤 0。
- `tests/LifeEconomySaveRoundtrip.test.ts` 單獨執行：5 通過、1 skip（引導旗標）。
- `node tools_node/check-api-bypass.js`：通過，繞過點由基準 132 降至 128（本卡未新增繞過）。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`：4/4 通過。
- 全量 `run-cli.ts`：16 失敗、11704 通過、4 skip。失敗項目為：稀疏工作樹缺 artwork 素材（14 項，均為貼圖／影片 ENOENT 或缺圖斷言）、`IterableSpreadGuard` 指出其他檔案既有的 `Object.keys` 展開（本卡未碰）、`sync06-known-product-item-ids.json` 漂移（屬 PR #3280 範圍）。

## 不做
- 不改戰場、傳承、學府相關檔案。
- 不新增 localStorage 直寫，存檔一律走 `PlayerSaveService` 與 `GameSession.save`。
