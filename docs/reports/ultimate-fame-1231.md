# 傳承奧義「名聲」來源分析（1231，僅事實，不下結論）

基底：fbad04cdd9 + v66 r13（工作樹 ../fame，已 commit 為暫時基準）。未改動任何程式、未出補丁。

## 三個做法與影響檔（檔:行）
- 現行：名聲 = 勝場。UltimateProgress.ts:46（wins）；GeneralDetailModel.ts:113；GameSession.ts:9689（覺醒用）；UltimateProgress.ts:43-49。
- 改接 generalFame：要改上述三處，另 BloodlineUltimateRoster.ts:39-41（progress 缺省時讀武將自身 fame）。
- 並用（如取 max 或相加）：同樣要改上列檔，且需定規則。
- 顯示端 GeneralDetailSkillsChild.ts:120 直接把 cfg 丟進 ultimateProgressOf，未走勝場來源；GeneralUnit.ts 無 fame／incidents 欄位，此處疑為恆 0（未逐一查 GeneralConfig）。

## 舊存檔
- 已開的階存在 bloodlineUltimate.stageCurrent（BloodlineTransmissionUltimate.ts:91；GeneralUnit.ts:476），讀取不由名聲推算（normalizeUltimateState :95），改來源不會讓已開階倒退。
- 顯示「下一階差多少」會變：generalFame 缺欄位或為 0 的舊武將，會從「可覺醒」變成「差 X 名聲」。

## 第 2～5 階除名聲外的條件
- 升星上限：stageCap ≥ n（BloodlineTransmissionUltimate.ts:79），由同名卡升星（GameSession.ts:9673-9674）。
- 事蹟次數：階 2/3/4 需 1/2/3（:32-34），來源為里程碑數 milestones.length（UltimateProgress.ts:47）。
- 史詩事蹟：第 5 階需 1（:35），EPIC_MILESTONE_IDS（UltimateProgress.ts:35）。
- 名聲門檻：100／300／700／1500（BloodlineTransmissionUltimate.ts:32-35）。

## generalFame 是否有人寫入
- 有。GameSession.ts:12038-12047 戰後結算（勝 15、敗 5，斬將另加，GeneralRankProgress.ts:21-31）；_awardGeneralFame 於 8569、8866、8909、11516（大廳任務 10／15／25）；DuelAftermath.ts:85（單挑 15）。
- 扣除：_deductGeneralFame（GameSession.ts:12322）。
- 戰場內 InBattleAscension／BattleAscensionRuntime.ts:56-57 寫入的是戰鬥狀態（generalAscension），是否回寫名冊未查證。
- 量級：每勝約 15 名聲；勝場每場只 +1。以勝場計，階 2 需 100 勝；以 generalFame 計，約 7 勝。

## 未查證
- 存檔是否完整序列化 generalFame。
- GeneralConfig 是否有 fame／incidents 欄位（影響 GeneralDetailSkillsChild 的顯示）。
