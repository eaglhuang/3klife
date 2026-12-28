# 成長循環接線盤點（1231，急件第一版）

底版：fbad04cdd9 ＋ origin/mailbox 的 v66 補丁鏈 r13 → r13-to-r14 → r14-to-r15 → r15-to-r16（全數套用成功，無衝突）。
方法：每段列出產出端與消費端；以 grep 查呼叫端。「通」＝有呼叫端，且有綠測試覆蓋；「斷」＝grep 無呼叫端；「未確認」＝時間內未追到下一段。

| # | 段落 | 判定 | 查證依據 |
|---|---|---|---|
| 1 | 結緣（BondingSetupController 呼叫 breeding.breed） | 通（呼叫端在） | ui/core/BondingSetupController.ts:365 |
| 2 | 生子（breed 結果寫入名冊） | 未確認 | 只確認呼叫，未追寫入名冊的路徑 |
| 3 | 入學（驗證入學編組） | 通（呼叫端在） | ui/core/AcademySupportFormationView.ts:191 呼叫 validateAcademyEnrollGroup；入學→培育的 start 銜接未確認 |
| 4 | 訓練（NurtureService.train 36 回合） | 通 | tests/GrowthLoopWiring.test.ts 綠（新增） |
| 5 | 畢業寫回名冊 | 通 | 同上；NurtureFlowController.ts:627 呼叫 graduate |
| 6 | 編隊出征 | 未確認 | 未查 |
| 7 | 戰場結算（recordBattle） | 通（呼叫端在） | battle/views/BattleUIBridge.ts:3051；結算值回到功勳未確認 |
| 8 | 功勳／將階／稱號 | 未確認 | grep grantMerit／addMerit／meritOf 無結果；rankTitle 相關檔存在但未追消費鏈 |
| 9 | 裝備加成 | **斷** | applyEquipBonuses 只在 core/systems/EquipmentBonus.ts:59 與其測試出現，無生產呼叫端 |
| 10 | 老化退役（GameSession.retireGeneral） | 通（呼叫端在） | ui/core/RetirementFlowController.ts:152；managers/GameSession.ts:11475 定義；既有 CrossSystemSeasonChainE2E 覆蓋（本次未重跑） |
| 11 | 傳承抽券 | **斷** | LineageCardGacha 模組無任何 import（grep 檔名無結果）；舊清單 #2 仍成立 |
| 12 | 下一代（breed 以外的新世代入口） | 未確認 | breed 只見 BondingSetupController 一處呼叫 |

**舊清單（loop-breaks-1231.md）在 r16 上的重新查證**
- #8 收藏庫：已接上一半。ui/coreux/KeepsakeShelf.ts 匯入 shared/collection/KeepsakeShelfData.ts，後者匯入 KeepsakeCollection。仍未確認：羈絆儀式的紀念物是否會呼叫 planShelfSync／collection.unlock。
- #6 道場（DojoSparModel）、#5 家族名聲（ClanFame）、#7 祖靈加護（AncestorBlessing）、#10 禮包（GiftBundle）：全 repo grep 無匯入者，仍斷。
- #2 傳承抽券：仍斷（見上）。
- #9 名士好感（SageFavor）：已有匯入（LobbyScene、GameSession）；累積來源未確認。
- #11 進階裝備欄（GeneralBackpack）：有 UI 匯入；解鎖函式的呼叫端未確認。
- #12 歲寒禮包（LongevityRules）：只有 core/systems/LongevityPill.ts 匯入；季末呼叫未確認。
- #4 名將挑戰賽券：舊清單已覆核不成立，本次不重列。

**測試**
- 新增 tests/GrowthLoopWiring.test.ts（1 項）：育成 36 回合 → graduate 寫回名冊、會話移除、不能重複畢業。跑綠。
- 裝備、傳承、功勳等斷點不寫紅測試，只列於本表。
- 未跑：CrossSystemSeasonChainE2E 與 TenYearPlay 全量；未做結緣→生子→入學→出征的端到端串接（時間不足）。

**沒查清**
- 第 2、6、8、12 段，以及第 1→2、3→4、7→8、10→11 的段間銜接，皆未追到消費端。
- 舊清單的「後期無事可做」仍無法由本次判定。

補丁：docs/patches/growth-loop-test-1231a.patch（只含新測試檔）。
