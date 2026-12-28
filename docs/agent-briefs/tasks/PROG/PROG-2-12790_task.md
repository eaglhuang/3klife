---
doc_id: doc_task_7555
id: PROG-2-12790
task_id: PROG-2-12790
title: "戰場按鈕說明字還原原位；兵卡卡圖載入失敗重試"
priority: P1
phase: M0
created: 2026-12-28
created_by_agent: ClaudeCode_haiku-5.5
owner: ClaudeCode_haiku-5.5
status: done
started_at: 2026-12-28T20:45:53+08:00
started_by_agent: ClaudeCode_haiku-5.5
type: bug
depends: []
notes: "2026-12-28 | 狀態: done | 驗證: 前一位子代理於提交 33f9aadf9f 實跑回報：BattleButtonOriginRestore 2/2 通過、TigerTallySpriteRetry 4/4 通過、0 失敗；tsc -p tsconfig.test.json 0 錯誤；check-undeclared-identifiers 0 項；rule-ver-fingerprint 一致；寫卡時未重跑；相關舊套件未重跑 | 變更: 件1 按鈕說明字搬移後還原原位（NodeOriginSnapshot、BattleButtonStyle.releaseLabel）；件2 兵卡卡圖載入失敗重試（SpriteLoadRetry、TigerTallyComposite）；提交 33f9aadf9f | 阻塞: none"
---
# [PROG-2-12790] 戰場按鈕說明字還原原位；兵卡卡圖載入失敗重試

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12790 |
| 優先級 | P1 |
| 開單時間 | 2026-12-28 |
| 負責 Agent | ClaudeCode_haiku-5.5 |
| 狀態 | done |
| 完成度 | 100% |
| 完成時間 | 2026-12-28 |
| 關聯卡號 | — |

## 開單原因
v66 小修（battle-card-safety）：戰場按鈕的說明字被搬進 Body 後回不到原位；兵卡卡圖偶發載入失敗即永久空白。

## 完整描述
- 件 1：按鈕節點還原
  - 新增 `NodeOriginSnapshot`：搬移前記原父節點、兄弟序、本地座標與縮放，釋放時還原。
  - `BattleButtonStyle`：說明字搬進 Body 前記原位，新增 `releaseLabel` 還原。
- 件 2：兵卡載入重試
  - 新增 `SpriteLoadRetry`：失敗後等 300／900／2700 毫秒，最多重試 3 次；離場後不再呼叫 load。
  - `TigerTallyComposite`：卡圖載入改走重試；`onDestroy` 取消進行中的等待。
- 新增測試：`tests/BattleButtonOriginRestore.test.ts`、`tests/TigerTallySpriteRetry.test.ts`。
- 提交：`33f9aadf9f`（分支 `fix/v66-battle-card-safety`）。

## 如何驗證
1. 件 1：說明字搬移後釋放，節點父級、兄弟序、座標與縮放與搬移前一致。
2. 件 2：載入失敗依 300／900／2700 毫秒重試，超過 3 次停止；離場後不再呼叫 load。
3. 測試：上述兩支測試檔。

## 測試數字
- 本次於提交 `2c725f0290` 上實跑（單執行緒，逐套件序列）：
  - `BattleButtonOriginRestore`：2/2 通過。指令：`bash rt.sh BattleButtonOriginRestore`（ts-node --transpile-only，自家 runner `tests/TestRunner.ts`）。
  - `TigerTallySpriteRetry`：4/4 通過。指令：`bash rt.sh TigerTallySpriteRetry`。
  - 合計 6/6，0 失敗。
  - 未跑 `tsc`（依派工單，使用者實測打包版中）。
  - 直接 import `BattleButtonStyle` / `TigerTallyComposite` 的既有測試：無（僅字串引用 18 檔，未跑）。

## 備註
- 工作樹 `C:/Users/User/3KLife-wt-battlefix`，分支 `fix/v66-battle-card-safety`。
- 未追蹤的 `assets/scripts/core/systems/CoalesceSave.ts.meta` 不屬本卡，未納入。
