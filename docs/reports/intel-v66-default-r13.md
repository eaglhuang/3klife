# 情報 25／60／120 轉預設＋兩欄只存本機（裁決 2／3／15／16）

底：r13（`fbad04cdd9`＋r13 補丁）。套 `intel-v66-default-r13.patch`。全套 24646 過、0 紅、4 跳。沒實機看。

## 價格（2／16、15）
- `intel-purchase.json` 改成 25／60／120；補差額、沒新內容不收、直接買 60 沒方向只收 25 都是預設。
- 刪掉：`INTEL_PURCHASE_CANDIDATE`、`?intelPrice=v2`、舊的不分欄「說不準」判定與 `kinds` 檔。舊價 50／150／400 沒有別人用。
- 補差額有預設路徑測試（`IntelShop`：35／60／95，不再帶任何旗標）。
- **打聽消息入口本身仍是 `?intelForecast=1` 預覽旗標**；裁決只講價格，沒有打開入口。v66 要正式打開請另裁（假消息、情報呼應旗標也沒動）。

## 存檔（3）
- 選填 `intelBought`、`falseIntel`；只留本機（`IntelSaveHeldBack`，接進 ServiceLoader 的清單）；伺服器不動；版號不動。
- 同步衝突時只從同一份存檔（`npcPlayerId` 相同）補回，避免帶到別局。
- 扣款和記帳用 `holdActionSaves` 併成同一次存檔。
- 換季清掉；讀檔只收「下一季」的；壞資料逐筆丟。
- 測試 `IntelSave`：舊檔照讀、存→重開仍在、換季清掉、壞欄位不擋讀檔、送出內容不含兩欄。
- 已知：存的是當下語言的句子，同一季內換語言，重看仍是舊語言。
- 舊草案 `intel-save-fields-draft` 作廢。
