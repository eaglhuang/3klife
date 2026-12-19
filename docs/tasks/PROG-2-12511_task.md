---
id: PROG-2-12511
title: 戰場單格移動節奏 1.2 → 0.7 秒（表現層）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-20T00:00:00+08:00
doc_id: pending
---

# PROG-2-12511 戰場單格移動節奏 1.2 → 0.7 秒

## 依據
- PM 指示（12/20）：單格移動目前 1.2 秒/格，評估加快到 0.6–0.8 秒，取中 0.7 秒。

## 評估（各速度的合併滑行總長，合併上限 3 格、追加 0.15 秒/格）
| 單格基準 | 1 格 | 2 格 | 3 格以上 | 是否超過 movementIdleMaxWaitMs 2500ms |
|---|---|---|---|---|
| 1.2（舊） | 1.20 | 1.35 | 1.50 | 否 |
| 0.8 | 0.80 | 0.95 | 1.10 | 否 |
| 0.7（採用） | 0.70 | 0.85 | 1.00 | 否 |
| 0.6 | 0.60 | 0.75 | 0.90 | 否 |

- 只改表現層的一個常數 `BATTLE_VISUAL_TIMING.moveAdvanceSec`，核心規則與追加秒數不動。
- 敵方回合排隊預算 `EnemyTurnDrainBudget` 讀同一常數，敵方走位節奏會同步變快。
- 基於 PR #4986 的分支（已含 1.2 → 追加 0.15 的第一步）再加一層。

## 範圍
- `assets/scripts/battle/views/BattlePresentationTiming.ts`：moveAdvanceSec 1.2 → 0.7。

## 驗收
- DeployedUnitPresentation 與 EnemyTurnDrainBudget 測試 0 失敗（測試以常數運算，不寫死數字）。
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯誤。
- 待真窗：PM 看 0.7 秒的節奏是否可讀；若要改，只動該常數。

## 備註
- 未做：追加秒數（0.15）是否要跟著調，PM 未指示，維持不動。
