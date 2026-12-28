# 雲端測試驅動（備份）
腳本內寫死當時的工作路徑（變數 S），換機器要先改 S。需要共用的 node_modules。
- 中途關掉：int/mkdrv.py 由 rerun/lib/TenYearPlayDriver.ts 生出 tests/zzIntDrv.ts → n2/patch.py → n2/bind.py（讀檔後綁任務錢包，不可省）→ n2/run.sh → n2/sum.py。
- 有 holdActionSaves 的版本：打工台與年度目標的相依要補傳 hold／holdActionSaves。
- 換存檔：swap/run.sh <SHA|工作樹>；存檔用 swap/gen.sh 重產。
- 單一套件：harness/ord.sh <標籤> <套件名>。
