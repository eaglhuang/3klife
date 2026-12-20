---
doc_id: doc_task_6397
id: "PROG-2-12514"
task_id: "PROG-2-12514"
title: "入學鈕灰色時顯示原因（enrollBlockReason）"
owner: "claude-code-sonnet-5-5"
priority: "P1"
status: "done"
started_at: "2026-12-20T00:00:00+08:00"
started_by_agent: "claude-code-sonnet-5-5"
type: "implementation"
phase: "M0"
created: "2026-12-19"
created_by_agent: "claude-code-sonnet-5-5"
related_cards: []
depends: []
notes: "2026-12-19 | 狀態: in-progress | 驗證: pending | 變更: task-card-opener 產生骨架 | 阻塞: 無\n2026-12-20 | 狀態: done | PR #5008 | 驗證: unit 17985 passed 0 failed（含 AcademyEnrollRules 邊界）；tsc 0 錯誤 | 變更: enrollBlockReason | 阻塞: 無"
---

# PROG-2-12514 入學鈕灰色時顯示原因（enrollBlockReason）

## 摘要
- AcademyEnrollRules 新增 enrollBlockReason；入學頁 notice 依序顯示未滿15/缺入學令/缺教官原因，不改門檻與存檔

## 驗證條件
- enrollBlockReason 依序回傳未滿15/缺入學令/缺教官/null，入學頁 notice 顯示原因；AcademyEnrollRulesBoundary 測試覆蓋四種情況；minEnrollAge 仍為 15

## 交付物
- assets/scripts/core/systems/nurture/AcademyEnrollRules.ts
- assets/scripts/ui/core/AcademyFlowController.ts
- tests/AcademyEnrollRulesBoundary.test.ts

## 相關聯任務卡
- 無

## 備註
- 2026-12-19 | 狀態: in-progress | 驗證: pending | 變更: task-card-opener 產生骨架 | 阻塞: 無
- 2026-12-20 | 狀態: done | PR #5008 | 測試: unit 17985 passed 0 failed，tsc 0 錯誤
