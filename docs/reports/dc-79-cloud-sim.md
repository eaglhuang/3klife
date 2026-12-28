# dc-79：v66 全開關 10 年模擬（品質驗證）

底 `cloud/v66-r35`（ab96c46db1）。腳本：`docs/patches/dc-79-cloud-sim.patch`（`tools_node/cloud-sim/`），`sh tools_node/cloud-sim/run.sh 10 <輸出目錄>`。以 `tests/TenYearPlayDriver.ts` 為底加隨機動作與不變式檢查。

## 跑了什麼
5 個種子×40 季，全部走完（沒卡住），並行 2 個，每個 6～8 分鐘（做不到「約一分鐘」，一年就要 30 秒以上）。種子 1～4 第一年新流程，種子 5 舊流程。

開關（全部同時開）：aboutYouFirst battlePerf battleResume bondCeremonySeen cityTribute commandRating eventLines falseIntel fameUltimate firstYear gearBind gearDrop gearLook giftHint heirArts idleHints instructorAlbum intelEcho intelForecast keepsake lateWorldEvents meritBadge moraleWarn mount openingStory ownerChangeFx personalSortie powFour prisonerGear restoreOwners rivalGrowth rosterChips sandtableV2 sortieNamePick statMerge treasureCodex troopCommand worldDigest worldSeasonReport worldTableOn yearWrap battleWeatherShared。
沒開：qa*、*Demo（塞假資料的驗收捷徑）。

## 實際發生次數（5 個種子合計）
抓俘虜 400；處置 勸降 129／關押 121／斬首 141／放走 145；送禮 99；監獄 探望 27／招降 34／釋放 39／贖金 28／斬 24；改當教官 6；派官 374；自動任命 79；打探 197；升城 9；收馬 31；配馬換馬（呼叫）200；卸馬 50；回覆商隊 5；守城應戰 2；年終守城 46；出征 83；戰果 勝 58／敗 71（含刻意一回合撤退）；上街 200；生活圈活動 200；閒置提案 320；派遣 200；結緣 21；媒人 1；入學結業 30；重開讀檔 50；開場故事卡 rescue／invite／letter 各 4、together 2、ready 有出。

**0 次（沒驗到）**：
- 結盟回覆、提親聯姻：邦交一直太低（大量斬首），沒觸發。
- 親自指揮：雙方都是 AI 代打，無法模擬真人下令。
- 勸教官上陣：好感沒到 70。
- 送禮他國：沒有外交拜帖道具。
- 守城「不應戰」：年終守城沒有「拒戰」選項，只有沒人可派才算放棄；諸侯來攻只出現 2 次且都應戰。

## 結果
四類裡沒看到：遊戲邏輯丟例外、卡住、NaN／負數、同一人兩處、官職一人兩職。

### 請裁（沒改程式）
1. **存檔持續長大**：10 年約 160KB → 690KB（直線）。主要是 roster 65→260KB、gachaMentorJournal 15→124KB（每次抽卡整份武將資料一直附加、沒有上限）、generalMind 8→99KB、journalEntries 4→58KB。建議先給 gachaMentorJournal 與 journalEntries 上限。
2. **讀檔前後不同：同名卡**（每個種子每年幾乎都有）：抽到同名卡、還沒在跳窗選「升星／復生」就存檔，讀檔會自動拿去升星（`_settleStarUpStock`，註解寫明是刻意的）。玩家等於失去選擇，請確認。
3. **讀檔前後不同：一次**（種子 5，舊流程 Y1）：`child_starter_seedling.mentorIds` 存檔前沒有、讀檔後是 `["sun-ce"]`。可重現（TEN_FY=0 TEN_SEED=5），來源還沒查到。

### 腳本自身的限制（不是遊戲錯）
- 彈窗與畫面是替身；有一條跳窗路徑在假節點上丟 `host.on is not a function`（`UiKitNodes.uiLifetime`），已接住繼續跑，沒有逐一確認是哪個畫面。
- 重開讀檔＝新的 GameSession 讀同一份存檔，不是重開整個程式。
- 數值檢查只看存檔快照與主要資源，不看平衡。

小錯沒有找到可直接修的，所以沒有附修正。
