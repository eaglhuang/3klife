# dc-62 統兵評價：留好統軍加成接口

補丁 `docs/patches/dc-62-command-bonus-hook.patch`。套用前提：先有 A 線的 `TroopCommandBonus`（troop-command-1231a，或含它的 r19）與 dc-61。

- 分數 ×＝統軍加成乘數（`CommandRatingSource.ts`）。權重表用 A 線的 `troop-command.provisional.json`，目前全 0，分數與原因逐位元不變。
- 開關：`?commandRating=1&troopCommand=1` 兩個都開才套權重表；預設都關。
- 目前會自動帶入的來源：戰法數、傳承奧義數、名聲、官階。學府評級、裝備、戰功稱號等由呼叫端用 `troopInput` 帶入，現在沒有人帶（大廳端未接）。
- 六圍、適性、虎符公式裡已經算過，固定不再餵，免得重複加。世家、戰法地格等戰場已生效的項目，之後調權重時要再看一次是否重複。
- 加成大於 0 時原因多一行「＋ 統軍歷練加成」。
- 補了大廳端接線測試（開關開著：小牌掛上、敵將顯示「？」、沒主將收掉）。

驗證（r17＋dc-56～61＋A 補丁）：CommandRating 15/15、TroopCommandBonus 13/13、V64WorldSaveSortie、各守門、四項檢查、tsc test 0 錯、TS2304/2552＝0（全檔型別 357）。整套沒跑；沒在實機看過畫面。
