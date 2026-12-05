---
id: PROG-2-10669
title: 敵方三星名將天生虎符與招降移交
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-03T15:29:06+08:00
doc_id: pending
---

# PROG-2-10669 敵方三星名將天生虎符與招降移交

## 依據
- 兵種（虎符）系統 shard-a 規則 7（敵方三星以上武將天生裝備對應虎符）、規則 8（招降後移交，每將限一個）。

## 範圍
- `assets/resources/data/enemy-native-tallies.json`：對照表與開關（minStar=3）。
- `assets/scripts/core/systems/EnemyNativeTally.ts`：查表純函式。
- `assets/scripts/battle/controllers/BattleController.ts`：敵將天生虎符綁到該兵種第一隊。
- `assets/scripts/core/managers/GameSession.ts`、`PrisonerOfWar.ts`：招降成功移交，玩家已持有同張不重複。
- `tests/EnemyNativeTally.test.ts`、`tests/run-cli.ts`：單元與戰場流程測試。

## 驗收
- 單元測試通過；tsc 0 錯；compute-gate standard 通過。
- 截圖（呂布帶無雙符）：待建置鎖釋放後補。

## 待裁定
- 星級採 rarityTier（legendary=3★，保守）。
- 天生兵種排到 AI 虎符兵種列表最前。

## notes
2026-12-03 | done | 單元 11602 pass | 新增 enemy-native-tally 相關檔與 .meta | 無
