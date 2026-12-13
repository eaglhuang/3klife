# 學府P2接線草案（12/07） — 六、測試影響

> 這是 `學府P2接線草案_1207.md` 的「六、測試影響」分片。完整索引見 `../學府P2接線草案_1207.md`。

## 六、測試影響

接線後可能受影響的既有測試檔（只列檔名，不臆測結果）：

- tests/AcademyTrainingEngine.test.ts
- tests/AcademyFacilityLevel.test.ts
- tests/AcademyFlowController.test.ts
- tests/AcademySaveFieldMigration.test.ts
- tests/AcademyGraduationPurchase.test.ts
- tests/AcademySchoolEventEngine.test.ts
- tests/AcademySkillPointLedger.test.ts
- tests/AcademyFatigue.test.ts
- tests/AcademyQaFastForward.test.ts
- tests/AcademyNewConfigContract.test.ts
- tests/SummerNurtureCycleE2E.test.ts
- tests/Nurture.test.ts
- tests/NurtureFlow.test.ts

新模組各自的測試檔（接線後需重跑）：

- tests/AcademyQuickLearnTrait.test.ts
- tests/AcademyTalentAwaken.test.ts
- tests/AcademyOpportunitySkill.test.ts
- tests/AcademySecretEventGrant.test.ts
- tests/AcademySeasonEndViewModel.test.ts
