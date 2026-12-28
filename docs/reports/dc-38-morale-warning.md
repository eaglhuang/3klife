# dc-38 民心預警：畫面與純邏輯（底 v66-r9，預設關）

**全套測試未過**，見最後一節。

## 開法（僅 Creator 預覽版）
- `?moraleWarn=1`：太守府民心格下面那行，民心低於門檻時改顯示預警。
- `?moraleWarnDemo=1`：用假資料（民心 45、已連續 2 季）看警告彈窗。
- 路徑：太守府（大廳選單）。換季頁沒有做。

## 可行性與缺口
- 現值有：`cityEconomy.morale`。
- **連續季數推不出來**：沒有存歷季民心（季報的前後值只在記憶體，日誌只有文字），所以真實存檔只顯示「低於 60，小心民變」，不會跳第 2 季警告。建議欄位 `cityEconomy.lowMoraleSeasons`（換季時低於門檻 +1，否則歸零）；沒有加。
- 補救入口：減稅沒有入口、巡察只是隨機出現的任務，依「沒有就不放」，彈窗只有「知道了」。
- 門檻 60、第 3 季出事、第 2 季警告放在 `resources/data/morale-unrest-warning.json`，標暫定；民變規則本身沒有實作。
- 文字申請檔：`i18n-requests/dc-38-morale-warning.json`。新檔沒有附 `.meta`。
- 沒看引擎畫面；民心格那一行在直式可能偏長。

## 驗證
- 過：本案單檔測試 4 項、tsc 0、缺鍵／自畫／資源繞過／展開守門、語法、i18n 申請檔檢查。
- **全套沒過**：跑到一半崩掉 `TypeError: cb is not a function`。`tests/register-cc-test-stub.js` 的 `assetManager.loadAny(req, cb)` 只收兩個參數，`ResourceManager` 重試時傳四個。
  - 把改動收起來跑底版 r9，同樣崩，所以不是本案造成。
  - 一小時前 r9＋dc-36/37 在同一台跑完 24500 全過，看來跟重試計時器有沒有在全套結束前觸發有關。
  - 暫時讓替身接得住四個參數的診斷輪（已還原、不在補丁裡）跑完：23988 過、3 紅（漸層 1 項；`WorldMapEntry.ts:131` `panel.node.setSiblingIndex` 2 項）。這 3 紅沒有底版對照。
