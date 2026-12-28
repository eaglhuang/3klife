# 重新開始提示：介面與判斷說明（r35 fx7 任務③）

未改任何畫面檔（重新開始確認窗 ui/dev/SaveRestartDialogs.ts 與設定頁屬 UIUX 組，本次不動）。

## 判斷函式
- 檔案：`assets/scripts/core/services/RestartHint.ts`
- `restartHintKey({ hasSave, cloudSyncOn }): string | null`
  - `hasSave` 為 false：回 null（沒有進度，不需要重新開始）。
  - `cloudSyncOn` 為 false（單機，沒有同步伺服器）：回 null。
  - 其餘：回 `save.restart.hint.no_transfer`。
- `cloudSyncOn` 來源：`SyncManager.isServerConfigured()`（與 CloudSaveSync 的判斷相同）。
- `hasSave` 來源：`PlayerSaveService.describeCurrent()` 有值即 true。
- 備援文字：`RESTART_HINT_FALLBACK`（繁中「新局暫時不能換手機帶走。」）。

## 畫面接法（給 UIUX 組）
- 位置：重新開始確認窗，放在內文（`save.restart.confirm.brief`）下方一行，字級用次要字。
- 只在 `restartHintKey(...)` 不為 null 時顯示；為 null 整行不出現，不留空白。
- 文字取 i18n 鍵 `save.restart.hint.no_transfer`，缺譯才用備援。
- 翻譯申請：`i18n-requests/PROG-2-fx7-restart-clear.json`（已列 1 條，maxWidth 20）。

## 注意
- 判斷依據是我對需求的理解：「新局」以重新開始後的新局為準，只要有雲端同步且有存檔就提示。若隊長要「只有目前這局是新局（isPristineSave）才提示」，改 `restartHintKey` 一行即可，並需補測試。
- 未改主翻譯表 `assets/resources/i18n`。
