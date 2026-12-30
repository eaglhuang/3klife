---
id: PROG-2-12099
title: 美女大會評審資料（beauty-judges）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T17:48:00+08:00
doc_id: doc_task_12099
---

# PROG-2-12099 美女大會評審資料（beauty-judges）

## 範圍
- 新增 `assets/resources/data/beauty-contest-judges.json`（8 位評審，三國名人）與 `.meta`。
- 每位評審含四語系名稱與風格、`favoredActs`（對應 `beauty-contest-acts.json` 的 actKinds）、加分口頭禪 3 句、扣分口頭禪 3 句。
- 只寫資料，不改程式。

## 驗收
- JSON 可 parse，`favoredActs` 皆在 actKinds 內。
- 四語系齊全，文字白話、不低俗，不出現「AI」「系統」。
- CI 全綠後合併。
