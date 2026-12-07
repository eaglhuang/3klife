# 舊存檔遷移盤點（1207） — 三、學府快照（AcademyStateSnapshot，存於 academy.committed／before）

> 這是 `舊存檔遷移盤點_1207.md` 的「三、學府快照（AcademyStateSnapshot，存於 academy.committed／before）」分片。完整索引見 `../舊存檔遷移盤點_1207.md`。

## 三、學府快照（AcademyStateSnapshot，存於 academy.committed／before）

存檔以整份快照 JSON 複製，新增選填欄位會原樣保留，`normalizeAcademyRecord` 不需修改。`isValidAcademySnapshot` 只檢查必要欄位與 `schemaVersion === 1`，不檢查選填欄位。

| 欄位 | 舊檔缺欄行為 | 需遷移步驟 | 測試現況 |
| --- | --- | --- | --- |
| `academyPoints`（PR #3266 新增） | `readAcademyPoints`：缺值或 `balance ≠ earned − spent` 回 0 點，不補起始 20 點 | 否（選填） | 有：`AcademySaveFieldMigration.test.ts` 5 案；生產代碼未寫入 |
| `academyFatigue`（PR #3266 新增） | `readAcademyFatigue`：回 `{ consecutiveTraining: 0 }`，無 `settledLevel` | 否（選填） | 有：`AcademySaveFieldMigration.test.ts`；生產代碼未寫入（僅 type 引用） |
| `ancestralInheritHistory` | 引擎端 `?? []` | 否 | 相關測試檔存在（`AcademyInheritAndMarks.test.ts`），未逐案確認舊檔分支 |
| `resonanceHitCount` | 引擎端 `?? 0` | 否 | 同上 |
| `pendingAptitudeBoosts` | 引擎端 `?? []` | 否 | 同上 |
| `graduatedCareerMark` | 結業時 undefined 即擲骰 | 否 | 1 檔提及，未確認舊檔分支 |
| `legacySupport`（先祖傳承） | 註解：舊快照沒有此欄位，視為無傳承 | 否 | 有：`AcademyLegacySupport.test.ts` |
| `inheritSeedHex` | 讀取端退回路徑種子鏈（`AcademyTrainingEngine.ts:126`） | 否 | 無：grep 0 檔覆蓋舊快照分支 |
| `lastTrainMentorEffect` | null | 否 | 1 檔提及，未確認 |
| `mood`（心情） | `clampMood(undefined)` 回初始值（規格 60） | 否 | 未找到明確舊檔缺欄測試（grep 判定） |
| `seasonEventsDrawn`、`seasonEventDoneIds` | 引擎端 `?? []` | 否 | 未確認 |
| `seasonEventPending` | 註解：null | 否 | 2 檔提及，未確認舊檔分支 |
| `energyMax`、`mentorSlots` | 註解：缺值為預設（精力上限、各學府插槽） | 否 | 1 檔／7 檔提及，未確認舊檔分支 |
