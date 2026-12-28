# 借調補缺＋親自指揮奪回寫城名（底 v66-r35 ab96c46db1）
套法：`git apply docs/patches/borrow-retake-r35.patch`。
①借調：`cityScreen` 轉 `move`；`officerChangeCheck` 帶 `move=true` 可從他城調來並清原職，沒帶照舊。畫面按鈕未接，見 `borrow-entry-howto.md`。
②親自指揮奪回失城：結算寫「奪回了{城名}」（沿用 `ui.rival.ux.won_retake`，無新翻譯鍵），其他占城仍寫「攻下{城名}」。
驗證：tsc 0 錯；相關 suite（含 I18nMissingKeys、UiSelfDrawGuard）87 過 0 敗；resource／api bypass 通過。未目視。
