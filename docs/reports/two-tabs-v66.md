# v66：同一玩家開兩個分頁（底 1434115db4）

## ① 實測現況（headless，非瀏覽器）
- 主存檔：已有保護。`PlayerSaveService` 版本戳比對與寫入在同一交易（`_writeMain`／`IndexedDbAdapter.setIfMatches`）；舊分頁存不進去，`SavePausedHint` 蓋「另一個分頁有較新的進度」。`tests/SaveMultiTab`、`SaveStaleOnReload`、`SaveStaleBlocker` 已測。凍結後恢復：寫入時一樣比對，資料安全；但要到下次寫入或開戰才知道自己落後。
- 戰鬥暫存：**有漏洞**。落後分頁回大廳檢查會清掉另一分頁的暫存；開新戰會清暫存並搶走 `.owner`，另一分頁那場打完不入帳。

## ② 修法 `docs/patches/two-tabs-resume-v66.patch`
大廳檢查、開戰、再戰前先比一次版本戳；落後就不讀、不清、不搶。不加存檔欄位或鍵。

## 剩下的窄縫
另一分頁還沒寫過任何一次存檔時（版本戳沒變），兩頁誰都不算落後：仍靠既有的 `.owner` 分頁鎖。

## 驗證
型別 0 錯、守門 0、全測只剩缺圖 5 紅。真瀏覽器兩分頁、手機背景恢復未驗。
