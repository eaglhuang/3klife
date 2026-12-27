# v66：存檔失敗要讓玩家知道（底 1434115db，兩支可疊）

## save-failed-notice-v66.patch（①②）
- 換季寫檔失敗：季末步驟照常跑完一次（在記憶體），跳「已換季但還沒存好／再存一次」；存成一次就完整落盤，發薪不重複。存好前再按換季（含快轉）會先補存，仍失敗就不推進。關掉重開則整季從上一季重做。
- `void this.save()` 全部改走 `_saveQuietly`；任何寫檔失敗亮常駐提示，下次成功自動收掉。
- 新檔 `ui/components/SaveFailedNotice.ts`、`tests/SaveFailureNotice.test.ts`。

## save-volatile-guard-v66.patch（③④）
- 原生版／無 IndexedDB：進大廳提示一次「不會保存」；QA 暫時狀態不提示。
- 名冊讀取、抽卡模式／自動補款、SyncManager、初訪提示、打工示範旗標、ServerLink 的本機讀寫補 try。
- 新檔 `ui/components/VolatileSaveNotice.ts`、`tests/StorageGuard.test.ts`。

## 新句子（i18n-requests，使用者未看過）
ui.save_failed.hint／season_body／retry／saved、ui.save_volatile.body。

## 驗證與沒驗
型別 0 錯、守門 0；①②單獨與兩支疊加的全測都只剩缺圖 5 紅（③④沒有單獨跑全套）。假 storage 丟 QuotaExceededError。引擎、瀏覽器、真機、畫面位置未驗；新 .ts 無 .meta。
