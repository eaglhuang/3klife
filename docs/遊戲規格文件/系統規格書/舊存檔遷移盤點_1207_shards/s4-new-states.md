# 舊存檔遷移盤點（1207） — 四、尚未進存檔的新狀態（P2 純邏輯）

> 這是 `舊存檔遷移盤點_1207.md` 的「四、尚未進存檔的新狀態（P2 純邏輯）」分片。完整索引見 `../舊存檔遷移盤點_1207.md`。

## 四、尚未進存檔的新狀態（P2 純邏輯）

依 `學府學識點裁決落地註記_1207.md` 第四節，以下模組均未接入 AcademyTrainingEngine 與存檔寫入。

| 狀態 | 模組 | 建議存放位置 | 讀函式缺值預設 | 接線時需要的遷移 | 測試現況 |
| --- | --- | --- | --- | --- | --- |
| 速學（敏學特質） | `AcademyQuickLearnTrait.ts` | 學府快照選填欄位（待定名） | `{ points: 0, tier: 'NONE' }` | 新增欄位即可，讀檔預設可用 | `AcademyNewStateMigration.test.ts`（舊檔、往返、壞值） |
| 天賦覺醒 | `AcademyTalentAwaken.ts` | 同上 | `{ awakened: false, awakenings: 0 }` | 需先確認「本季訓練回合數」欄位；快照目前未見此計數 | `AcademyNewStateMigration.test.ts`、`AcademyTalentAwaken.test.ts` |
| 機遇習得 | `AcademyOpportunitySkill.ts` | 同上 | `{ grantedSeasons: [] }` | 新增欄位即可 | `AcademyNewStateMigration.test.ts`、`AcademyOpportunitySkill.test.ts` |
| 奧義事件給予 | `AcademySecretEventGrant.ts` | 無獨立狀態，結果寫入 `learnedTactics` | 無讀函式 | 不需新欄位 | `AcademySecretEventGrant.test.ts` |
| 學會集合 | `AcademyLearnedSetCodec.ts` | 目前 `learnedTactics: string[]` | `decodeLearnedSet` 壞值略過、回空集合 | 若記憶體改用 Set，必須經 codec 存檔（直接 JSON 會變 `{}`） | `AcademyLearnedSetCodec.test.ts` |
| 學堂等級 | `AcademyFacilityLevel.ts`、`AcademyFacilityBonus.ts` | 目前無存檔欄位 | `createFacilityState` | 接線時新增欄位 | `AcademyFacilityLevel.test.ts`、`AcademyFacilityBonus.test.ts` |
