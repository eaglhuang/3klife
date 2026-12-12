---
id: "PROG-2-10986"
task_id: "PROG-2-10986"
title: "i18n 重複鍵掃描與清除（ui.guide.name）"
owner: "ClaudeCode_claude-haiku-5-5"
priority: "P2"
status: "done"
type: "implementation"
phase: "M0"
created: "2026-12-07"
created_by_agent: "ClaudeCode_claude-haiku-5-5"
started_at: "2026-12-07T09:16:00+08:00"
started_by_agent: "ClaudeCode_claude-haiku-5-5"
related_cards: []
depends: []
notes: "2026-12-07 | 狀態: done | 驗證: tsc 0；run-cli 11544 過 16 失敗（皆為稀疏工作樹缺美術 png 與 fetch，非本卡）；compute-gate quick 4/4 | 變更: 清除 ui.guide.name 重複鍵（值相同，保留後者）、新增 check-i18n-duplicate-keys 與測試 | 阻塞: 無"
---

# PROG-2-10986 i18n 重複鍵掃描與清除（ui.guide.name）

## 摘要
- 四語系 `assets/resources/i18n/*.json` 掃描結果：僅 `ui.guide.name` 在每個語系檔各出現兩次，兩次值相同。
- 執行期以 `JSON.parse` 後的值為準（後者覆蓋前者），故刪除前者不改變玩家看到的文字。
- 新增檢查腳本，之後出現重複鍵即失敗。

## 驗證條件
- 四語系 JSON 無重複鍵。
- 重複鍵檢查腳本對重複鍵會失敗。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
