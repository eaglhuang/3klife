---
doc_id: doc_task_6429
id: PROG-2-12572
task_id: PROG-2-12572
title: "學府課程卡顯示下回合精力→失敗率"
priority: P2
phase: M0
created: 2026-12-20
created_by_agent: claude-code-haiku-5-5
owner: claude-code-haiku-5-5
status: open
type: implementation
depends:
  - PROG-2-12570
notes: "2026-12-20 | 狀態: open | 驗證: pending | 變更: 開卡（學府對齊賽馬娘） | 阻塞: 等待 PROG-2-12570 合併"
---
# [PROG-2-12572] 學府課程卡顯示下回合精力→失敗率

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12572 |
| 優先級 | P2 |
| 開單時間 | 2026-12-20 |
| 負責 Agent | claude-code-haiku-5-5 |
| 狀態 | open |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | [PROG-2-12570](PROG-2-12570.md)、[PROG-2-12571](PROG-2-12571.md) |

## 開單原因
課程卡上顯示訓練後下回合預估精力，以及對應失敗率，讓玩家在選課前看到風險。依賴 PROG-2-12570 提供連續失敗率曲線。

## 完整描述
- assets/scripts/ui/core/AcademyStageView.ts

## 如何驗證
1. 課程卡顯示下回合精力與失敗率，數值與引擎預估一致

## 建議作法
- 待補：依任務類型補上最小可執行步驟。

## 相關聯任務卡
- [PROG-2-12570](PROG-2-12570.md)
- [PROG-2-12571](PROG-2-12571.md)

## 交付物
- assets/scripts/ui/core/AcademyStageView.ts

## 備註
- 2026-12-20 | 狀態: open | 驗證: pending | 變更: 開卡（學府對齊賽馬娘） | 阻塞: 等待 PROG-2-12570 合併
