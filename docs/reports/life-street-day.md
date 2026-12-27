# 食肆／茶館次數與心情進存檔（總PM 裁定）

底：fe7aeec738＋v66-on-fe7aeec738-r2.patch。補丁：`docs/patches/dc-21-life-street-day.patch`。

## 做了什麼
- 選填欄位 `lifeStreetDay?: { season, visits: {人物: {店: 次數}}, mood: {人物: 加量} }`；版號不升。沒去過就不寫欄位。
- 進食肆／茶館消費：扣款、次數、心情寫在同一筆。聽書次數也存（原本同一張記憶體表）。
- 換季：舊季紀錄當作沒有。進街時只把「店裡加的量」疊回預設心情。
- 新檔：`assets/scripts/core/life/LifeStreetDay.ts`。

## 保留清單（請併入時看一下）
- `FuMergeMigration` 改名清單、`server/schema/sync06-patch-whitelist.ts`（含型別；伺服器未部署）。
- `tests/SyncServerRoots.test.ts` 的 `NOT_SENT_TO_V64` 加一項：v64 伺服器不認得，送出前濾掉。這是守門名單，測試訊息要求新欄位在此登記。
- 因此**雲端同步不帶這個欄位**，換裝置下載後本季次數歸零；本機存檔照存。
- 依指示做了存檔欄位，所以有動 `GameSession` 的存檔組裝與讀回（新增三行）。

## 測試
`tests/LifeStreetDaySave.test.ts`：舊檔缺欄位與壞值、存讀來回（扣款金額與上限）、換季歸零。
全套 24258 過、2 紅（`SeasonInterrupt` 兩項，乾淨底版同樣紅）；tsc 0；`assets/scripts` 無新 TS2304／TS2552。沒在瀏覽器點過。
