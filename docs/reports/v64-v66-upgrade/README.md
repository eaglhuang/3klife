# v64 直接升級測試（跳過 v65）
`./run.sh <SHA>`　結束碼 0 過／1 違規／2 執行失敗。一次只跑一個 node 行程，約 1 分鐘。
- `WORLD_ON=1`：臨時樹把 worldTableOn 改成 true（SHA 預設關時用來驗天下欄位）。
- `NO_CEREMONY=1`：不套 ../cer/fix.patch、不跑典禮補做檢查（套不上的 SHA 對照用；否則套不上＝結束碼 2）。已含修法的 SHA 會自動略過套用。
- 流程：讀入／存／再讀／換季／續玩 8 季／存再讀；主流程不套 patch，patch 只在最後的典禮檢查套（臨時樹，結束即刪）。
- 判定：讀存階段任何非空鍵/列消失或筆數變少；換季後名冊、虎符、裝備列、家族成員、領獎記號、榮譽牆 ID 變少；頂層欄消失；worldTableOn 時城數不足或有無主城。
- 存檔 saves/：start／mid／late 取自 ../v65a（v64 產出；late 的虎符、裝備、部分俘虜紀錄為腳本補入）；cer 由 `./gen.sh` 用 ae06a01459 產出（戰功為腳本記入）。
- 限制：無引擎；直呼 session.advanceSeason（歲末賞賜走 settleYearEndReward），不走大廳按鈕、守城、季末掛單與發薪。
- 依賴：$SCRATCH/harness/tscache.js、$SCRATCH/3klife（可用 REPO= 覆蓋）。結果在 o/<sha>/result.txt。
