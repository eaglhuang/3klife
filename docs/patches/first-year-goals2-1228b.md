# 第一年目標第二輪＋冬夜襲調整（1228b）

底：cloud/stack-1228-b a59528aaec ＋我方六支第一年改造；本支 commit 0b4d2abc94。未 push。

## 做了什麼
- 夜襲：sortieFoodFloor 20→40；仍是 5 回合、守住就贏。戰鬥小牌寫「守到第 5 回合」，數字取 protection.turnLimit；黃巾關仍寫「撐過 10 回合也算守住」。
- 夏-1（y1_first_affairs）：夏天起打工，或練習不失手一次；不看等級。春天一般打工、練習不再勾掉它。
- 行會雜差（guildErrandDone，只認當季）：現有表沒有獨立雜差步，沒新增；春季就近接「學一門手藝」，夏季接「打工練手藝」。
- 夏-3 熟識維持 20，不擋換季。秋-1 指引改「回大廳按『出征』」。
- 翻譯：i18n-requests/PROG-first-year-goals2-1228b.json（4 鍵；舊的三個 action 鍵停用）。

## 取捨（待確認）
- 夏天沒練成，秋冬練成仍可補（沿用「欠的可補」），不做成只限夏季。
- 「練成」解讀為練習結果非 fail，或打工完成一次。

## 驗證
- tsc 0 錯。FirstYearWalk／SpringStreet／SeasonTask／WinterRaid／SortieFood／YellowTurban／StageProtection、TurbanHoldLabel、Year1*、LifeWork、I18nRequests 等相關套件通過。
- I18nPermission 1 項紅（疊層既有的 battle.* 鍵，本支未碰主翻譯檔）。
- 未實機、未跑全套、夜襲勝率未重量（軍糧只增不減）。

套用順序：接在 winter-raid-1228b 之後（底 a59528aaec）。全套（七支疊起）23298 過／2 紅：共用規則指紋（需升版，來自前面幾支）、tally_frame_white 缺檔（既有）。
