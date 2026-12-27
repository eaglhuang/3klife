# 食肆／茶館消費：心情與當季次數不進存檔（底 b1f8537bde，檔案在 b49e44fe5）

## 結論：屬實
花的銀兩有存；加的心情和「這季來幾次」只在大街畫面的記憶體。不用關分頁，離開大街再進來就歸零。
結果有兩個：心情白花（沒了）、每季上限可無限重置（能繼續花，換來的心情一樣留不住，所以刷不到好處）。

## 行號（assets/scripts/ui/life/cocos/LifeProtoScene.ts）
- 713 `consumeCounts = new Map()`、728 `states`：畫面物件欄位。
- 979 進街時 `states = defaultStatesFromRoster(...)`，沒有從存檔讀心情。
- 3886～3911 `consumeAtVenue`：銀兩走 `services().wallet`（有存），3907／3908 只寫上面兩個欄位。
- 同樣不進存檔的還有：聽書次數（5963～5975，和上面共用 map）、烹飪小遊戲加的心情（6012）、劇情加的心情（1831）。

重現：`docs/patches/life-shop-reopen-test.patch`（`tests/LifeShopConsumeReopen.test.ts`，綠＝現況仍歸零）。

## 修法（要新存檔欄位，沒有改，請總PM 裁）
選填欄位，例如
`lifeStreetDay?: { season: number; visits: Record<"武將|店", number>; mood: Record<武將, number> }`
- 次數：只留當季；換季清掉。
- 心情：進街時用它蓋掉預設值；夾在 ±50（現有 `clampMood`）。
- 消費時用同一筆寫入（扣款、次數、心情；`holdActionSaves` 包住）。
- 舊存檔沒有欄位＝照現況；要同步加進伺服器同步白名單。

不建議借用 `paidFeatureQuota`：它是按登入日重置，不是按季，語意會錯。
若不想加欄位：可把消費按鈕的提示改成只說當下效果，但銀兩照扣，問題仍在。
