---
id: PROG-2-12228
title: 學府近期功能補測試缺口（敏學、傳承提示、師承行、QA 存檔槽）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-13T14:00:00+08:00
doc_id: pending
---

# PROG-2-12228 補測試缺口

只補測試，不改程式。敏學（價格、失敗不記點、升級與換季、畫面 payload）、傳承提示（順序無關、額外奧義、存檔往返）、師承行（未知 grade、查不到名字、缺譯）、QA 存檔槽（網址格式、轉發、init 只清主存檔）。
師承資料表（general-mentors）既有測試已涵蓋欄位、重複、i18n 鍵，不重複補。QaSaveEntry 依賴 cc/env，不做單元測試。
