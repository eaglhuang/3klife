---
id: PROG-2-10961
title: 整合分支 int-1207 第四輪併入、推送與生活圖鑑首訪提示接線
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:40:00+08:00
---

# PROG-2-10961 int-1207 第四輪整合

## 範圍
- 將 8 支分支（badge-wire、listing-board-ui、listing-board-fix、city-goods-fill、skill-jade-paper、economy-e2e、save-guard、first-visit-hint）merge 進 `claude-haiku/int-1207`（merge，不 rebase，不 force push）。
- `LifeFirstVisitHintView` 的四語系 JSON 併入實際 i18n 載入位置；於生活圈進入時呼叫（最小掛點）。
- 驗證：tsc 0 錯、compute-gate quick、run-cli。
