---
id: PROG-2-12025
title: 戰場長按戰法說明補消耗、冷卻、命中範圍形狀、目標陣營
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
doc_id: pending
---

# PROG-2-12025 戰場長按戰法說明補四項資訊

## 範圍
- `assets/scripts/core/systems/TacticTooltipInfo.ts`：從戰法庫資料組出消耗、冷卻、命中範圍形狀、目標陣營四列（不寫死數值）。
- `BattleController.getTacticTooltipSource`、`BattleUIBridge._showTacticTooltip`：長按戰法鈕時以提示顯示。
- 四語系 `ui.battle.tactic_tip.*`，ja 為日文。
- `tests/TacticTooltipInfo.test.ts`。

## 驗收
- 單元測試、tsc 0 錯、compute-gate quick 通過；不改任何數值或規則。

## notes
- 長按原本只顯示傷害預覽，沒有文字說明；戰法庫沒有精力欄位，消耗顯示計謀點（同施放扣點來源）。
