---
doc_id: doc_task_6428
id: PROG-2-12571
task_id: PROG-2-12571
title: "學府訓練飄字「預估→實際」＋學府專屬音效 6 個"
priority: P2
phase: M0
created: 2026-12-20
created_by_agent: claude-code-haiku-5-5
owner: claude-code-haiku-5-5
status: open
type: implementation
depends: []
notes: "2026-12-20 | 狀態: open | 驗證: pending | 變更: 開卡（學府對齊賽馬娘） | 阻塞: 無；音效資料檔位置待實作時確認"
---
# [PROG-2-12571] 學府訓練飄字「預估→實際」＋學府專屬音效 6 個

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12571 |
| 優先級 | P2 |
| 開單時間 | 2026-12-20 |
| 負責 Agent | claude-code-haiku-5-5 |
| 狀態 | open |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | [PROG-2-12570](PROG-2-12570.md)、[PROG-2-12572](PROG-2-12572.md) |

## 開單原因
學府訓練飄字目前只顯示單一數值。改為顯示「預估→實際」（使用 previewAcademyTrain 的預估與實際結果），並接上學府專屬 6 個音效（音效資料檔登記）。範圍限表現層，不動數值規則。

## 完整描述
- assets/scripts/ui/core/AcademyTrainFxLayer.ts

## 如何驗證
1. 訓練後飄字顯示預估→實際，失敗時顯示零增益

## 建議作法
- 待補：依任務類型補上最小可執行步驟。

## 相關聯任務卡
- [PROG-2-12570](PROG-2-12570.md)
- [PROG-2-12572](PROG-2-12572.md)

## 交付物
- assets/scripts/ui/core/AcademyTrainFxLayer.ts

## 備註
- 2026-12-20 | 狀態: open | 驗證: pending | 變更: 開卡（學府對齊賽馬娘） | 阻塞: 無；音效資料檔位置待實作時確認
