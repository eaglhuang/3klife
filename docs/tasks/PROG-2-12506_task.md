---
id: PROG-2-12506
title: 結束回合確認提示不逾時；沒派兵時第一次按直接紅字
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-19T00:00:00+08:00
doc_id: pending
---

# PROG-2-12506 結束回合確認提示不逾時；沒派兵時第一次按直接紅字

## 依據
- PM 裁決（12/19）：確認提示不逾時，留到玩家做別的操作才收；沒派兵時第一次點就直接紅字。
- 根因：EndTurnConfirmState 有 6 秒逾時，逾時後第二次點只會重新顯示提示，真窗「等 6 秒再點兩次仍第 1 回合」即此。

## 範圍
- ：移除 6 秒逾時（END_TURN_CONFIRM_TIMEOUT_SEC、isExpired、nowMs）。
- ：移除 update 的逾時收起；施放技能（玩家）時收起提示。
- ：新增 endTurnShouldConfirm（沒有存活我方單位時不要求確認）。
- ：setEndTurnNeedsConfirm 改用 endTurnShouldConfirm。
- 、：改寫逾時測試為不逾時回歸；新增沒派兵不確認回歸。

## 驗收
- BattleOperationGate 與 EndTurnDeployGate 測試通過（11 + 36 項，0 失敗）。
- tsc -p tsconfig.test.json --noEmit 0 錯誤。
- 待真窗驗：部署後等 10 秒再點，第二下應推進；沒派兵第一下直接紅字。

## 備註
- 「玩家做別的操作」沿用既有收起事件（部署、換回合、戰鬥結束、單位死亡相關）並新增施放技能。
- 只改 PROG-2-12506 範圍的檔案；未動 OrientationManager（PR #4988 另案）。
