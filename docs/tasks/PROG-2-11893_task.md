---
id: PROG-2-11893
title: 戰法選目標時棋盤高亮實際命中範圍（預覽走 selectPreviewCells）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T11:35:00+08:00
---

# PROG-2-11893 戰法選目標預覽顯示實際命中格

戰場專家驗收範圍：玩家選戰法目標時，高亮實際命中範圍，不是全敵或整盤。只改預覽，不改傷害、範圍定義、判定。

## 範圍
- BattleSkillTargetSelector.selectPreviewCells：依 request 的游標格算命中格（單體、直線、扇形、九宮格含空格、全體）。
- BattleController 新增唯讀 buildSkillPreviewRequest／getSkillPreviewContext。
- BattleSkillTargetingFlow：游標移動即時更新高亮與命中單位標記。
- BattleUIBridge：轉送滑鼠／觸控移動。
- 單元測試：四種範圍格數、selectPreviewCells 被呼叫。

## notes
- 狀態: done。tsc 0 錯、全量 unit 15782 通過。需截圖：瞄準戰法時游標移到敵軍（單體、直線、扇形）與九宮格範圍戰法（含空格命中圈）的棋盤高亮與頭頂受影響標記；手機觸控移動未實機驗。cc.mock.ts 補 MOUSE_MOVE/TOUCH_MOVE 常數。
