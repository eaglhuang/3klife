**結論：兩個目標都通過（結束碼 0）；五份 v64 舊檔讀存再讀沒有欄位消失，數值改動全在下列允許清單內，也沒有被當成第一年新流程。**
重跑：`/tmp/claude-0/s/290967889439/scratchpad/out/swap/run.sh <SHA|工作樹>`（實測約 8 秒；說明見同目錄 README.md）。

## 結果（主將可出戰；v64 可出戰人數在目標不減）
| 目標 | y01 | y01-defense | y05 | y10 | y30 | 違規 |
|---|---|---|---|---|---|---|
| A＝06a22a21c＋合併 ad3eae56bb（本地 dbdc9a63e5，無衝突） | 15/15 | 14/14 | 23/23 | 28/28 | 35/35 | 0 |
| B＝fe7aeec738＋r4 patch（本地 82210ec092，套用乾淨，1 行尾空白警告） | 15/15 | 14/14 | 23/23 | 28/28 | 35/35 | 0 |
工作樹保留：scratchpad/wt-swap-A、wt-swap-B。兩者 firstYearRework 開關皆開，舊檔仍判舊流程。反向自測（存檔塞假欄位、改值）會抓到並回 1。

## 允許變動清單（A、B 相同；行號 A／B）
1. 趙雲 hp、currentHp、兵種／地形／天氣適性只增（名冊與 ucuf.player-roster 鏡像）：讀檔補成年版數值。BattleRoster.ts:275；GameSession.ts:12726／12999。玩家看得到，刻意的修正。
2. 新增空欄 worldCities、worldLordPlans、worldOfficers、worldRulers＝{}，worldWars、worldPacts＝[]，pendingAcademyYearSeasons＝0。WorldTruthSave.ts:142；GameSession.ts:12301／12548。
3. 新增 worldCityOwners 字串（由開局表編出）。WorldCityOwnerCode.ts:121；GameSession.ts:12302／12549。

## 狀態來源與做不出
- 真流程：子女、配偶、抽卡保底、月卡、受傷（壽命上限 -1）、年終守城已開打未結算。
- 腳本加工：傳道紀錄直接寫入；待領師傅抽卡以真函式塞入腳本指定內容；抽卡金幣加發。
- 做不出：師徒關係（MASTER_STUDENT 存檔型別不收）；戰鬥中途快照（v64 無接續功能，fix/sortie-confirm-v65 的接續還原因此沒被本腳本驗到）。
- 限制：無引擎、未跑 UI、未驗換季續玩；v64 年終守城只驗讀存與出戰判定，沒有在目標上打完。
