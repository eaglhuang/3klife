# 情報購買 r5（部分移植，2026-12-28）

## 做到哪
- 來源：origin/feat/intel-forecast-popup（PR #3677，含 #3671）。原分支未動，未 push。
- RivalDiplomacyController.buyIntel(rumor／scout／spy)：先檢查勢力（不扣款），通過才扣銀兩。
- 預設關：沒有傳入 deps.intel 時什麼都不做、不扣款。
- GameSession 加兩個唯讀 getter（worldStageSave、nextSeasonIndex）。
- INTEL 四語系分檔加字串，ja 衝突已解（intel.season 保留底版寫法）。
- 存檔版本、價格、主翻譯檔、RuleVersion、Academy 相關檔案未動。

## 怎麼開
目前玩家開不了：畫面沒有接。接畫面時傳入
    locale: () => services().i18n.locale,
    intel: {
      pay: async (amount) => (await services().api.cmd('wallet.spend', { currency: 'silver', amount, reason: 'INTEL' })).ok,
      save: () => services().session.worldStageSave,
      nextSeason: () => services().session.nextSeasonIndex,
    }
並以開關決定要不要傳。開關本身（網址參數或其他）還沒做。

## 差什麼
1. 現行外交畫面是 DiplomacyPage（經 LobbyRivalWire 開啟），不是 #3677 改的舊版面。三顆打聽鈕與結果顯示要在新頁上做。
2. 開關未做。
3. 預測彈窗（IntelForecastPopup）沒搬：它依賴舊版 SeasonNewsPopup 的顏色與版面常數，底版已改用共用閱讀頁。
4. 舊版面 JSON、LobbyScene 接線沒搬（原因同 1）。
5. ui.rival.intel.unavailable／no_silver 兩句只有繁中備援，其他語系的字串未加（不動主翻譯檔）。

## 驗證
- IntelService 11 過、RivalDiplomacy 6 過。
- 新的 buyIntel 流程（先檢查後扣款）沒有專屬測試。
- 型別檢查逾時中止，沒有結果。
