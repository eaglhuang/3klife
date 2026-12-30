---
id: PROG-2-11810
title: 武將戰場跳字依傷害類型分流（燃燒／中毒／重擊）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11810 武將戰場跳字依傷害類型分流

## 依據
- 規格差異盤點 `side-session-notes/local_8bc3c992-b413-4577-892e-d200a7c5a80d/battle-spec-gap-1212.md` 第 12、13 項。
- 戰鬥增益減益規格：燃燒火焰色橘紅、中毒紫綠，兩者不可同色；重擊用橘色中大字。
- 小兵路徑已用 `unitValueFloatType`；武將路徑 `playGeneralValueChange` 只看暴擊，未分流。

## 範圍
- `assets/scripts/battle/views/UnitRenderer.ts`：`playGeneralValueChange` / `playGeneralValueChangeAsync` 改用 `unitValueFloatType`，新增 `heavy`、`damageSource` 參數。
- `assets/scripts/battle/views/BattleUIBridge.ts`：武將受傷跳字呼叫端帶入 `heavy` 與 `damageSource`。
- `tests/`：補純邏輯測試，驗證武將跳字樣式選擇。
- 不改任何傷害數值、五路對撞、戰鬥核心規則。

## 驗收
- 相關測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `node tools_node/compute-gate.js --profile quick` 通過。
- 截圖確認項目（由使用者或戰場專家執行）：武將受燃燒、中毒、重擊時的跳字顏色與大小。

notes: 已改 UnitRenderer 武將跳字走 unitValueFloatType（燃燒橘紅、中毒紫綠、重擊橘中大字，暴擊優先）；BattleUIBridge 呼叫端帶入 heavy 與 damageSource。未改任何傷害數值。GeneralDamaged 目前 emit 沒帶 damageSource，燃燒/中毒若走武將事件仍會落回一般色，待確認 DoT 對武將的實際事件路徑。tsc 0、相關測試與全量 run-cli 15513 通過、compute-gate quick 5/5。
