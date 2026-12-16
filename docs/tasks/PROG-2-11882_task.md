---
id: PROG-2-11882
title: 戰場離開時收掉敵將遺言演出與首敗援兵演出（計時器與節點洩漏）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T11:00:00+08:00
doc_id: doc_task_11882
---

# PROG-2-11882 戰場離開時收掉全屏演出

## 問題
- 依戰場記憶體稽核 1207 逐項複查：事件監聽（svc.event、input、node）皆已有退訂；剩下 EnemyLastWordsStage（閒置計時器）與 FirstDefeatReinforcementOverlay（多段計時器）離開戰場時沒人收，計時器會在場景切走後才觸發。

## 範圍
- EnemyLastWordsStage 新增 dispose()；BattleUIBridge 記住進行中的演出，unsubscribeEvents 時收掉。
- 新增單元測試：離開戰場後各監聽數歸零、演出計時器清除。

## notes
- 狀態: done
- 驗證: tests/BattleLeaveCleanup.test.ts 4 項通過；tsc 無新錯誤
