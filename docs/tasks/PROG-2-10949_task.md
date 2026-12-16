---
doc_id: doc_task_3823
id: PROG-2-10949
title: 生活經濟存檔讀檔修復（巢狀欄位驗證）與季末掛單扣貨例外保護
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T11:00:00+08:00
---

# PROG-2-10949 生活經濟存檔讀檔修復與季末扣貨保護

## 依據
- 經濟代碼審查（基底 claude-haiku/int-1207-econfix，PR #3263）：(a) 存檔白名單只看頂層欄位，掛單、庫存、府庫、NPC 買家錢包、生活技能進度的巢狀內容未驗證，髒資料或舊檔可能讓遊戲壞掉；(b) 季末掛單「扣貨之後、寫入掛單表之前」若單筆例外中斷，已扣貨的商品會遺失。

## 範圍
- `assets/scripts/core/economy/EconomySaveGuard.ts`（新，純函式）：讀檔修復。數量負數或非數字→0（掛單數量 0 整筆丟棄）；缺欄→預設；未知品項→丟棄並 console.warn；掛單 id 重複→保留第一筆；府庫與個人錢包負數→0；生活技能負數經驗丟棄（作品帳本 `lifeWorks` 與 `__practiceQuota` 原樣交給原解析器）。
- `assets/scripts/core/managers/GameSession.ts`：讀檔流程改呼叫上列函式（`_economy`、`_marketListings`、`_generalProductStock`、生活技能分拆）。正常存檔讀回結果不變，存檔格式不變。
- `assets/scripts/core/economy/GeneralProductStock.ts`：`commitListingsWithStock` 的扣貨若拋例外，該筆視為不掛（reason `deduct-error`），已成立的前幾筆仍回傳寫入，不整批遺失。
- 測試：`tests/EconomySaveGuard.test.ts`（新）覆蓋各類髒資料、舊版存檔（沒有新欄位）讀回不爆、正常存檔不變、扣貨拋例外的前後筆保留。

## 未涵蓋
- `server/schema/sync06-patch-whitelist.ts`（伺服器端白名單）本卡未改深度驗證，仍只檢查頂層路徑。
- NPC 採購已由 `settleNpcMarketPurchases` 的注入／撤回機制保護（PROG-2-10937 既有），本卡未改其結構。
- 畫面未驗（未實跑遊戲，未建置）。

## 驗證
- 針對性：`tests/EconomySaveGuard.test.ts` 與 `tests/GeneralProductStock.test.ts` 共 19 項全過。
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `run-cli.ts` 全量：15 項失敗，皆為稀疏工作樹未簽出 `artwork/` 造成的圖檔存在檢查，以及既有「不展開 .values()」規則（與基底相同；本卡新增程式碼改用 Array.from，未新增命中）；本卡新增測試全數通過。
- `compute-gate --profile quick` 4/4 通過。

## notes
- 掛單數量 0 的項目（含負數修正後為 0）整筆丟棄，而非保留為 0 數量掛單。
- 扣貨例外視為不掛：若 item.consume 實際已扣但回應拋例外，該筆商品可能無掛單，需後續對帳（風險，見未涵蓋）。
