# 天下季報接入口（r6）

## 怎麼開
預覽版網址加 `?worldTableOn=1&worldSeasonReport=1`。兩個都只在預覽模式有效，預設關。
`worldSeasonReport=1` 開入口；戰事資料要 `worldTableOn=1` 才有，少了它只會看到「本季沒有戰事」。

## 玩家步驟
1. 用上面網址進大廳，推進一季（戰事紀錄不存檔，重新整理後要再推進一季）。
2. 按大廳左側「圖」鈕（直式在上方地圖圖示）進天下大地圖；換季戰事演出若跳出，點畫面看完。
3. 按「天下季報」（橫式在右上，直式在底部），看「本季大事」與「其他戰事」，按「返回」收起。

## 改了什麼
- 套 world-season-report-r5.patch；pickSeasonReport 參數型別放寬，接得上雲端事件型別（挑選邏輯沒改）。
- 旗標 `worldSeasonReportOn()`（WorldReportFlags.ts）；大地圖沿用原本的戰報鈕位置，直橫共用一顆 mountUiButton。
- 彈窗走共用閱讀頁（mountUiPopup／mountUiButton）：WorldSeasonReportPopup.ts、WorldSeasonReportReading.ts。
- 旗標開著時，「天下季報」取代原「戰報」鈕（WORLD_REPORT_ENABLED 仍是 false）。戰事演出中該鈕會隱藏。
- 翻譯申請：i18n-requests/world-season-report-r6.json 與 .translations.json（四語）。折損沿用 world.report.losses（未在本次申請內）。

## 驗證
- 套件綠：world/WorldSeasonReportEntry 3、world/WorldReportSeason 9、I18nMissingKeys 4、UiSelfDrawGuard 4。
- 型別放寬前另跑過綠：world/WorldReportModel、WorldMapInputStop、WorldMapPortraitHome、WorldMapTopBarRaster、WorldMapBackdrop1225、WorldTableS0。
- tsc：專案既有 372 個錯，套用前後清單相同；TS2304、TS2552 為 0。暫時 tsconfig 已刪。

## 待裁
- 「每季只跳一次」的自動彈出需要存檔欄位，沒做；目前只能手動打開。
- 要不要正式上線（旗標預設開），以及是否與原「諸侯戰報」合併。
- 戰事紀錄不存檔，讀檔後本季季報是空的。

## 沒做到
- 沒進遊戲實看（版面、直橫式位置、彈窗層級都未驗）。
- 新增的 .ts 沒有 .meta（依規矩不自產），需由 Cocos 編輯器產生；WorldReportSeason.ts.meta 來自 r5 補丁。
- 沒跑全套測試，沒 push。
