---
id: PROG-2-12269
title: 傳承到的因子寫回子嗣（第 3 代才接得下去）＋3 代傳承模擬
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-13T16:30:00+08:00
doc_id: pending
notes: "2026-12-13 #4476 已合併（00:25）。3 代傳承模擬找出 mergeInheritedFactors 缺口：傳到的因子只放在 factors.inherited，沒寫進子嗣 academyGraduationFactors，第 3 代加成不會觸發。修法已併入 settle 與 GameSession stamped。模擬報告見 side-session-notes academy-lineage-3gen-sim-1213.md。"
---

# PROG-2-12269 傳承因子寫回子嗣

## 問題
3 代傳承模擬（80 組種子 × 3 代）：inheritAcademyFactors 的結果只放在 factors.inherited 給畫面看，沒寫進子嗣的 academyGraduationFactors，名冊武將身上沒有傳到的因子（11 次世代表有、本人沒有）。下一代的來源只讀本人因子，因此世代永遠停在第 2 代，第 3 代加成不會觸發。

## 修正
- 新增 `mergeInheritedFactors`（同鍵升星、新鍵加後面、不降星、不改輸入）；settle 把傳到的因子併進 general；GameSession stamped 補帶 academyGraduationFactors。
- 新增 3 代傳承模擬 `tests/AcademyLineageSim.ts`（走真實 GameSession.graduateFromAcademy）與回歸測試；AcademyPlaySim.runOne 加選填 keepSnapshot。
