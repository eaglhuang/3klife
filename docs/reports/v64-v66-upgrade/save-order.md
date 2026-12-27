# 換季先寫檔、賞賜與四件事後入帳（只寫方案；行號＝f0ce4aab39）
## 現況時序
1. GameSession.ts:10018 壓住存檔 → 整季結算（記憶體）→ :10219 放行 → :10223 **寫檔①**（已是新年度）。
2. :10246 發 YearEnded → LobbyScene.ts:9817-9819 → LobbySeasonPanels.ts:305 settleYearEndReward。
3. GameSession.ts:12196 記典禮分數、年收入歸零、**寫檔②**（不等）→ reward.claim → YearEndCeremonyReward.ts:86 **寫檔③**。
- 現碼：①～②間被殺，賞賜不補（沒有上年分數）；②～③間被殺，進大廳會補送。四件事要看完典禮才做。
- 套 cer/fix.patch 後：②壓到③一起寫，①之後任一刻被殺，檔裡該年賞賜與四件事全無、不會自動補。
## 方案 A：併一筆
- GameSession 加「歲末結算掛勾」，在 :10219 放行前 await（分數、claim、四件事），由寫檔①一起落盤；大廳註冊掛勾。
- YearEnded 監聽改成：已有 yearEndSettlementOf(該年) 就不重算（否則收入已歸零，重算出較低名次，顯示金額錯）。
- 風險：動換季主流程；claim 卡超過 15 秒（:11654 計時器）會先寫半套；掛勾丟錯要吞掉，不可讓季推不動；沒註冊掛勾的入口照舊漏。
- 改動面：GameSession、LobbySeasonPanels、LobbyScene＋測試。
## 方案 B：載入時用既有資料判斷並補做（不加欄位）
- restoreUnfinishedCeremony 多一條件：ledger.currentYear == 現年-1、lastCeremonyScore.year（無則 0）< 現年-1、榮譽牆沒有該年
  → 用 yearEndScoreInputs() 重算，走 fix.patch 的 settleBooksAndReward(現年-1)。fix 是單筆寫入，此狀態＝整年沒做。
- 風險：分數用被殺當下資料重算，年收入含寫檔①前的季首收入，名次可能略有差；須排在任何戰鬥與季末補跑之前。
- 舊檔：帳本落後 2 年以上（如本測試 late：帳本 1、現年 11）不會誤補；第 2 年、帳本 1、從沒結算過的舊檔會補發一次第 1 年賞賜。
- 改動面：只動 LobbySeasonPanels（＋YearEndSettlement 一個判斷函式）＋測試。
## 建議
採 B，與 fix.patch 同批進：面小、不碰換季順序、任何殺點都涵蓋。A 留到之後有需要「零差異分數」再做。
先補三案測試：①後殺掉重開會補一次；再重開不重做；帳本落後多年的舊檔不補。
