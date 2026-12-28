---
doc_id: doc_task_8200
id: PROG-2-12796
task_id: PROG-2-12796
title: "橫式戰場單位頭上狀態字避開上方敵城血條（直式不變）"
priority: P2
phase: M0
created: 2026-12-29
created_by_agent: ClaudeCode_sonnet-5.6
owner: ClaudeCode_sonnet-5.6
status: done
started_at: 2026-12-29T00:00:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
type: bug
depends: []
notes: "2026-12-29 | 狀態: done | 驗證: LandscapeStatusFloatAvoid 4/4 通過（單支 ts-node）；未跑 tsc、建置、整套、瀏覽器、Cocos | 變更: 橫式單位頭上狀態字（一次性飄字）若會蓋到敵城血條（BattlePhoneHud foeBar：x+8,y+6,寬 w-70,高 22）則整條往下挪；直式不變 | 阻塞: none"
---
# [PROG-2-12796] 橫式戰場單位頭上狀態字避開上方敵城血條（直式不變）

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12796 |
| 優先級 | P2 |
| 開單時間 | 2026-12-29 |
| 負責 Agent | ClaudeCode_sonnet-5.6 |
| 狀態 | done |
| 完成度 | 100% |
| 關聯卡號 | — |

## 開單原因
rc6 驗收（B 橫式戰場，截圖 B-橫式戰場.png）：單位頭上的狀態字（飄字）會蓋到畫面右上角的敵城血條。

## 完整描述
- 狀態字是 FloatTextSystem 的一次性飄字（UnitRenderer.playBuffConsumeValue → spawnFloatText），不是 UnitStatusIconBar 常駐圖示。
- 橫拿時若飄字往上飄會蓋到敵城血條（BattlePhoneHud 的 foeBar 矩形），整條往下挪（LandscapeFloatAvoid.landscapeFoeBarDropDy）。不放寬 FLOAT_AVOID_MAX_SHIFT，不動其他跳字。
- 直拿、無手機版面時回 0，座標與改前相同。
- 不動戰鬥規則與數值。

## 驗證方式
- 單支測試 `tests/LandscapeStatusFloatAvoid.test.ts`（4 項）：血條矩形座標；蓋到時往下挪、挪後不重疊；橫向或縱向不蓋到則回 0；直式與無版面回 0。
- 未跑 tsc、建置、整套、瀏覽器、Cocos。

## 是否需要測試
是（單支）。
