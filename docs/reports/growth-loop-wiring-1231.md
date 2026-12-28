# 成長循環接線盤點（1231，第二版）

底版：fbad04cdd9 ＋ origin/mailbox 的 v66 補丁鏈 r13 → r13-to-r14 → r14-to-r15 → r15-to-r16（四段全部套用成功，無衝突）。
判定：「通」＝找到下一段讀取產出的那一行；「斷」＝缺呼叫或產出無讀取端；「未確認」＝時間內未追到。

| # | 段落（上一段→下一段） | 判定 | 證據（檔:行） |
|---|---|---|---|
| 1 | 結緣：BondingSetupController 呼叫 breed | 通 | ui/core/BondingSetupController.ts:365 呼叫 breeding.breed |
| 2 | 生子→入冊 | 通 | core/services/BreedingService.ts:356 `next.push(child)`，:359 `this._roster.replaceAll(next)` |
| 3→4 | 入學令→育成 | 斷（計數端） | NurtureService.ts:288 consumeAdmissionToken 與 :297 refundAdmissionToken 全 repo 無呼叫端（含 tests）；admissionsLeft（:278）因此永不遞減。NurtureFlowController.ts:778 提示「入學將消耗 1 張入學令」與實際不符。學府側扣的是否為道具 ADMISSION_TOKEN_ID：未確認 |
| 3b | 育成入口 | 通 | LobbyScene.ts:3777 btnStartNurture → NurtureFlowController.ts:427 startNurture → :435 nurture.startWithCards → NurtureService.ts:348 start |
| 4 | 訓練→畢業 | 通 | tests/GrowthLoopWiring.test.ts 綠（36 回合 → completed → graduate） |
| 5 | 畢業→名冊 | 通 | NurtureService.ts:525-540 `next[index]=result.general`、`replaceAll`；測試覆蓋 |
| 6 | 畢業→編隊出征候選 | 未確認 | 生產出征編隊經 ui/core/SortieFormationActions.ts（被 LobbySortieSetup、SortieNamePickPanel 匯入）；候選過濾條件未追到。ui/coreux/DeployFormationPage·Wire·Layout 只被 tests/CoreUxDeployFormation.test.ts 與彼此匯入，生產無入口（死碼候選） |
| 7→8 | 戰場結算→功勳 | 通 | GameSession.ts:12094 settleBattle(roster) → core/systems/BattleRoster.ts:414-422 寫 battleRecord.merit；GameSession.ts:12160 `roster = settlement.roster`。功勳讀取端：SpiritArchiveSnapshot.ts:88,104、TallyDeathSettlement.ts:41,97、LegacyService.ts:166 retireGrade |
| 8a | 功勳→將階／稱號 | 斷 | GameSession.ts:12168-12180 將階增量 `battleFameGain(result)`＋斬將，**不讀 merit**。將階／稱號讀取端正常：GeneralDetailModel.ts:126、GeneralListComposite.ts:64（generalRankTitle） |
| 8b | 戰功→官職 | 通（產出與讀取） | GameSession.ts:12077-12081 officerChanged → OfficerPromoted；LobbyScene.ts:2166 監聽；officerState.currentTier 讀於 LobbyScene.ts:3657、MorningReport.ts:45-72 |
| 8c | 官職→出征精銳上限 | 斷 | SortieDeploy.ts:252 欄位 officerTierDeployBonus 全 repo 無生產端（只有定義與 :498 讀取）；getEliteDeployCap 預設 0 |
| 9 | 裝備加成 | 斷 | core/systems/EquipmentBonus.ts:59 applyEquipBonuses 只在定義與 tests/EquipmentBonus.test.ts 出現 |
| 10 | 老死／退役→教官卡 | 通 | RetirementFlowController.ts:152；GameSession.ts:11487 → LegacyService.ts:173-175 寫入 STORE_MENTOR_CARDS |
| 10→11 | 教官卡→傳承讀取 | 通 | LegacyService.ts:244-246 getMentorCards；LobbyScene.ts:3401 `_loadAllMentorCards` 讀 services().legacy；ui/core/AcademyFlowController.ts:905 loadMentorCards。測試覆蓋（退役→另一實例讀得到） |
| 11 | 傳承抽券 | 斷 | core/systems/LineageCardGacha.ts 無任何 import（檔名 import 全 repo 無結果）；ui/components/lineage/LineageCardDrawOpener.ts:3 只 import LineageCardDrawEntry；LineageCardDrawEntry 不匯入抽卡模組 |
| 12 | 下一代（已畢業子嗣再結緣） | 未確認 | BreedingService.ts:227-229 checkEligibility 讀名冊（讀得到），但子嗣是否通過 checkBreedingEligibility 未追 |

**動態載入與字串查證（第 2 項）**
- 對 LineageCardGacha、ClanFame、DojoSparModel、AncestorBlessing、GiftBundle 以檔名字串搜 assets/scripts、assets/resources、tools_node（.ts／.json／.js）：僅 LineageCardGacha 在 ui/components 出現字串，但是 openLineageCardGacha 的函式名，不是模組匯入；其餘四者零結果。結論維持斷。

**舊清單（loop-breaks-1231.md）在 r16 上的重新查證**
- #8 收藏庫：部分接上。ui/coreux/KeepsakeShelf.ts 匯入 shared/collection/KeepsakeShelfData.ts，後者匯入 KeepsakeCollection。紀念物產出端是否呼叫 planShelfSync／collection.unlock：未確認。
- #5 家族名聲、#6 道場、#7 祖靈加護、#10 禮包：仍斷（同上查證）。
- #2 傳承抽券：仍斷。#9 名士好感：已有匯入，累積來源未確認。#11、#12：呼叫端未確認。

**測試（tests/GrowthLoopWiring.test.ts，2 項，皆綠）**
1. 育成 36 回合 → graduate 寫回名冊、會話移除、不能重複畢業。
2. 退役產生的教官卡，另一個 LegacyService 實例從同一儲存讀得到。
- 斷點不寫紅測試，只列於本表。
- 未做：生子→入冊→入學→育成→畢業→出征→結算的整串端到端（需要配對資格與出征整場模擬，時間不足）；未重跑 CrossSystemSeasonChainE2E 與 TenYearPlay。
- tsc：`tsc --noEmit -p tsconfig.test.json` 0 錯誤。

**沒查清**
- 3→4 學府入學是否另以道具扣令（ADMISSION_TOKEN_ID）：未確認。若是，斷點降為「NurtureService 內部計數是死碼」。
- 6、12 段，以及「後期無事可做」仍無法由本次判定。

補丁：docs/patches/growth-loop-test-1231a.patch（只含新測試檔，95 行）。
