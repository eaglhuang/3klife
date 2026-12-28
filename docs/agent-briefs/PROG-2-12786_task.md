---
doc_id: doc_task_12786
id: PROG-2-12786
task_id: PROG-2-12786
title: "v66 畫面整合（三分支合併＋開關對齊）"
priority: P1
phase: M0
created: 2026-12-28
created_by_agent: claude-code-opus-5-6
owner: claude-code-opus-5-6
status: in-progress
started_at: 2026-12-28T19:40:04+08:00
started_by_agent: ClaudeCode_claude-code-opus-5-6
type: implementation
depends: []
notes: "2026-12-28 | 狀態: in-progress | 驗證: pending | 變更: 開卡，分支 feat/v66-integrate-ui 自 origin/pkg/1230-a 131458dc39 切出 | 阻塞: 無"
---
# [PROG-2-12786] v66 畫面整合（三分支合併＋開關對齊）

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12786 |
| 優先級 | P1 |
| 開單時間 | 2026-12-28 |
| 負責 Agent | claude-code-opus-5-6 |
| 狀態 | in-progress |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | PROG-2-12785 不相關，保留不動 |

## 開單原因
v66 畫面需整合三條分支，並讓各功能開關對齊，確保關閉時行為與 pkg/1230-a 一致。

## 範圍
- 合併 `feat/ui-atlas-v66-1230` @ `59f854c707`
- 合併 `feat/v66-intel-granary` @ `43c71525b8`
- 合併 `feat/bighead-straight-v66` 固定 `5c54196409`
- 工作分支：`feat/v66-integrate-ui`（自 origin/pkg/1230-a `131458dc39` 切出）

## 開關規則
- 頂欄糧草可點，需 `V66_TOP_RES_TAP` 與糧倉開關「都開」才生效。

## 如何驗證
1. 全開關關閉時，與 pkg/1230-a 行為相同。
2. 規則指紋 `fcd08088`，版號 50。

## 建議作法
- 逐支合併，每支合併後跑既有檢查，衝突以開關隔離，不改其他卡的邏輯。
- 不 force push；不碰 master、pkg/1230-a。

## 交付物
- 三分支合併後的 feat/v66-integrate-ui
- 開關對齊結果與驗證紀錄

## 備註
- 2026-12-28 | 狀態: in-progress | 驗證: pending | 變更: 開卡 | 阻塞: 無
