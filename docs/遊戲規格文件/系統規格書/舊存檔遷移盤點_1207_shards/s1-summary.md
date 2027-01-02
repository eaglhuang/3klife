# 舊存檔遷移盤點（1207） — 一、結論摘要

> 這是 `舊存檔遷移盤點_1207.md` 的「一、結論摘要」分片。完整索引見 `../舊存檔遷移盤點_1207.md`。

## 一、結論摘要

- PR #3266 只在源碼改了 `AcademyTypes.ts`（新增選填 `academyPoints`、`academyFatigue`），未動 `PlayerSaveService.ts` 與 `storage/`。
- 新增欄位皆為選填，沿用版號 `PLAYER_SAVE_SCHEMA_VERSION = 1`、`SAVE_VERSION_LATEST = 1.1.0`，不需新增遷移步驟；讀回預設均有測試。
- `academyPoints`、`academyFatigue` 目前沒有任何生產代碼寫入，存檔效果為零。
- 速學、天賦覺醒、機遇習得、奧義事件、學會集合、學堂等級，皆只有純邏輯與測試，尚未進存檔。接線時才需要新增欄位與遷移測試。
