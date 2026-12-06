---
id: PROG-2-10851
title: 生活經濟閉環純邏輯：練習成品入庫＋食物成品換糧草換算
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T12:05:00+08:00
doc_id: doc_task_3773
---

# PROG-2-10851 生活經濟閉環純邏輯：練習成品入庫＋食物成品換糧草換算

## 依據
- 生活經濟循環落差表（d39，唯讀盤點）第 2 項「成品入庫存」❌、第 7 項「食物換糧草」🔷。
- 規格：`docs/遊戲規格文件/系統規格書/生活經濟閉環規格書_包18.md` §七、§八；口述 project_economy_loop_1203。
- 成品表：`assets/resources/data/market-goods-provisional.json`（每技能一種成品，食物類帶 `defaultFoodMode`）。

## 範圍
- 新增 `assets/scripts/core/economy/LifeProductStock.ts`（純邏輯，不依賴 cc）：
  - 練習結果 → 成品入庫意圖（依練習 outcome 與 `life-product-stock.provisional.json` 的產出表）。
  - 成品入庫：經 `IInventoryPort.grant` 寫入，回傳入庫明細。
  - 食物成品換糧草：依武將／玩家偏好（`換糧`／`上架`／`保留`）解析每項政策，換糧部分經 `convertFoodToGrain`（rate 取各成品 `grainValue`）產出府庫糧草分錄與背包扣貨。
- 新增資料 `assets/resources/data/life-product-stock.provisional.json`（產出表、itemId 規則、偏好預設值；數值 provisional）。
- 新增測試 `tests/LifeProductStock.test.ts`（匯出 `createLifeProductStockSuite()`）。

## 不做
- 不改 `GameSession.ts`（傳承／學府／戰場相關檔不碰）；接線點回報於 PR。
- 不做任何畫面（UI 另卡）。
- 不改 `SeasonPayrollRule.ts`（它只接單一 `foodToGrainRate`，本卡以每項 grainValue 直接呼叫 `convertFoodToGrain`，接線點回報）。

## 驗收
- 單元測試通過（練習 outcome 產出、未知技能拒絕、入庫數量、食物換糧守恆、偏好解析、資料 JSON 結構）。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop` 通過。

## 待裁定
- 練習產出數量與 outcome 對應（provisional）。
- 成品 itemId 規則是否需要登入 item-config.json。

## notes
- 2026-12-06 | in-progress | 開卡（reserve PROG-2 → PROG-2-10851）；純邏輯，無畫面。
