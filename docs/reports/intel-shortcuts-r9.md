# 情報結果的下一步捷徑（r9）

底：v66-on-fe7aeec738-r9。先套 `intel-v2-delta-r8.patch`（r9 還沒含，已確認可套），再套 `docs/patches/intel-shortcuts-r9.patch`。開關同打聽情報（`?intelForecast=1`）。

- 結果彈窗改用 `mountUiPopup`：下方「準備防守」「去外交」，可放假消息時再多一顆；關閉走右上角或點外面。
- 「準備防守」＝關外交頁、開現有的**內政**畫面（沒找到專用的布防畫面）。
- 「去外交」＝留在外交頁、這位諸侯預選「送禮」（打聽本來就在外交頁）。
- 新鍵 `ui.intel.go_defend`、`ui.intel.go_diplomacy` 在 `intel-shop-1228` 申請檔。沒有新規則。

驗證：全套 24502 過、0 紅、4 跳；型別無新增錯。沒在瀏覽器看過彈窗版面。
