# 換存檔驗證（v64 舊檔 → 目標程式）
`./run.sh <SHA|工作樹路徑>`　結束碼 0 過／1 違規／2 執行失敗；約 10 秒。結果在 o/<sha10>/result.txt。
- 每份存檔：讀入→存→再讀→存，逐欄比 player.save、記憶體快照、store 其他鍵、localStorage（player.save.rev/bak、savedAt 不比）。
- 允許變動清單在 check.py 的 ALLOW（含原因 檔:行；行號以 06a22a21c 合併樹=A、r4 樹=B 為準）。清單外一律違規。
- 舊流程斷言：isReworkSave/isCivilianYear/_firstYearRework 為否、seasonGateStageId 為 null、hasMetAmi 為是、寫出無 firstYearRework；主將可出戰、v64 可出戰者仍可出戰（checkSortieDeployable、isReworkSortieBarred）。
- saves/：y01、y01-defense（年終守城已開打未結算）、y05、y10、y30（檔內是該年當下：Y1S3、Y1S4、Y5S1、Y10S1、Y30S1）。run.sh 只讀不重產。
- `./gen.sh` 重做 saves/（ae06a01459 真流程玩 30 年 driver＋swap.ts 的 enrich；約 5 分鐘；`SKIP_DRIVE=1` 只在 raw/ 還在時可用）。
- 真流程：子女（生育）、配偶（媒人）、抽卡保底、月卡（session API）、受傷（recordBattle 低血量→壽命上限減 1）、待領師傅抽卡。
- 腳本加工：抽卡金幣加發、待領師傅抽卡內容、傳道紀錄 legendaryMentoringUsedIds 直接寫入。
- 做不出：師徒關係（MASTER_STUDENT 只有顯示用，存檔型別不收）；打到一半的戰鬥快照（v64 沒有接續功能）。
- 依賴：$S/3klife（REPO= 可覆蓋）及其 node_modules、$S/harness/tscache.js、$S/out/v64/OldSaveGen.ts（僅 gen.sh）。無引擎、無 UI；不含換季續玩。
