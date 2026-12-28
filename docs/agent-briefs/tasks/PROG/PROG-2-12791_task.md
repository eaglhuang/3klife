---
doc_id: doc_task_7556
id: PROG-2-12791
task_id: PROG-2-12791
title: "直屏大頭版：戰場靜態單位大頭渲染器（BigHeadUnitRenderer）"
priority: P1
phase: M0
created: 2026-12-28
created_by_agent: ClaudeCode_sonnet-5.6
owner: ClaudeCode_sonnet-5.6
status: in-progress
started_at: 2026-12-28T00:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
type: implementation
depends: []
notes: "2026-12-28 | 狀態: in-progress | 驗證: BigHeadUnitRenderer 10/10、BigHeadMotion 14/14、BigHeadViewMode 14/14、BigHeadTroopArt 6/6、BigHeadZoomSwitch 14/14、BattleEarlySettle 5/5（單支、單執行緒；未跑 tsc／Cocos） | 變更: BigHeadUnitRenderer 新增 strike 前進撞擊退回與受擊閃動、setScheduler、settleStrikes；兵種大頭走 bigHeadTroopArtPath；BattleUIBridge 新增 bigHeadStrike 可選 ctx 欄位，於單位受傷視覺任務呼叫（struck＝扣血＞0）；BattleScene 注入排程與 ctx；新增 BigHeadTroopArt／BigHeadZoomSwitch 及其 .meta | 未驗證: Cocos 實機演出、兵種圖資源是否齊全、斜角模式不變需實機確認 | 阻塞: 無 | 12/29 解鎖供併 v66，程式已推；實機部分待另行上鎖"
---
# [PROG-2-12791] 直屏大頭版：戰場靜態單位大頭渲染器（BigHeadUnitRenderer）

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12791 |
| 優先級 | P1 |
| 開單時間 | 2026-12-28 |
| 負責 Agent | ClaudeCode_sonnet-5.6 |
| 狀態 | in-progress |
| 完成度 | 進行中 |
| 完成時間 | — |
| 關聯卡號 | — |

## 開單原因
直屏大頭版需要一個靜態單位顯示元件：有大頭圖顯示大頭，沒有就顯示字牌。戰場接線由另一張卡（BattleScene／UnitRenderer）負責。

## 完整描述
- 新增 `assets/scripts/battle/views/BigHeadUnitRenderer.ts`：`constructor(parent)`、`sync(units)`、`setActive(on)`、`destroy()`。
- 節點重用（物件池）；sync 沒出現的單位隱藏並釋放圖；destroy 釋放全部已載的圖。
- 武將大頭圖由 `assets/resources/ui/battle-atlas/battle_bighead_*.png`（含 .meta）搬到 `assets/resources/ui/bighead/`，檔名不變；新資料夾的 .meta 待 Cocos 產生。
- 不播動畫、不用 Spine、不算任何戰鬥數值。
- 測試：`tests/BigHeadUnitRenderer.test.ts`。
- 新增 `assets/scripts/battle/shared/BigHeadMotion.ts`（與 .meta）與 `tests/BigHeadMotion.test.ts`，測試 14/14 通過（前一子代理實跑）。尚未接線。
- BattleScene.ts、UnitRenderer.ts 已接線 BigHeadUnitRenderer（前一子代理完成，見 HEAD 03bbf35d3c）。

## 範圍
- assets/scripts/battle/views/BigHeadUnitRenderer.ts（與 .meta）
- assets/scripts/battle/views/BattleScene.ts、UnitRenderer.ts（本卡有改：接線 BigHeadUnitRenderer）
- tests/BigHeadUnitRenderer.test.ts
- assets/scripts/battle/shared/BigHeadMotion.ts（與 .meta）、tests/BigHeadMotion.test.ts（尚未接線）
- assets/resources/ui/bighead/
- assets/resources/ui/battle-atlas/battle_bighead_*.png 與 .meta（搬出）

## 如何驗證
1. `tests/BigHeadUnitRenderer.test.ts` 單支通過（有圖走大頭、缺圖走字牌、重用不增節點、關閉全隱藏、離場後釋放）。
2. 實機打包由使用者驗收，本卡不開瀏覽器、不跑建置。

## 建議作法
- 以 `BattlePhoneHudRotate.test.ts` 的假節點做法寫測試。

## 相關聯任務卡
- 無
