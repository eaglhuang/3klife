# 盟友兩難（ally-dilemma-entry-1231i.patch，取代 1231f）

底 cloud/stack-1230-a 3afd2d32f3（fe7aeec738 也套得上），**未套 r6**。開關 `ALLY_DILEMMA_FEATURE` 預設關。

- **入口**：開關開時，大廳出征「更多 → 邀請援軍」照常邀請後，另開四步示範窗（請援→表態→邦交增減→結果），走共用 `uiConfirm`。示範用固定邦交值，不讀寫存檔。改了一個現有檔：`LobbySortieSetup.ts`。
- **接線函式**：`sendAllyAidRequestWithDilemma`，尚未被正式流程呼叫。
- **翻譯申請**：`i18n-requests/1228-c-ally-dilemma.json`（台詞 10 句＋示範文字 7 句，附繁中後備）。
- **測試**：型別 0 錯；`I18nMissingKeys`、`UiSelfDrawGuard` 通過；全套 24078 過、6 紅（5 缺圖、1 是我改到邀請鈕寫法），修正後該測試單獨通過，修正後沒再跑全套。真 Cocos 沒看過。

## 送裁（要有才能變成真功能）
1. 存檔只有各勢力「對玩家」的邦交，沒有勢力之間的邦交。要用什麼判定「盟友和敵方也有盟約」？新增存檔欄位，或寫死資料表？
2. 邀請當下 `inviteAllyAid` 不知道敵方是誰，要把敵方傳進去，或改到開戰時（`takePendingAlly`）判定。
3. 兩難的邦交增減要不要真的寫回盟友邦交。
