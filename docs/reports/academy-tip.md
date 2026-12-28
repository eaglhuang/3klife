# 學府提醒（底版 origin/cloud/v66-r17 54cee8098a；指定的 3754cee809 庫內沒有，判定為筆誤）
補丁 academy-tip.patch：大廳「還在學府修業中」視窗（LobbyScene.ts:2762）與回大廳提示（:2964）依狀態附句。
條件：精力≤40%（沿用 lowEnergyRatio）提休息；學識點夠下一級學堂提升級；沒狀況不多話。新邏輯在 ui/core/AcademyLobbyTip.ts。i18n-requests＋繁中後備；數值門檻未動。
實測：紅（缺模組；帳本樣本錯 2 紅）→綠；四守門等 32/0；tsc test 0；全套 24933 過、1 紅 I18nPermission（zh-TW.json 投影鍵，未套補丁同紅）。
放不進（在四類檔，只建議，加在修業畫面才看得到）：
- AcademyWideSessionLayout.ts:150 精力行下、AcademyMobileLayout.ts:283 精力行旁：「精力偏低，先休息。」
- AcademyWideSessionLayout.ts:251、AcademyMobileLayout.ts:415 商店鈕：可升時改「商店・可升學堂」。
- 今天三件事（TodayThreeTasks.ts:43）不放：只在第 1 年，新流程學府第 2 年春才開。
沒測：實機／畫面排版（多行時改用觸控版面，未看過字級與換行）、提示停留 5 秒是否夠、提示是否提高得 A 率。
自查：有得選＝可不理、照常回學府；有回應＝狀態變了句子就變；接得上＝「回學府繼續」一鍵；可調＝比例與價格沿用資料檔，停留秒數寫在程式。
限制：玩家不回大廳就看不到。
