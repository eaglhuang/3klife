---
id: PROG-2-11177
title: 第一年經濟數值調整：商業稅降為 105、季節收成入府庫糧草、食材換糧退回率接線
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T16:10:00+08:00
locked_files:
  - assets/resources/data/season-payroll.provisional.json
  - assets/resources/data/season-grain-harvest.provisional.json
  - assets/scripts/core/economy/SeasonalGrainHarvest.ts
  - assets/scripts/core/economy/LifeProductStock.ts
  - assets/scripts/core/managers/GameSession.ts
  - tests/SeasonalGrainHarvest.test.ts
  - tests/GeneralSalary.test.ts
  - docs/tasks/PROG-2-11177_task.md
notes: 依 audit-1208 第一年經濟模擬（黃金每季淨增無消耗、糧草第 4～11 季見底）。總 PM 數值裁定：三種玩家第 4 季不破產、糧草不見底但會緊、黃金有地方花。
---

# PROG-2-11177 第一年經濟數值調整

## 依據
- 模擬報告：`audit-1208/economy-sim.md`（12/08，唯讀）。
- 總 PM 裁定：三種玩家（只打仗／只生活／平均）第 4 季不破產，糧草不見底但會緊，黃金有地方花。

## 範圍
- 商業稅 `commerceTaxPercent` 110 → 105（每季府庫黃金淨增由 175 降為約 87，且仍為小幅成長）。
- 新增季節收成 `season-grain-harvest.provisional.json`（春 25、夏 35、秋 80、冬 10），季末第 ①b 步入府庫軍糧，不超過糧倉上限，屬於剛結束的那一季。
- 食材換糧：品目沒有正整數 grainValue 時退回 `foodToGrainRatePerUnit`（GameSession 傳入經濟錢包參數）。現有 6 種食材皆有 grainValue，行為不變。

## 未接線（本卡不做）
- 黃金→糧草換算 `computeGoldPerGrain` 無呼叫點。
- 武將市場買賣（planTrades）尚未進季末模擬，黃金的花費管道仍待市場接線。
- 糧草見底強制下架（GrainDepletionDelist）只在模擬之外驗證。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `tests/SeasonalGrainHarvest.test.ts` 通過（收成表、季序、查表、食材退回率）。
- 既有 GeneralSalary、LifeProductStock、EconomyWalletModel、LifeEconomySeasonE2E 測試通過。

## 狀態
- 完成（分支 claude-haiku/econ-season-1208，基底 claude-haiku/int-1207）。驗證：tsc 0；run-cli 12363 過、15 項因稀疏工作樹缺 artwork/mp4 之資產存在檢查失敗（與經濟無關）；compute-gate quick 4/4 通過。
