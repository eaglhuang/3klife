---
id: PROG-2-11798
title: 戰場跳字樣式不變式純邏輯測試（傷害／暴擊／治療／錯開）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T09:00:00+08:00
---

# PROG-2-11798 戰場跳字樣式不變式純邏輯測試

## 依據
- 使用者 12/12 指示：戰場跳字（傷害、暴擊、治療、閃避、被剋、buff）的樣式設定要有測試守住。
- 規格來源：`FloatTextStyle.ts`（doc_ui_0001 §3.2）。

## 範圍
- `tests/FloatTextStyleInvariants.test.ts`：新增純邏輯測試（不依賴 cc 引擎）。
- 只補設定值時才改 `assets/scripts/core/systems/FloatTextStyle.ts`；不改核心數值。
- 不碰 BattleUIBridge.ts、SortieDeploy.ts、GameSession.ts。

## 驗收
- 相關測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `node tools_node/compute-gate.js --profile quick` 通過。

notes: 盤點結果：FloatTextStyle.ts 既有樣式已符合規格（暴擊金大於一般、治療綠、閃避灰、錯開 FloatStaggerTracker、同幀 floatSpreadShift），未改任何數值；新增跨類型不變式測試 6 項。
