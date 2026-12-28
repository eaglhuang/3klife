---
doc_id: doc_task_7558
id: PROG-2-12794
task_id: PROG-2-12794
title: "戰場批次開關：狀態圓盤圖集戰前預熱（STATUS_DISC_PREWARM）；腳圈合批判定"
priority: P2
phase: M0
created: 2026-12-29
created_by_agent: ClaudeCode_sonnet-5.6
owner: ClaudeCode_sonnet-5.6
status: done
started_at: 2026-12-29T00:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
type: perf
depends: []
notes: "2026-12-29 | 狀態: done | 驗證: 單支 StatusDiscPrewarm 4/4 通過（rt.sh）；未跑 tsc／建置／整套 | 變更: 件 1 圓盤預熱（開關 STATUS_DISC_PREWARM 預設 false）提交 2b288a6e1e；件 2 腳圈讀碼判定已合批，未量測，不做 | 阻塞: none"
---
# [PROG-2-12794] 戰場批次開關：狀態圓盤圖集戰前預熱；腳圈合批判定

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12794 |
| 優先級 | P2 |
| 開單時間 | 2026-12-29 |
| 負責 Agent | ClaudeCode_sonnet-5.6 |
| 狀態 | done |
| 完成度 | 100%（件 1 完成；件 2 判定不做） |
| 完成時間 | 2026-12-29 |
| 關聯卡號 | 12793（同伴，繪製次數量測） |

## 開單原因
v66 繪製次數優化：狀態圓盤圖集開戰前才載入，開場前幾格仍畫 Graphics 退路；腳圈是否已合批需讀碼確認。

## 完整描述
- 件 1：狀態圓盤圖集戰前預熱
  - `UnitStatusIconBar.ts` 新增 `STATUS_DISC_PREWARM = false`。
  - `UnitRenderer.prewarmTroopSpines` 在開關開時併入 `loadBadgeAtlasFrames()`；開關關時不載，行為與改前相同。
  - 提交：`2b288a6e1e`（分支 `feat/v66-batch-switches`）。
- 件 2：腳圈合批
  - 讀碼結果：`UnitRenderer.getFactionRingMaterial` 每陣營共用 1 材質，`USE_INSTANCING` 已定義；`ringMesh` 共用；每單位只是同 mesh、同材質的節點。判定為已合批。
  - 未量測（未開 Profiler），依派工單「已合批就回報不做」，本卡不改程式。
  - 未建 `STATUS_RING_GROUP` 開關。

## 如何驗證
1. 件 1：`timeout 110 bash rt.sh StatusDiscPrewarm`，4/4 通過。
2. 件 2：無程式改動，無測試。
3. 未跑 `tsc`、建置、整套測試。

## 測試數字
- `StatusDiscPrewarm`：4/4 通過，0 失敗。

## 備註
- 工作樹 `C:/Users/User/3KLife-wt-batch`，分支 `feat/v66-batch-switches`。
- 新測試檔 `tests/StatusDiscPrewarm.test.ts` 已補入 scope lock。
