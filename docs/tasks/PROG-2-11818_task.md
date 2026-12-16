---
id: PROG-2-11818
title: 武將燃燒／中毒跳字事件路徑確認與單元測試（接續 PROG-2-11810）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T13:00:00+08:00
---

# PROG-2-11818 武將燃燒／中毒跳字事件路徑確認與單元測試

## 依據
- PROG-2-11810（PR #4050）的 notes 留有疑問：GeneralDamaged 沒帶 damageSource，武將受燃燒、中毒是否仍落回一般色。

## 追蹤結論
- 燃燒與中毒在 `assets/scripts/battle/runtime/phases/BattleTileEffectPhase.ts` 結算，打的是主將化身（TroopUnit），經 `applyUnitDamage` 發出 `UnitDamaged`，且已帶 `damageSource: 'burn' | 'poison'`。
- `GeneralDamaged` 只由直接攻擊（`BattleCombatResolver.damageEnemyGeneral`）、單挑（`BattleGeneralDuelFlow`）與主將陣亡發出，DoT 不會走到這些路徑。
- 因此 DoT 的發送端已帶來源，不需要補 damageSource；本卡不改發送端，不改任何傷害數值。

## 範圍
- `tests/`：補測試，驗證武將化身受燃燒、中毒時，結算帶出的 `damageSource` 與跳字類型為 `dmg_burn`／`dmg_dot_poison`。
- 不碰 `assets/scripts/battle/views/BattleUIBridge.ts`（他人使用中）。
- 不改傷害數值、五路對撞、戰鬥核心規則。

## 驗收
- 相關測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `node tools_node/compute-gate.js --profile quick` 通過。

notes: 追蹤確認 DoT 走 UnitDamaged（已帶 damageSource），不經 GeneralDamaged；發送端不需補欄位，未改發送端。tests/GeneralFloatType.test.ts 新增兩案：主將化身受燃燒（burn／dmg_burn）、受中毒（poison／dmg_dot_poison）。tsc -p tsconfig.test.json 0 錯；npm run test:unit 全量 15564 passed；compute-gate quick 5/5。
