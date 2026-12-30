---
id: PROG-2-12059
title: 小兵倒地淡出補測試（master 已有 deathFx 淡出）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T16:40:00+08:00
doc_id: doc_task_12059
---

# PROG-2-12059 小兵倒地淡出補測試

## 範圍
- `tests/BattleJuice.test.ts`：新增「小兵倒地淡出」測試（預設開啟、淡出秒數下限、可關閉、總時長不超過舊版 1.8 秒）。
- 不改任何遊戲程式：master 已有 `UnitRenderer.playDeath` → `SpineGeneralOverlay.fadeOutAndRemove`（deathFx，hold 0.9s＋fade 0.55s）。

## notes
- 狀態: 只補測試，本機 BattleJuice 套件 40 項全過。
- 建議（未做）: 目前淡出 0.55 秒且未判斷減少動態，與任務要求的 0.3 秒／減少動態直接移除不同。
