# 諸侯來訪寫回修正候選：搬到 r13（仍是候選，預設關）

取代 `lord-fix-r12.patch`（內容與十年數據見 `lord-fix-r12.md`，數據沒重跑）。底 r13，可單獨套，也可疊在 `intel-v66-default-r13` 上。
新增：E 線的來訪清單（`LordInteractionFlow.upcoming`）和按下後的飄字改走同一支 `linesFor`，候選模式下清單也不重列、不顯示寫不進去的項目；有測試。
驗證：兩個補丁一起全套 24650 過、0 紅、4 跳。沒實機看。
`lord-marker-order-r12.patch` 在 r13＋兩包上可直接套（只做套用檢查，沒重跑測試）。
