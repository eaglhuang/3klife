---
id: "PROG-2-12041"
task_id: "PROG-2-12041"
title: "結拜誓詞與結拜後台詞資料檔（sworn-lines）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "done"
type: "data"
phase: "M0"
created: "2026-12-12"
created_by_agent: "ClaudeCode_claude-opus-5-5"
doc_id: ""
started_at: "2026-12-12T12:00:00+08:00"
started_by_agent: ClaudeCode_claude-opus-5-5
related_cards: []
depends: []
notes: "2026-12-12 | 狀態: done | 驗證: JSON parse 與 SWORN 四語系 42 鍵齊全檢查通過 | 變更: 新增 relationship/sworn-ceremony-lines.json（誓詞 10 組、性格兩兩 6 組）與四語系 SWORN parts 鍵 | 阻塞: 無"
---

# PROG-2-12041 結拜誓詞與結拜後台詞資料檔（sworn-lines）

## 摘要
- 結拜演出目前只有焚香三行固定文字。新增資料檔 `assets/resources/data/relationship/sworn-ceremony-lines.json`：通用誓詞 10 組（每組三行，輕鬆版、不照抄桃園原文）、依性格兩兩組合（Loyal／Brave／Wise／Playful，共 6 組）各 2 句結拜後感想。文字走 SWORN i18n 四語系。
- 只寫資料，不改程式。

## 驗證條件
- 資料檔 JSON 可 parse，誓詞 10 組各 3 行，性格組合 6 組各 2 句。
- 資料檔引用的每個 i18n 鍵，在 zh-TW／zh-CN／en／ja 四個 `assets/resources/i18n/parts/SWORN.*.json` 都存在。
- CI 綠後合併。
