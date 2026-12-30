---
id: PROG-2-12113
title: 戰功第二目標軸（卡 A）：主將平安、結算多一列
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T16:00:00+08:00
doc_id: pending
---

# PROG-2-12113 戰功第二目標軸（卡 A）

## 範圍
- `battle-feats.json` 新增群組 feat-aim、項目 noGeneralLost（規則 winNoGeneralDown）；silver 0、bundleId 空，不發賞。
- `BattleFeats.ts`：規則、failedNow、achieved 狀態；`BattleFeatsDirector.ts`：主將陣亡接線、戰中 ✘、結算「第二目標：達成／未達成」列。
- 四語 i18n、`tests/BattleFeats.test.ts`。不改勝負與戰場核心規則。

## 待使用者裁決
- 獎勵數值（`battle-feats.json` 的 noGeneralLost.silver／bundleId）。
- 失敗是否算輸（目前不影響勝負，`BattleFeats.settleFeats`）。

## 驗收
- tsc 0 錯；BattleFeats 測試通過；compute-gate quick 通過。
