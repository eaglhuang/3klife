# 共用基底介面契約（包 17 第 0 波＋包 23 M2 擴充）

> 任務卡：PROG-2-10591（第 0 波）；PROG-2-10609（包 23 K-01～K-08，PM 2026-12-03 同意）
> 性質：**唯一依據**。各系統只能透過本文列出的介面溝通，不直接互相 import 內部狀態。
> 範圍：只定義型別與注入點與本機最小實作；不實作玩法。

## 一、通用原則

1. 型別在 `SharedBaseTypes.ts`，介面在 `SharedBasePorts.ts`，本機實作在 `SharedBaseLocalAdapters.ts`。
2. 跨系統呼叫一律經 Port 或 `ISharedBaseEventBus`。
3. 亂數由呼叫端以 `() => number` 注入。
4. 存檔只能經 `ISaveSlicePort` 並使用 `SHARED_BASE_SAVE_KEYS`；新增鍵附舊檔缺鍵預設值。
5. 既有模組型別以 type-only re-export 對齊（見第四節）。
6. 金＝國家府庫；銀兩＝家族。金額欄位皆 provisional。

## 二、介面清單

| 介面 | 責任 | 資料落點 | 狀態 |
|---|---|---|---|
| `IOccupancyPort` | 人員占用，同一武將同時只一種 | 記憶體 | 介面＋本機實作 |
| `IFriendshipPort` | 友誼稀疏表，未接觸查詢回 0 | `friendshipSparse` | 介面＋本機實作 |
| `IInventoryPort` | 道具庫存（學費、推薦卡、掛單扣貨） | 記憶體計數，待背包接線 | 介面＋本機實作（K-08） |
| `IEconomyPort` | 府庫與個人錢包扣款／入帳，每筆發事件，不得為負 | `economy` | 介面＋本機實作（K-04） |
| `IMarketPort` | 掛單與成交紀錄；撮合與分帳屬 E02 | `marketListings` | 介面＋本機實作（K-04） |
| `IRewardPort` | 獎勵出口 | 待獎勵框架 | 空實作 |
| `ISkillGrantPort` | 技能授予 | 待技能框架 | 空實作 |
| `ISaveSlicePort` | 存檔分區讀寫，只能用保留鍵 | 依保留鍵 | 記憶體實作 |
| `ISeasonClockPort` | 季與年；`FunctionSeasonClockPort` 可注入遊戲時鐘（K-07） | 遊戲時鐘 | 介面＋本機實作（預設回 0） |
| `ISharedBaseEventBus` | 跨系統事件 | 不落檔 | 訂閱表實作 |

注入點：`createLocalSharedBasePorts(overrides?)`。

## 三、保留存檔鍵

| 鍵 | 狀態 | 擁有者 | 說明 |
|---|---|---|---|
| `lifeSkills` / `lifeWorks` | existing | 生活技能 | 舊鍵名不得改名 |
| `lifeSkillPracticeQuota` / `lifeSkillRoguelike` | proposed | 生活技能 | 預留 |
| `privateTutoring` / `friendshipSparse` | proposed | 私塾 | 預留 |
| `economy` | approved（K-01） | 經濟 | 府庫 treasury（gold、grain）與 personalGold；缺鍵用 `normalizeEconomySlice`。帳本分錄可帶 `consumption`（目前只有 `grain-salary`，府庫負向；守恆為 Σdelta − Σ消耗 = Σ外部注入，PROG-2-10636） |
| `marketListings` | approved（K-02） | 市場 | 掛單表；缺鍵回空陣列（`normalizeMarketListings`） |

## 四、既有模組對齊（type-only re-export）

`LifeSkillPracticeEngine`、`LifeSkillPracticeSave`、`LineageInheritanceRate`、`LineageGeniusModel`、`LineageDefaultArt`、`LineageCompatAndArtModel`、`AcademySchoolEventEngine`、`AcademyTypes` 的型別已在 `SharedBaseTypes.ts` 對齊。
未對齊：私塾 `PrivateTutoringModel.ts`、生活技能每季次數 `LifeSkillPracticeQuota.ts` 尚未進 master。

## 五、事件格式

`SharedBaseEvent` 為唯一跨系統事件格式。既有：`lifeSkill.practiced`、`lineage.inheritanceSettled`、`academy.graduated`、`privateTutoring.enrolled`、`occupancy.changed`、`friendship.changed`。
新增（K-05）：`economy.walletChanged`、`market.listingSettled`、`season.payrollSettled`、`faction.attitudeChanged`（axis 為四軸之一）、`faction.seasonSettled`。

## 六、provisional 與裁示

- 暫定：`OccupancyKind`、`PrivateTutoringStatus`、`RewardGrant`、`EconomySaveSlice`、`MarketListing.unitPriceGold`。
- K-06：勢力態度只用四軸（`FACTION_ATTITUDE_AXES`：affinity、hostility、gratitude、suspicion）；野心軸延至 M4，新增軸只需追加陣列。
- K-03：城市資料不新增存檔鍵，只讀 provisional 資料檔。K-08：道具庫存暫為記憶體計數。

## 七、各波使用規則

- 每位子代理只改自己領域的模組與測試；需改本契約先開卡、由 PM 同意。
- 新增 Port 方法需同步更新 `SharedBasePorts.ts`、`SharedBaseLocalAdapters.ts` 與 `tests/SharedBaseContracts.test.ts`。
- 測試：`npx tsc -p tsconfig.test.json --noEmit` 錯誤數為 0；單元測試經 `tests/run-cli.ts`。
