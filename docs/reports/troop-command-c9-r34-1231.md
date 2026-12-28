# 統軍 c9 補丁 r34（運氣縮一半）

- 底：a3dc1db14b（cloud/v66-r34）。補丁 docs/patches/troop-command-c9-r34.patch，相對底 `git apply --check` 於獨立 worktree 通過。
- c9 六項（學府、名聲、官階、裝備、奧義、戰功）與能力比、abilityBase 204、totalCap 3.0 在底版已存在，本補丁不重複，只新增運氣縮放。

## 補丁內容
- 資料檔 troop-command.provisional.json：新增 `luckScale: 0.5`（暫定）。
- TroopCommandBonus.ts：新增 `scaleLuck(v, config)`，v → 0.5＋(v−0.5)×k；k 缺值、非有限、為負或 ≥1 時不縮。
- BattleController.ts：新增 `battleLuck()`，控制器的亂數（部署順序、拒令、落點、戰法選擇、起始戰法、randomInt 等）與命中暴擊 `hitRandom` 都經此。敵方 EnemyAI 的亂數源不包。
- BattleCombatResolver.ts：context 新增可選 `hitRandom`，缺值時行為與原來相同。
- 開關：`troopCommandOn()` 為假時 `battleLuck()` 直接回傳原亂數，不呼叫 `scaleLuck`，取數次數與順序不變。

## 測試
- 聚焦三檔（TroopCommandBonus、TroopCommandBattle、CommandRating）55／55 綠。未跑全套。
- 既有 onlyCoef、coefOn 測試補 `luckScale: 1`，只看算式；「全 0 逐位元相同」測試仍綠。
- 新增：scaleLuck 數學（0→0.25、0.5 不動、1→0.75、範圍 [0,1)）、缺值與 ≥1 不縮、資料檔值為 0.5、係數全 0 時開關開（運氣縮）與關不同、開關關時不進戰場。
- `tsc -p tsconfig.test.json --noEmit`：0 錯。

## 指紋
- `node tools_node/rule-ver-fingerprint.js`：一致，未轉紅，未改 RULE_VER。
- 指紋範圍只含 localserver、shared/、core/systems/nurture；本補丁改的 battle/controllers、battle/runtime、TroopCommandBonus.ts 與資料檔都不在範圍。

## 關閉時逐位元
- 關閉路徑只多一次 `troopCommandOn()` 判斷，取數與回傳值不變。
- 證據：既有「全 0 逐位元相同」測試（固定種子 1、7、42，各 3 局，開／關紀錄完全一致）。
- 未做底版與補丁版的戰場紀錄雜湊比對。

## 限制
- 運氣縮放只覆蓋 BattleController 與命中暴擊。戰場其他模組直接呼叫 session.randomSource() 之處（如 BattleGeneralDuelFlow、BattleSkillDispatcher、OugiLiteralEffects）未包。
- 量測（m9）以呼叫堆疊歸類亂數，實機歸類無法完全對應，只能近似。
- luckScale 0.5 與 abilityBase 204 皆為暫定，待裁定。
- 未做實機預覽驗證。
