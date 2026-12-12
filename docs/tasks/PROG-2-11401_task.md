---
id: PROG-2-11401
title: 場內再戰重置補齊 _deployNextTurnHintShown／_freeRetryActive／_resultBeatTimer（接續 PROG-2-11318，PR #3592）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T12:00:00+08:00
doc_id: pending
---

# PROG-2-11401 場內再戰重置補齊 BattleUIBridge 殘留旗標

## 依據
- PR #3592（分支 `rematch-state-reset`，PROG-2-11318）獨立實跑發現：`BattleUIBridge.resetForRematch()` 未清 `_deployNextTurnHintShown`、`_freeRetryActive`、`_resultBeatTimer`，再戰後仍為注入的 true／殘留計時器。

## 範圍
- `assets/scripts/battle/views/BattleUIBridge.ts`：`resetForRematch()` 補上三個重置；`_resultBeatTimer` 先 `clearTimeout` 再設為 `null`。
- `tests/RematchStateReset.test.ts`：既有再戰重置測試補三個斷言。

## 不做
- 不改 `restartBattle` 順序、不改其他重置項目、不改戰鬥數值與存檔格式。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `npm run test:unit` 通過；`compute-gate --profile standard` 通過。

## 待裁定
- 無。
