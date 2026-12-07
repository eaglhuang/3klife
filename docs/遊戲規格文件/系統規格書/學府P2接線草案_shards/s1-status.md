# 學府P2接線草案（12/07） — 一、目前狀態

> 這是 `學府P2接線草案_1207.md` 的「一、目前狀態」分片。完整索引見 `../學府P2接線草案_1207.md`。

## 一、目前狀態

### 1. 已完成的純邏輯模組

以下模組位於 assets/scripts/core/systems/nurture/，各自有對應的測試檔（純函式性質本草案未逐一核對，接線前需確認）。

- AcademyQuickLearnTrait.ts（速學特質）：匯出 createQuickLearnTrait、recordSkillLearned、quickLearnTier、resetSeason、readQuickLearnTrait。
- AcademyTalentAwaken.ts（天賦覺醒）：匯出 createTalentAwakenState、talentAwakenChancePct、rollTalentAwaken、readTalentAwakenState。
- AcademyOpportunitySkill.ts（機緣技能）：匯出 createOpportunityState、pickOpportunitySkill、readOpportunityState。
- AcademySecretEventGrant.ts（事件給予秘技）：匯出 isSecretTactic、grantSecretByEvent、assertNoSecretInPurchasePool。
- AcademySeasonEndViewModel.ts（季末結算畫面資料）：匯出 buildSeasonEndViewModel。
- AcademyFacilityLevel.ts（學堂等級，既有檔）：匯出 createFacilityState、recordTraining、summerTraining、seasonOfTurn。

AcademyFacilityBonus.ts 目前不存在，本草案不列它的接線。

### 2. 尚未接入

- 上述五個新模組與 AcademyFacilityLevel.ts，目前沒有任何非測試檔 import 它們（以 assets 目錄搜尋確認）。
- AcademyFacilityLevel.ts 的 recordTraining 與 summerTraining 目前沒有被呼叫，這是已知事實。
- 目前 assets 下 import AcademyTrainingEngine 的檔案只用到既有符號（例如 createAcademySnapshot、addAcademyStatCapped、ACADEMY_TUNING），與新模組無關。
