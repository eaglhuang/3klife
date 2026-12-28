# dc-63 統兵評價與戰場共用同一套統軍輸入

補丁 `docs/patches/dc-63-rating-shares-battle-input.patch`。
套用順序：r19（c04cd9af5b）→ troop-command-1231b → 1231c → dc-62 → 本補丁。r20 還沒出，之後若套不上再改。

- 評價的統軍輸入改走戰場那一條：`session.getBattleConfig`（帶 A 線的 `troopCommandLobbyInputOf`）→ `GeneralUnit` → `troopCommandInputOfGeneral`。學府、裝備、戰功、官階換算（`troopCommandRankOf`）都只有那一套。
- 開關與權重表也改用戰場的 `troopCommandOn()`／`troopCommandConfig()`。
- 移除 dc-62 自己挑來源的寫法。因此戰法數不再算（戰場列為已生效、排除），六圍只帶 luk／cha／pol，精力會帶（和戰場一樣）。
- 對照測試：20 名武將，`BattleController.troopCommandMultiplierOf` 與評價乘數逐一相等，輸入逐欄相同；大廳接線測試確認有呼叫 `getBattleConfig`。
- 限制：`getBattleConfig` 回 null（武將不可出戰）時，只用名冊資料，學府／裝備／戰功不算。大廳端那段是用替身 `getBattleConfig` 測，沒有用真存檔從學府紀錄一路走到畫面。

驗證：CommandRating 16/16、TroopCommandBattle 17/17、TroopCommandBonus 13/13、V64WorldSaveSortie、各守門、四項檢查、規則指紋、tsc test 0 錯、TS2304/2552＝0（全檔型別 356）。整套沒跑；沒在實機看過畫面。
