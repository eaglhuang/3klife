# 成長循環接線盤點（1231，第三版）

底版：fbad04cdd9 ＋ origin/mailbox 的 v66 補丁鏈 r13 → r13-to-r14 → r14-to-r15 → r15-to-r16（四段全部套用成功，無衝突）。
判定：「通」＝找到下一段讀取產出的那一行；「斷」＝缺呼叫或產出無讀取端；「未確認」＝時間內未追到。

| # | 段落（上一段→下一段） | 判定 | 證據（檔:行） |
|---|---|---|---|
| 1 | 結緣：BondingSetupController 呼叫 breed | 通 | ui/core/BondingSetupController.ts:365 |
| 2 | 生子→入冊 | 通 | core/services/BreedingService.ts:356 `next.push(child)`，:359 `replaceAll(next)` |
| 3→4 | 入學→育成 | 通（扣令） | 學府入學扣物品庫存：ui/scenes/LobbyScene.ts:2841 tokensLeft、:2843 item.consume、:2844 refund |
| 3b | 育成入口 | 通 | LobbyScene.ts:3777 → ui/core/NurtureFlowController.ts:427、:435 startWithCards → core/services/NurtureService.ts:348 start |
| 3c | 附註：育成計數（死碼） | 斷（小） | NurtureService.ts:288 consumeAdmissionToken、:297 refundAdmissionToken 全 repo 無呼叫端；admissionsLeft（:278）恆為上限；NurtureFlowController.ts:778 顯示「本季剩 N 張」因此不會減少 |
| 4 | 訓練→畢業 | 通 | tests/GrowthLoopWiring.test.ts 綠（36 回合 → completed → graduate） |
| 5 | 畢業→名冊 | 通 | NurtureService.ts:525-540 `next[index]=result.general`、`replaceAll` |
| 6 | 畢業→出征候選 | 通（畢業、退役、死亡、精力過濾）；傷病未見過濾 | ui/core/SortieSetupController.ts:316-323 options → :284-287 _deployable；:291 `checkSortieDeployable ?? checkDeployable`；core/systems/BattleRoster.ts:178-191 理由：dead、captive、retired-mentor、underage、not-graduated（僅未畢業子嗣擋）、low-vitality、in-nurture、on-hall-mission、occupied。傷病（applyWarInjury，GameSession.ts:12162）只扣壽命，未見擋出征的條件；是否設計如此：未確認 |
| 7→8 | 戰場結算→功勳 | 通 | GameSession.ts:12094 settleBattle → core/systems/BattleRoster.ts:414-422 寫 battleRecord.merit；:12160 `roster = settlement.roster`。讀取：SpiritArchiveSnapshot.ts:88,104、TallyDeathSettlement.ts:41,97、LegacyService.ts:166 |
| 8a | 功勳→將階／稱號 | 斷 | GameSession.ts:12168-12180 將階增量來自 `battleFameGain(result)`＋斬將獎，**不讀 merit**；將階讀取端正常：ui/general-detail/GeneralDetailModel.ts:126、ui/components/GeneralListComposite.ts:64 |
| 8b | 戰功→官職 | 通 | GameSession.ts:12077-12081 officerChanged → OfficerPromoted；LobbyScene.ts:2166 監聽；currentTier 讀於 LobbyScene.ts:3657、core/systems/MorningReport.ts:45-72 |
| 8c | 官職→出征精銳上限 | 斷 | core/systems/SortieDeploy.ts:252 officerTierDeployBonus 全 repo 無生產端；:498 讀取；getEliteDeployCap 預設 0 |
| 9 | 裝備加成 | 斷 | core/systems/EquipmentBonus.ts:59 applyEquipBonuses 只在定義與 tests/EquipmentBonus.test.ts 出現 |
| 10 | 老死／退役→教官卡 | 通 | ui/core/RetirementFlowController.ts:152；GameSession.ts:11487 → core/services/LegacyService.ts:173-175 寫 STORE_MENTOR_CARDS |
| 10→11 | 教官卡→傳承讀取 | 通 | LegacyService.ts:244-246 getMentorCards；LobbyScene.ts:3401 讀取；AcademyFlowController.ts:905。測試覆蓋 |
| 11 | 傳承抽券 | 斷 | core/systems/LineageCardGacha.ts 無任何 import；ui/components/lineage/LineageCardDrawOpener.ts:3 只 import LineageCardDrawEntry |
| 12 | 子嗣長大→再結緣生子 | 通（規則層） | core/systems/BreedingSystem.ts:246-247 年齡 ≥ BREEDING_MIN_AGE=20（:73）；:248-249 死亡；:250-251 教官卡；:252-262 精力、配種上限、懷孕；學府未結業不在擋件內。服務層讀名冊：core/services/BreedingService.ts:227-233。子嗣年齡隨季增長：未確認 |

**動態載入與字串查證**
- LineageCardGacha、ClanFame、DojoSparModel、AncestorBlessing、GiftBundle 以檔名字串搜 assets/scripts、assets/resources、tools_node（.ts／.json／.js）：除 LineageCardGacha 的函式名 openLineageCardGacha 外零結果。結論維持斷。

**舊清單（loop-breaks-1231.md）在 r16 上的重新查證**
- #8 收藏庫：部分接上（ui/coreux/KeepsakeShelf.ts 匯入 KeepsakeShelfData，後者匯入 KeepsakeCollection）；紀念物產出端是否呼叫 collection.unlock：未確認。
- #5 家族名聲、#6 道場、#7 祖靈加護、#10 禮包：仍斷。#2 傳承抽券：仍斷。
- #9 名士好感：已有匯入，累積來源未確認。#11、#12：呼叫端未確認。

**測試（tests/GrowthLoopWiring.test.ts，2 項，皆綠）**
1. 育成 36 回合 → graduate 寫回名冊、會話移除、不能重複畢業。
2. 退役產生的教官卡，另一個 LegacyService 實例從同一儲存讀得到。
- 斷點不寫紅測試，只列於本表。tsc：`tsc --noEmit -p tsconfig.test.json` 0 錯誤。
- 未做：整串端到端（生子→入學→育成→畢業→出征→結算）；未重跑 CrossSystemSeasonChainE2E 與 TenYearPlay。

**沒查清**
- 6 段傷病是否應擋出征；12 段子嗣年齡增長的季推進路徑；「後期無事可做」。

補丁：docs/patches/growth-loop-test-1231a.patch（只含新測試檔）。
