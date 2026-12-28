# 武將戰力來源盤點（唯讀，基準 fbad04cdd9 + v66 r13 patch）

路徑皆相對於 repo 根目錄。標記：✅有算進戰場 ／ 👁只顯示沒算 ／ ❌完全沒有。

## 戰場讀值主線（開戰建單位 → 傷害）
| 步驟 | 位置 |
|---|---|
| 我方主將讀名冊戰場設定 | `assets/scripts/battle/views/BattleSceneLoader.ts:454` → `core/managers/GameSession.ts:9509` |
| 名冊轉戰場數值（str/int/lea、攻擊加成、血量、戰法槽） | `core/systems/BattleRoster.ts:316-338` |
| 戰場屬性換算（學府÷3.02、上限120） | `core/systems/StatLayers.ts:24-28, 156-164` |
| 攻擊加成 = 基礎 + 因子星×0.01(上限0.25) + 評級 − 負因子 | `core/systems/BattleRoster.ts:227-235` |
| 部隊攻 = (攻+加成)×虎符適性×士氣×單騎×兄弟齊心 | `core/models/TroopUnit.ts:131-133` |
| 傷害 = 攻×(1+攻加成)×… − 防×… | `core/systems/FormulaSystem.ts:81-93` |
| 部隊打擊呼叫端 | `battle/runtime/BattleCombatResolver.ts:1298-1310`（普攻）、`:318-335`（打主將）、`:488`（反擊） |
| 主將統率放大我方小兵血/攻/防 | `battle/runtime/BattleUnitSpawner.ts:61-65` |
| 戰法傷害（主屬性×係數→同一公式） | `battle/skills/BattleSkillDamageResolver.ts:44-80, 142` |

