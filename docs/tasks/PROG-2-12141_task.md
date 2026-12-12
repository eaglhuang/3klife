---
id: PROG-2-12141
title: 學府圖鑑登記進共用 COL 框架（結業評級／出身／事件／傳承因子）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-12T19:50:00+08:00
doc_id: doc_task_12141
---

# PROG-2-12141 學府圖鑑登記 COL

## 做法
- `academy-collection-catalog.json` 定義四類分類與解鎖條件；`AcademyCollectionCatalog.ts` 純邏輯建分類、算解鎖寫入（交給 collection.unlock）。
- 四語文案在 i18n/parts/ACADCOL.*；不接畫面、不碰 AcademyFlow 三檔與 LobbyScene。

## notes
- 測試：tests/AcademyCollectionCatalog.test.ts。
