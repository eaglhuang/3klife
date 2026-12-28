# 外交拜帖錦囊（預覽版 ?diploLetter=1，預設關）｜基底 cloud/v66-r38 235f2a6e09
- 套序：docs/patches/diplo-letter-r38.patch，再套 docs/patches/diplo-letter-ui-r38.patch，再套 docs/patches/diplo-letter-envoy-r38.patch。
- 年終固定 1 份：第一年冬季換年自動入包，與換季同一筆存檔，未加存檔欄位。
- 使者那份：年份＋本局固定 id 決定該年中不中（0.5）與中籤季（第一年限 2～4 季）；只有中籤季有使者新上門（求盟或商隊提議；上季留著沒回的不算）才送，一年最多一份，讀檔不重骰。
- 沒有做「沒使者就順延同年下一位」：順延要知道今年送過沒，既有存檔只有發放紀錄（rewardMeta.grants，僅留 200 筆，抽卡等都會佔用，同年可能被擠出而多送）；道具取得紀錄同樣只留 200 筆且沒有年份，提議欄位只存目前待回覆與冷卻季，推不出。故中籤季沒使者就當年不送，實際送出機率低於 0.5。
- 使者版驗證：tsc 0 錯；拜帖兩組、外交畫面、他國事件與提議、I18nMissingKeys、UiSelfDrawGuard 共 57 全過；resource-bypass、api-bypass 通過。
- 送禮：開關開且手上有錦囊時，按送禮先出確認窗（只送禮／附上拜帖錦囊／關掉），顯示剩幾份、1000 金、交情增量；原本送禮沒有確認窗，本次用 ui/kit 彈窗新增。
- 扣款：錦囊、黃金、邦交同一筆存檔；連按只算一次；黃金不足時送禮卡照舊寫原因、不開窗；本季附滿 2 次時附錦囊鈕寫原因。
- 開關關時送禮畫面與流程不變。沒有目視（未實機看過確認窗版面）。
- 驗證：tsc 0 錯；相關 suite 1000 全過（含 I18nMissingKeys、UiSelfDrawGuard）；resource-bypass、api-bypass 通過。文字需求 i18n-requests/1228-f-diplo-letter*.json。
