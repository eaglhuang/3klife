---
id: PROG-2-11892
title: 敵方回合 1.5 倍加速小字標示（敵軍行動中提示列）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:20:00+08:00
doc_id: doc_task_11892
---

# PROG-2-11892 敵方回合加速小字

## 問題
12/08 稽核：敵方回合以 1.5 倍播放但畫面無標示，玩家不知為何變快。

## 做法
- EnemyThinkingView 新增 `enemyThinkingSpeedNote`／`enemyThinkingLine`（純函式，倍率大於 1 才標示，一位小數）。
- EnemyThinkingComposite 提示列句尾加 `ENEMY_TURN_PLAYBACK_SCALE` 的加速標示。
- 測試：tests/EnemyThinkingView.test.ts 三條新斷言。

## notes
- 原工作樹 enemy-turn-speed-1212 index 損壞，改動備份後移到 enemy-turn-speed2-1212 重做。