| 來源 | 加成到哪個屬性 | 狀態 | 證據（檔:行） |
|---|---|---|---|
| 學府訓練（培育） | 寫入學府屬性→畢業後成 str/int/lea | ✅ | `core/systems/nurture/AcademyTrainingEngine.ts:1058-1064`；上限 `AcademyTypes.ts:57`(500) |
| 學府站課加成 | 訓練收益百分比 | ✅（只在訓練時） | `core/systems/nurture/AcademyCourseStation.ts:332-335` |
| 學府活動（事件增減屬性） | 同上 stats | ✅ | `AcademyTrainingEngine.ts:594` |
| 學府設施 | 未查清 | ? | `core/systems/nurture/AcademyTypes.ts` 有引用，未追到寫入 |
| 支援卡：修業效果 trainBoost/bondGain | 學府訓練加成、好感 | ✅（間接） | `shared/support/SupportRules.ts:105-118`；`AcademyCourseStation.ts:359-362` |
| 支援卡：initStat / allStat | 初始屬性 / 全屬性 | ❌（找不到呼叫端） | 僅 `SupportRules.ts` 定義 |
| 支援卡：副將/軍師戰法（主動技） | 戰法 | ✅ | `battle/controllers/BattleController.ts:921-940`；`BattleSceneLoader.ts:598-605` |
| 裝備（一般裝備，含軍勢上限分支） | 應加 str/int/lea/hp | ❌ | `core/systems/EquipmentBonus.ts:59` 無呼叫端；只存 `equippedBy`（`GameSession.ts:3893`）；`SortieDeploy.ts:284-292` 的 equipmentBonus 未被傳入（`GameSession.ts:7392`） |
| 戰法（槽位依智力） | 戰法傷害 | ✅ | `BattleRoster.ts:249-260`；`BattleSkillDamageResolver.ts:44-80` |
| 天命（火計加成） | 火計傷害 | ✅ | `BattleSkillDamageResolver.ts:80` |
| 傳承奧義（奧義等級 ultLevel） | 奧義傷害 | ✅ | `battle/runtime/BattleSkillDispatcher.ts:549-550`；`core/systems/UltimateDamage.ts:44-58` |
| 傳承奧義階段（stageCurrent/stageCap） | 無 | ❌（戰場不讀） | `core/systems/BloodlineTransmissionUltimate.ts:42,91`；戰場 grep 無讀值 |
| 世家：血統戰法槽 | 同戰法 | ✅（僅來源標籤） | `battle/skills/adapters/BloodlineTacticAdapter.ts` |
| 世家：兄弟齊心光環 | 攻防+25%（暴擊+15%未查） | ✅ | `core/models/TroopUnit.ts:140-142`；`battle/controllers/BattleController.ts:503-509` |
| 世家：家族相容/血脈評分 | 無 | ❌（只用於配種） | `core/systems/FamilyCompatibility.ts` 無戰場呼叫端 |
| 虎符：星級×灌注 | 攻、防 | ✅ | `BattleController.ts:613`；`battle/runtime/BattleCombatResolver.ts:126, 149` |
| 虎符：套裝 Set | 全隊攻、防 | ✅ | `core/systems/TigerTallySetBonus.ts:57-74`；`BattleCombatResolver.ts:153-160` |
| 虎符：適性（地形） | 攻、防 | ✅ | `BattleController.ts:620-622`；`core/models/TroopUnit.ts:145` |
| 虎符：品質稀有加成、被動 | 攻、防 | ✅ | `battle/shared/TallyPassive.ts:186-189` |
| 道具：天氣符 | 戰場天氣→傷害、適性 | ✅ | `battle/controllers/WeatherItemUseFlow.ts`；`core/systems/WeatherItem.ts:28` |
| 道具：精力丹 | 精力→血量折扣（疲勞） | ✅ | `core/systems/BattleRoster.ts:306-311, 316-322` |
| 人脈 | 無數值 | ❌（找不到戰場讀值） | `ui/core/LobbyPortraitMissionListData.ts:32` 只是任務分類 |
| 好感（pairAffinity） | 部署士氣下限 +1/+2（僅野戰） | ✅ | `core/managers/GameSession.ts:2037`；`core/systems/BondMoraleBonus.ts:20, 44-57`；`BattleController.ts:592-604` |
| 好感→義兄弟同陣 | 部署士氣 +20 | ✅ | `BattleController.ts:558-566` |
| 心情 | 無 | ❌ | 僅 UI 表情乘色 `shared/presentation/face/QFaceSystem.ts:238` |
| 名聲→將階 | 戰中升階獎勵（補兵、士氣、移動、暴擊） | ✅（戰中） | `battle/runtime/BattleAscensionRuntime.ts:56-70`；`battle/shared/InBattleAscension.ts:48-54` |
| 功勳 | 只記帳 | 👁 | `core/systems/BattleRoster.ts:60, 415` |
| EP（生涯） | 不進戰場 | ❌ | `core/systems/CareerEp.ts:20`；只連配種/戰後 |
| 戰績里程碑→隱藏因子（不敗/鐵壁/殺意） | 因子 level 1，攻擊加成 +1% 每個 | ✅ | `core/systems/MilestoneRewards.ts:31-33`；`HiddenFactorAwakening.ts:21-28`；寫回 `GameSession.ts:12024-12026`；攻加成 `BattleRoster.ts:229-233` |
| 里程碑：tallyQualityUp / spiritWall | 無讀值 | ❌ | 僅 `MilestoneRewards.ts` 定義 |

## 係數：寫死在程式 vs 在資料檔
- 寫死（TS）：`BattleRoster.ts:45-60`（HP 400/3/4、攻加成 0.01/0.25、評級 10%/6%/3%、功勳 10/5/3）；`StatLayers.ts:24-28`（3.02、120）；`UltimateDamage.ts:17,40`（0.15、÷100）；`core/config/Constants.ts:195`（地形）；`TigerTallySetBonus.ts:20-45`（套裝）；`EquipmentBonus.ts:22-29`、`GearDefinitions.ts:36-77`（裝備，暫定）；`BattleUnitSpawner.ts:20-27`（兵種預設，有資料時被 `BattleController.ts:463` 覆蓋）；`BattleSceneLoader.ts:459-464`（內建武將 fallback）。
- 在資料檔：`assets/resources/data/support-rules.json`（支援卡數值）；`assets/resources/data/master/gene-dictionary.json`（隱藏因子）；`assets/resources/data/generals.json`；`assets/resources/data/academy-course-placement.json`、`academy-bond-ring-training.json`；`assets/resources/data/battle-support-row`（路徑見 `core/systems/BattleSupportRow.ts:21`）。

## 未查清
- 學府設施加成的寫入點；人脈是否有隱性加成；支援卡 initStat/allStat 的實際接線；虎符「韌性」與兄弟齊心的暴擊 +15% 是否真的讀值；兵種數值來源檔（`BattleController.ts:463` 的 troopData 來源未追）；覺醒因子（FactorAwakening）對戰場的讀值未全追。
