---
id: "PROG-2-10984"
task_id: "PROG-2-10984"
title: "生活圈新介面版面審查（812x375 與 1920x1080）"
owner: "ClaudeCode_claude-haiku-5-5"
priority: "P1"
status: "done"
type: "audit"
phase: "M0"
created: "2026-12-07"
created_by_agent: "ClaudeCode_claude-haiku-5-5"
started_at: "2026-12-07T00:48:00+08:00"
started_by_agent: ClaudeCode_claude-haiku-5-5
related_cards: []
depends: []
notes: "2026-12-07 | 狀態: done | 驗證: tsc 0 錯、compute-gate quick 4/4、LifeFirstVisitHint 測試 10/10；全量 run-cli 因 heavy.lock 被佔未跑 | 變更: 略過鈕點擊區改為氣泡比例（812x375 高約 48px）、氣泡文字允許兩行換行、新增略過鈕測試 | 阻塞: 市集出售列按鈕約 21px、關閉鈕約 28px 低於 44px，需版面改寫（已列風險）"
---

# PROG-2-10984 生活圈新介面版面審查

## 摘要
- 純程式碼層級審查生活圈新介面在 812x375 與 1920x1080 的錨點／相對比例、i18n 文字溢出風險、點擊區尺寸與徽章遮擋。小問題直接修並加測試，大問題列清單。
