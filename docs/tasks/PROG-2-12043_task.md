---
id: PROG-2-12043
title: 名駒補到十二匹（horses2，只改資料與 i18n）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T16:20:00+08:00
doc_id: doc_task_12043
---

# PROG-2-12043 名駒補到十二匹

## 範圍
- `assets/resources/data/riding/famous-horses.json`：新增照夜玉獅子、烏騅、紫燕、大宛汗血、浮雲、踏雪共 6 匹（合計 12），每匹 3 步事件（scout／trial／capture），捕獲難度以 `event.capture.chance` 表示。
- `assets/resources/data/riding-tiers.json`：`famousMounts` 同步新增 6 筆，維持與 famous-horses.json 的 id 完全一致。
- `assets/resources/i18n/parts/HORSE.{zh-TW,zh-CN,en,ja}.json`：補 name 與 step1–3 四語系。
- `tests/FamousHorseEvents.test.ts`：六匹斷言改為十二匹（配合資料筆數）。

## notes
- 狀態: 資料與 i18n 已補，待 CI。
- 驗證: 交給 GitHub CI，本機未跑測試。
