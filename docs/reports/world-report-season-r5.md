# 本季戰報挑選（WorldReportSeason）

來源：origin/feat/world-event-show-1225 的 b031849087。底：5ba33246b0（r5）。

## 做到哪
- 新增三檔：assets/scripts/core/world/WorldReportSeason.ts、同名 .meta、tests/world/WorldReportSeason.test.ts，內容照原提交。
- 測試 world/WorldReportSeason：9 過、0 跳過。
- 對該測試檔做 tsc --noEmit，輸出中沒有 WorldReport 相關錯誤。
- .meta 的 uuid 在 assets 內不重複。
- 沒動既有檔案（含存檔版本、價格、主翻譯檔、RuleVersion、學府四類），沒 push。

## 差什麼
- 未接線：pickSeasonReport 目前沒有正式碼呼叫。何時跳出、用哪個畫面、每季只跳一次的記錄方式尚待決定。
- 只跑了上述套件，沒跑全套，也沒進遊戲驗證。
- 檔內註解提到的事件種類差異（分支與雲端的 WorldEventKind）照原文保留，未另行核對雲端。
