# 舊存檔遷移盤點（1207） — 五、風險與未確認項

> 這是 `舊存檔遷移盤點_1207.md` 的「五、風險與未確認項」分片。完整索引見 `../舊存檔遷移盤點_1207.md`。

## 五、風險與未確認項

1. 靜默丟棄：`normalizeAcademyRecord` 遇 `committed` 結構不合格直接回 null，`PlayerSaveService` 因此不寫 `academy`，玩家修業進度會無提示消失。
2. `isValidAcademySnapshot` 未檢查 `sessionCrashCounter`、`resonanceLockTurns`、`pendingInterrupt`、`midtermPolicy`、`controlMode` 等核心欄位；舊快照缺這些欄位時的行為未被測試覆蓋。
3. 學府快照 `schemaVersion` 固定為 1，目前沒有快照層級的遷移機制，只有存檔層 `PLAYER_SAVE_MIGRATIONS`。
4. `academyPoints` 的對帳規則是整份帳本回 0；壞值不區分哪一欄錯誤。
5. 測試缺口：沒有 `PlayerSaveService` 層級的 `academyPoints`／`academyFatigue` 往返測試，現有往返為純函式 JSON 往返；`PlayerSaveMigrationFixtures.test.ts` 沒有任何學府欄位（grep 0 次）。
6. `PlayerSaveTableRows.ts` 的六表映射未涵蓋學府欄位；六表是否為正式儲存路徑，本盤點未確認。
7. 待 PM 裁定：舊檔學識點維持回 0（依裁決 1），或改補發起始點數。
8. 待 PM 裁定：天賦覺醒的本季回合計數欄位要不要新增；學堂等級的存檔位置。
