---
id: PROG-2-12268
title: 修正結業稱號沒寫進名冊武將（GameSession.graduateFromAcademy）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-13T16:00:00+08:00
doc_id: pending
---

# PROG-2-12268 結業稱號寫進名冊

## 問題
3 代傳承模擬（240 位結業者）發現：settleAcademyGraduation 會算出結業稱號，但 GameSession.graduateFromAcademy 的 stamped 以 applied.general 為底，沒補 academyGraduationTitleId，名冊武將永遠沒有稱號，傳承頁（LineageAcademyBridge 讀 parent.academyGraduationTitleId）也就讀不到。

## 修正
stamped 補 `academyGraduationTitleId: settled.graduationTitleId`（沒走結算的舊路徑不加）。接線測試補一條。
