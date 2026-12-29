# r47 重置量測 B（N50，三點結案用）

腳本：erawipe.ts 本地版（ERA_HOOK_RESET=1，只包讀取與 stdout，不改遊戲規則）。腳本 diff 留在本機 out8/。

## 1. military 整包逐欄（_tickEraShift 前後）
- seed 2，N50，ERA_STOP_AT=50，共 88 季。
- _tickEraShift 呼叫 88 次，military 有變 0 次。
- 結束時整包：cityTroops 3000、cityTroopsCap 3000、recruitRegen 750、food 10000、foodCap 10000、woundedCamp 0。
- 注意：只量 _tickEraShift 前後，季內其他步驟的 military 變化不在本量測內。

## 2. 44 與 50 的城 id 差集（同一時點）
- seed 1 季 50 快照：世界表 50 城、城表 50 城，差集為空。快照 50 座 id 已列於本機 out8/seed1/snap-季50.json。
- seed 2 季 48（重置前後）：世界表 44、城表 44，差集為空。
- seed 2 季 88：世界表 35、城表 35，差集為空。
- seed 1 季 56（重置前後）與季 88：世界表 50／48、城表 50／48，差集為空。
- 結論：兩張表在所有量測點都一致，沒有「6 座城」的差異。先前比的 44 與 50 來自不同種子（seed 2 與 seed 1），不是同一條軌跡。

## 3. _restorePlayerCities 的 +11390
- 重置後 _worldSave.worldCities 為空（clearedWorldSave，WorldTruthSave.ts:147），所以寫回時的基底是 backfillWorldCities（GameSession.ts:7335-7336）。
- backfill 依諸侯兵力的 60% 分給各城（WorldLordSeason.ts:30、:35-56），基底為全圖 61 城。
- 再把重置前的玩家城（kept，守軍 0）疊上去（GameSession.ts:7337，_rivalizeExtraPlayerCities 在 :7352-7362）。
- 所以非玩家城的守軍是「重新配發」，不是原樣寫回。玩家城仍是 0。
- seed 2 季 48：backfill 非玩家守軍合計 39600，疊上玩家城後剩 11390（差額是被玩家城覆蓋的城的 backfill 守軍）。
- 同季非玩家守軍：重置前 12240，重置後 11390，淨 −850。
- seed 1 季 56：backfill 39600，寫回後非玩家守軍 4200。
- 判定：這是「清空後重建全圖」的路徑，不是誤寫到玩家城以外的城。但它會讓非玩家守軍改成依兵力重配，不保留重置前的數字。這是設計還是缺陷，請 T 決定。

## 未完成
- 未量 _resetWorldTruth 與 _restorePlayerCities 以外的季內步驟的 military。
- 未量 seed 1 的重置前非玩家守軍總數（只有 seed 2 的 12240）。
