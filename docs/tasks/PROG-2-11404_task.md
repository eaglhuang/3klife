---
task_id: PROG-2-11404
status: in-progress
started_by_agent: ClaudeCode_claude-haiku-5-5
---

# [PROG-2-11404] 諸侯口頭禪純邏輯 pickLordLine

## 範圍
- `pickLordLine(lordId, kind, lookup, seed)`：依諸侯與情境取 opening 句，seed 輪替，接受國 id 或君主 id，缺鍵回 null。
- 測試：同 seed 固定、國／君主 id 一致、seed 輪替、負 seed、缺鍵。

## 未完成（畫面）
- 面板文字列需套在 #3521（feat/world-stage-lord-interaction，未合併）的 LordInteractionPanel 上。
- 天下大勢事件標題旁：master 目前沒有事件標題的畫面消費端，需先決定掛在哪個畫面。

## notes
- 2026-12-09 | 狀態: in-progress | 驗證: LordVisitLines 測試 8/8 | 變更: LordVisitLines.ts、測試 | 阻塞: 畫面待 #3521 合併後接上。
