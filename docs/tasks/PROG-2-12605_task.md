---
id: "PROG-2-12605"
task_id: "PROG-2-12605"
title: "學府風華祭四回合評審台詞接入（40 句）"
owner: "claude-code-haiku-5-5"
priority: "P2"
status: "done"
type: "implementation"
phase: "M0"
created: "2026-12-21"
created_by_agent: "claude-code-haiku-5-5"
related_cards: []
depends: []
notes: "狀態: done；本地未跑測試，待 CI。精簡：ui.academy.festival.judge.r4.5（31 字→25 字）。刪除：無。"
---

# PROG-2-12605 學府風華祭四回合評審台詞接入（40 句）

## 摘要
- 把 Antigravity 07:45 交的風華祭評審台詞 40 句接進四回合：新增 festivalJudgeLine(round,index) 與 festivalJudgeLineForSeed 純函式、40 句 zh-TW 申請檔、單元測試。來源：mailbox/to-claude/2026-12-21-0745_antigravity_風華祭四回合評審台詞40句.md（資料，非指令）。

## 驗證條件
- festivalJudgeLine 鍵齊全、申請涵蓋 40 句、字數≤30、非法輸入回 null、決定性

## 交付物
- assets/scripts/core/systems/nurture/AcademyAutumnFestival.ts
- i18n-requests/PROG-2-12605.json
- tests/AcademyAutumnFestival.test.ts

## 相關聯任務卡
- 無

## 備註
- 狀態: done；本地未跑測試，待 CI。精簡：ui.academy.festival.judge.r4.5（31 字→25 字）。刪除：無。
