# 共用基底介面契約（包 17 第 0 波）

> 任務卡：PROG-2-10591
> 性質：**唯一依據**。後續各波子代理（生活技能、傳承、學府、私塾）並行開發時，只能透過本文列出的介面溝通，不直接互相 import 對方內部狀態。
> 範圍：只定義型別與注入點；本波不實作玩法、不改既有行為。
> 拆卡表：`docs/遊戲規格文件/系統規格書/生活技能傳承私塾實作拆卡清單_包17.md`（PR #3012）

## 一、通用原則

1. **型別在 `assets/scripts/core/shared-base/SharedBaseTypes.ts`，介面在 `SharedBasePorts.ts`，本機實作在 `SharedBaseLocalAdapters.ts`。**
2. 跨系統呼叫一律經 `SharedBasePorts` 或 `ISharedBaseEventBus`；禁止系統 A 直接 import 系統 B 的內部可變狀態。
3. 亂數由呼叫端以 `() => number` 注入，Port 內不取亂數。
4. 存檔只能經 `ISaveSlicePort` 並使用 `SHARED_BASE_SAVE_KEYS` 的鍵；新增鍵要先改本契約與 `SharedBaseTypes.ts`。
5. 既有模組的型別以 **type-only re-export** 對齊（見第四節），不重造。
6. 單機版走本機 adapter；日後 server 化只換實作，介面不變。

## 二、介面清單

| 介面 | 位置 | 責任 | 主要呼叫方 | 資料落點 | 狀態 |
|---|---|---|---|---|---|
| `IOccupancyPort` | SharedBasePorts.ts | 人員占用：同一武將同時只能一種占用；只有原 owner 能釋放 | 學府、傳承、私塾、生活技能練習 | 記憶體（本機）；占用狀態不直接落檔 | 介面＋本機實作 |
| `IFriendshipPort` | SharedBasePorts.ts | 友誼稀疏表：未接觸配對不寫入，查詢回 0 | 私塾同學友誼（P17-12c）、AI 間友誼 | `SHARED_BASE_SAVE_KEYS.friendshipSparse` | 介面＋本機實作 |
| `IInventoryPort` | SharedBasePorts.ts | 道具庫存：學費、推薦卡等扣款接點 | 私塾報名繳費（P17-12b） | 背包框架（待接） | 空實作 |
| `IRewardPort` | SharedBasePorts.ts | 獎勵出口：練習、傳承、學府結算共用 | 生活技能、傳承、學府 | 待獎勵框架接線 | 空實作 |
| `ISkillGrantPort` | SharedBasePorts.ts | 技能授予：奧義、基礎戰法 | 傳承（P17-06／08）、私塾教專長奧義（P17-12d） | 待技能框架接線 | 空實作 |
| `ISaveSlicePort` | SharedBasePorts.ts | 存檔分區讀寫，只能用保留鍵 | 所有寫存檔的系統 | 依 `SHARED_BASE_SAVE_KEYS` | 記憶體實作（僅測試用，實際落地由呼叫端負責） |
| `ISeasonClockPort` | SharedBasePorts.ts | 季與年，供練習換季重置、學府季事件 | 生活技能（P17-02）、學府 | 由遊戲時鐘提供 | 空實作（回 0） |
| `ISharedBaseEventBus` | SharedBasePorts.ts | 跨系統事件（`SharedBaseEvent`） | 所有系統 | 不落檔 | 訂閱表實作 |

所有 Port 的集合為 `SharedBasePorts`，由 `createLocalSharedBasePorts(overrides?)` 產生（注入點）。

## 三、保留存檔鍵

| 鍵 | 狀態 | 擁有者 | 說明 |
|---|---|---|---|
| `lifeSkills` | existing | 生活技能 | 以武將 id 為鍵的經驗表；子鍵 `lifeWorks` 保留 |
| `lifeWorks` | existing | 生活技能 | 生活作品（`LIFE_WORKS_SAVE_KEY`） |
| `lifeSkillPracticeQuota` | proposed | 生活技能（P17-02） | 每季練習次數 |
| `lifeSkillRoguelike` | proposed | 生活技能（P17-04） | 進階肉鴿進度 |
| `privateTutoring` | proposed | 私塾（P17-12a） | 班級與學生狀態 |
| `friendshipSparse` | proposed | 私塾（P17-12c） | 稀疏友誼表 |

舊鍵名不得改名；改名需走遷移（參考 `#2910` 的遷移寫法）。

## 四、既有模組對齊（type-only re-export，已在 `SharedBaseTypes.ts`）

| 既有模組（origin/master） | 對齊的型別 |
|---|---|
| `core/life/LifeSkillPracticeEngine.ts` | `PracticeGameId`、`PracticeOutcome`、`PracticeResult` |
| `core/life/LifeSkillPracticeSave.ts` | `ApplyPracticeOutcome` |
| `core/systems/LineageInheritanceRate.ts` | `InheritanceRateConfig` |
| `core/systems/LineageGeniusModel.ts` | `GeniusRules`、`GeniusInvestment`、`GeniusRollResult` |
| `core/systems/LineageDefaultArt.ts` | `DefaultArtConfig`、`MainAttr` |
| `core/systems/LineageCompatAndArtModel.ts` | `CompatSymbol`、`CompatBonus` |
| `core/systems/nurture/AcademySchoolEventEngine.ts` | `SchoolEventSeason`、`SchoolEventChildOrigin`、`SchoolRandomEvent`、`SchoolEventSettlement` |
| `core/systems/nurture/AcademyTypes.ts` | `AcademyId`、`AcademyStats` |

**未對齊（待後續）**
- 私塾：`PrivateTutoringModel.ts` 尚未進 master（僅在 antigravity 分支），本波以 `PrivateTutoringStatus`（`SharedBaseTypes.ts`）暫定，待 P17-12a 合併後改為 re-export。
- 生活技能每季次數：`LifeSkillPracticeQuota.ts` 尚未進 master，`lifeSkillPracticeQuota` 鍵為預留。
- `ShimenSparModel.ts`、`ShimenModel.ts` 不在本波範圍，未對齊。

## 五、事件格式

`SharedBaseEvent` 為唯一跨系統事件格式（見 `SharedBaseTypes.ts`）：

| 事件 type | 發出方 | 主要欄位 |
|---|---|---|
| `lifeSkill.practiced` | 生活技能 | generalId、skillId、gained、season |
| `lineage.inheritanceSettled` | 傳承 | childId、parentIds、success |
| `academy.graduated` | 學府 | generalId、academyId |
| `privateTutoring.enrolled` | 私塾 | generalId、route（fee／referral） |
| `occupancy.changed` | 占用 | generalId、from、to |
| `friendship.changed` | 友誼 | a、b、delta |

新增事件要同步改 `SharedBaseEvent` 聯合型別，並在本表登記。

## 六、provisional 標記

下列數值或名稱為暫定，待 PM 裁決後同步改寫：占用種類（`OccupancyKind`）、私塾狀態（`PrivateTutoringStatus`）、獎勵欄位口徑（`RewardGrant`）。

## 七、各波使用規則

- 每位子代理只改自己領域的模組與測試；需要改本契約時先開卡、由 PM 同意。
- 新增 Port 方法需同步更新 `SharedBasePorts.ts`、`SharedBaseLocalAdapters.ts` 與 `tests/SharedBaseContracts.test.ts`。
- 測試：`npx tsc -p tsconfig.test.json --noEmit` 錯誤數須為 0；單元測試以 `tests/run-cli.ts` 執行。
