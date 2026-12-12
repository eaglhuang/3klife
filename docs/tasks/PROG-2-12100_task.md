---
id: "PROG-2-12100"
task_id: "PROG-2-12100"
title: "結義稱號資料檔（sworn-titles）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "done"
type: "data"
phase: "M0"
created: "2026-12-12"
created_by_agent: "ClaudeCode_claude-opus-5-5"
doc_id: ""
started_at: "2026-12-12T18:00:00+08:00"
started_by_agent: ClaudeCode_claude-opus-5-5
related_cards: ["PROG-2-12041"]
depends: []
notes: "2026-12-12 | 狀態: done | 驗證: 五份 JSON parse 通過；40 個稱號（二人 10、三人 10、名將 20）× 三鍵全在四語系 SWORN parts 內 | 變更: 新增 relationship/sworn-titles.json（＋.meta）、四語系 SWORN.TITLE.* 120 鍵 | 阻塞: 無"
---

# PROG-2-12100 結義稱號資料檔（sworn-titles）

## 摘要
- 結拜後記錄結義稱號。新增 `assets/resources/data/relationship/sworn-titles.json`：二人結拜 10 個、三人結拜 10 個、與有名武將結拜專屬 20 個（例：與關羽結拜得「義薄雲天之友」）。
- 每個稱號含取得條件（condition）與一句白話說明（desc），文字鍵放在四語系 `assets/resources/i18n/parts/SWORN.*.json` 的 `SWORN.TITLE.*` 段。
- 只寫資料，不改程式。

## 驗證條件
- 資料檔與四語系 SWORN parts 皆可 parse。
- 資料檔引用的每個 i18n 鍵（name／condition／desc）在四語系都存在。
- 文案不出現「AI」「系統」。
- 補 `.meta`。CI 綠後合併。
