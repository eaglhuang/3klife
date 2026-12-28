# dc-51 寶物圖鑑接進現行背包（BAG-08）

## 取得紀錄欄位
存檔裡有現成欄位 itemAcquisitionLog，所以沒有停下，也沒改存檔欄位或版本。
限制：紀錄只留最近 200 筆（所有道具共用）。次數可能偏低；寶物用掉且紀錄被擠掉後，會變回「還沒拿到過」。

## 做了什麼、接在哪
- 預覽版加 ?treasureCodex=1 才開（預設關）。大廳 LobbyStorageModel.bagHostOf 才提供圖鑑資料。
- 背包「寶物」頁籤多一顆「寶物圖鑑 x/y」鈕（ui/kit mountUiButton），沒持有任何寶物也看得到。
- 按下開 ui/kit 彈窗：曾取得與否、手上幾個、紀錄內累計幾個、取得管道。
- 改 BagFlow／BagModel／BagLayout（留位置）、BagPage（掛鈕與彈窗）、TreasureCodex（開關函式）。
- 新檔 coreux/TreasureCodexText.ts、TreasureCodexPopup.ts（沒建 .meta，需由 Cocos 產生）。
- 新字在 i18n-requests/dc-51-treasure-codex.json；關閉沿用 common.close。沒接 ItemBagController。

## 沒做到
- 沒在 Cocos 實機或瀏覽器看過畫面；鈕的位置只有版面檢查與替身節點測試。
- 目前寶物分類只有「傳家寶物」1 種，圖鑑很薄。
- 紀錄上限沒處理；要永久保留「曾取得」得加存檔欄位，需另外裁決。

## 四題自查
- 有得選：弱。只能開或關，沒有取捨。
- 有回應：有。拿到後由 ◇ 變 ◆，鈕上數字更新。
- 接得上：有。用既有取得紀錄，戰利品與俘虜寶物入庫都有記。
- 可調：開關可關；取得管道文字在 TreasureCodexText 的表裡；寶物清單跟著道具表。

## 驗證
- 聚焦：TreasureCodex 12/0、CoreUxBag 13/0、LobbyStorageWire 5/0、UiKit 12/0。
- ItemBagController 11/0、ItemBagTabs 5/0、ItemBagView 4/0、BagDomain 4/0、CoreUxWarehouse 11/0（最後加測試前跑的）。
- I18nMissingKeys、UiSelfDrawGuard、ResourceBypassGuard、IterableSpreadGuard 全過。
- check-ts-syntax 通過；i18n-requests-check exit 0；tsconfig.test tsc 0 錯。
- 全檔型別檢查 357 錯，不是指定的 356。用同一基底提交的乾淨匯出另跑也是 357，逐行比對相同（比對在加最後一個測試前）；最終版仍 357，沒有本次檔案的錯。
- check-resource-bypass、check-api-bypass exit 0（與 dc-46c、dc-49 疊在一起跑）。整套依指示由隊長跑。
- 套法：`docs/patches/dc-51-treasure-codex.patch`，底 r13＋dc-43～46b＋dc-48。
