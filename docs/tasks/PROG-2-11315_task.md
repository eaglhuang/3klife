---
id: PROG-2-11315
title: 812x375 首戰教學卡高隨文字、軍師摘要標題不溢出（en/ja）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T12:00:00+08:00
---

# PROG-2-11315 教學卡與軍師摘要標題溢出修正

## 依據
- 1208 夜間溢出風險盤點（overflow-risk.md）：
  - `battle.guide.step.deploy` en 約 330 字，固定卡高 124／154／214 放不下，文字長出卡外。
  - `battle.hud.strategist_summary` 標題寬 148、不換行，en/ja 在 812x375 有溢出風險。

## 範圍
- `assets/scripts/ui/core/BattleCoachPlacement.ts`：新增文字估高（`coachTextLineCount`、`fitCoachCardsToText`、`fitCoachPlacementToText`），卡高至少放得下全文，上限為畫面可用高度。
- `assets/scripts/ui/components/BattleScenePanel.ts`：擺放前依當前文字套用估高；教學正文 Label 設 SHRINK 收尾。
- `assets/resources/ui-spec/skins/battle-hud-default.json`：`hud.label.summaryTitle` 加 `overflow: SHRINK`。
- `tests/BattleCoach.test.ts`：卡高隨文字的單元測試。
- 不改戰鬥核心規則、不改數值、不改 i18n 文字。

## 驗收
- 長文字（en 330 字）在 812x375 下卡高加高，且不超過 375 - 2×margin。
- 短文字維持設計卡高，1920x1080 版面不變。
- tests tsc 0 錯、`npm run test:unit` 通過、compute-gate standard 通過。
- 未建置、未實跑；812x375 實機視覺待後續驗收。

## notes
- 2026-12-09 | in-progress | 開卡並鎖定；先改檔後補鎖（順序違規，已記錄）。
- 2026-12-09 | done | tests tsc 0 錯；npm run test:unit exit 0；compute-gate standard 15/15 通過。未建置、未實跑 812x375，視覺待驗。
