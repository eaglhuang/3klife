---
id: PROG-2-12623
task_id: PROG-2-12623
title: "生活圈結親生子畫面接線（草稿，待使用者審）"
priority: P1
phase: M0
created: 2026-12-22
created_by_agent: ClaudeCode_claude-sonnet-5
owner: ClaudeCode_claude-sonnet-5
status: in-progress
started_at: 2026-12-22T10:56:03+08:00
started_by_agent: ClaudeCode_claude-sonnet-5
type: implementation
depends:
  - PROG-2-12616
notes: "2026-12-22 | 狀態: in-progress | 驗證: tsc 0 錯；LifeBondsUi 5 項單測過 | 變更: 新增 LifeBondsUiModel／LifeBondsPanel／LifeBondsStreetLink／LineageDojoCandidates，StreetQHeadProto、LineagePagesView 小接線 | 阻塞: 草稿 PR 待使用者審，勿標 done"
---
# [PROG-2-12623] 生活圈結親生子畫面接線（草稿，待使用者審）

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12623 |
| 優先級 | P1 |
| 開單時間 | 2026-12-22 |
| 負責 Agent | ClaudeCode_claude-sonnet-5 |
| 狀態 | in-progress |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | — |

## 開單原因
接 PROG-2-12616：街上知己／結親小面板、頭上標記、季節推進生子泡泡、道場候補名單唯讀。條件讀 life-bonds.json，不新增存檔欄位。

## 完整描述
- assets/scripts/ui/life/LifeBondsUiModel.ts
- tests/LifeBondsUi.test.ts

## 如何驗證
1. 符合條件可觸發知己／結親
1. 已結親知己頭上有標記
1. 季節推進生子出泡泡
1. 道場顯示候補名單唯讀
1. tsc 0 錯

## 建議作法
- 待補：依任務類型補上最小可執行步驟。

## 相關聯任務卡
- 無

## 交付物
- assets/scripts/ui/life/LifeBondsUiModel.ts
- tests/LifeBondsUi.test.ts

## 備註
- 2026-12-22 | 狀態: in-progress | 驗證: pending | 變更: task-card-opener 產生骨架 | 阻塞: 無
