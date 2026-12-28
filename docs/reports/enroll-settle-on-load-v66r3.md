# 入學併寫＋讀檔補跑季末（fix.patch）
套用基底：fe7aeec738 套 mailbox `v66-on-fe7aeec738-r3.patch` 之後（已 `apply --check`；不是 a674ff940545）。無實機、無引擎。
## 1 入學白扣令
- 重現：扣令後、寫紀錄前只要別處存一次檔，該筆＝令少 1、無紀錄；讀回重按再扣（測試用插入的存檔模擬，未指認線上是哪個來源）。
- 修法：入學期間 `holdActionSaves({passCommandWrites:true})`，只有 save.write 那筆寫出；寫失敗照舊回報、撤任務、退令。紀錄落盤後的畫面錯誤不再退令（原會留下「有紀錄沒扣令」）。
- 名冊另寫 localStorage、不受壓存檔控制；入學過程名冊 0 寫入（有測）。壓住沿用 15 秒上限，超時會放行（該情況仍可能半套）。
- **已經被白扣的舊檔不補償。**
## 2 讀檔進大廳補跑季末
- 讀檔後、掛面板／開大廳前呼叫 `catchUpSeasonEndOnLoad`（沿用 settleMissedSeasonEnd）；沒漏不跑；設定載入逾時 15 秒或丟例外只記警告，下次換季前仍補。
- 順序：補跑 → 掛面板 → restoreUnfinishedCeremony → retryYearEndReward。補跑不改典禮紀錄、榮譽牆、年份（有測）。舊格式「結算了、典禮沒走完」的年帳會晚於發薪補做（讀碼判定分數用存檔值，不受影響）。
- 與正常換季的差異：讀檔的登入派遣糧草先入帳才發薪。補跑無季報摘要。LobbyScene 接線只有原始碼測試，沒實機。
## 驗證
tsc test 0 錯；assets/scripts TS2304/2552=0；全套單元 24300 過、4 略過、0 失敗；tools_node/run-tests.js 驗收通過。
未動：禁改清單、存檔欄位／版本、價格、RuleVersion、翻譯、戰鬥、台詞。新測試：AcademyEnrollAtomic、SeasonEndLoadCatchUp。
