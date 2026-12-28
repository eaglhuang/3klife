# dc-83：存檔成長拆解與裝置容量（只建議，沒改程式）

來源：r36、全開新流程、種子 6 重跑一局 10 年，抽卡佇列已走大廳消化。單位＝UTF-8 位元組。整份：第 1 年 182,771、第 5 年 424,834、第 10 年 677,759。

先前兩個數字不同：**690KB 量的是字元數**（中文 1 字＝3 位元組），850KB 是位元組；兩次都**沒扣**抽卡佇列。扣掉後第 10 年 566～703KB（5 局），壓縮後 89～108KB。

## ① 前 10 大根欄位

| 欄位 | 第1年 | 第5年 | 第10年 | 每年約長 |
|---|---|---|---|---|
| roster | 95,299 | 214,356 | 333,142 | +23,800 |
| generalMind | 10,923 | 52,947 | 104,615 | +10,000 |
| journalEntries | 5,484 | 32,161 | 72,781 | +8,100 |
| worldWars | 381 | 8,657 | 14,363 | 快到上限 |
| itemMeta | 12,427 | 13,620 | 13,715 | 已到上限 |
| questState | 0 | 7,648 | 13,392 | +1,100 |
| missionSave | 3,336 | 7,505 | 12,462 | 快到上限 |
| prison | 6,253 | 7,262 | 12,085 | 慢 |
| rivals | 3,922 | 6,985 | 11,730 | +950 |
| rewardMeta | 3,254 | 6,989 | 10,104 | +600 |

## ② 裡面是什麼在長

- **roster**：30→67→103 人，平均每人約 3.2KB。已故留在名冊（3／16／32 人；第 10 年已故佔 97,778）。欠薪下野的人會移出名冊。子女很少（親代欄位有值 4 人）。
  - 第 10 年全名冊合計最大的子欄：storyStripCells 46.5k、ancestor_chain 30.3k、historicalAnecdote 25.6k、tacticSlots 19.7k、bloodlineRumor 13.4k、historicalQuip 10.7k、ultimateSlots 10.0k、terrainAptitude 9.5k、weatherAptitude 9.4k、troopAptitude 8.9k、crestHint 8.3k、devNote 8.1k。
  - 與 `generals.json` 模板**內容完全相同**的部分約 **293KB／333KB**（98／103 人對得到模板）。
- **generalMind**（第 10 年）：events 84,353（45 人、475 筆、每筆約 177B、最多一人 30 筆）、requests 9,866（30 筆，滿）、ledger 9,422、cooldowns 899。長的只有 events。
- **journalEntries**：16→78→149 筆，每筆 342→488B。類別：派遣 79、系統 40、戰鬥 26、成長 4。子欄最大是 relatedGeneralUids 34.8k，其次 reaction 8.6k、summary 7.4k。

## ③ 哪些會停、哪些一直長

| 欄位 | 上限（程式） | 性質 |
|---|---|---|
| generalMind.events | 每人 40＋里程碑 10（`MindSave.ts:142-156`） | 每人有上限，總量跟人數走（在役 66 人全滿約 580KB） |
| generalMind.requests／ledger | 30；每人固定格數 | 會停 |
| worldWars | 60 場、每場 8 回合 | 會停（約 19KB） |
| itemMeta.ledger | 100 | 已停 |
| questState | 結束的 40 筆，每筆 log 120 | 會停 |
| missionSave.history | 50 | 會停 |
| rewardMeta.grants | 200 | 會停（很慢） |
| prison.prisoners | 最多 10 格 | 會停；released／pending **無上限**，量小 |
| marketListings | 120 | 會停 |
| **roster** | **無**（已故一直留） | 一直長 |
| **journalEntries** | **無**（`JournalLog.ts:88-92`） | 一直長 |
| rivals.roster／bonds | 無 | 慢慢長 |

直線外推（人數照每年約 +7，偏保守估）：

| | 第10年 | 第20年 | 第30年 |
|---|---|---|---|
| roster | 333KB | 約 570KB | 約 810KB |
| generalMind | 105KB | 約 200KB | 約 300KB |
| journalEntries | 73KB | 約 154KB | 約 235KB |
| 整份 | 678KB | **約 1.2MB** | **約 1.6MB** |

## ④ 建議（都要先裁，本輪沒改）

| 做法 | 第10年約省 | 第30年約省 | 影響 |
|---|---|---|---|
| A. 固定文案欄位（storyStripCells、anecdote、rumor、quip、devNote、crestHint）與模板相同就不存，讀檔補回 | 110KB | 260KB | 玩家看不出差別。**要先做讀檔補回**（現在沒有，直接刪會遺失）；改到存檔結構 |
| B. 能力類欄位（ancestor_chain、適性、戰法／奧義格）「值與模板相同才不存」 | 再 75KB | 再 180KB | 同上；要按值比對，少年版、結業改過的、子女要照存 |
| C. 已故武將壓成摘要 | 與 A、B 重疊；單做約 80KB | 約 200KB | 列傳、家譜畫面可能讀到已故者全欄，沒查完，風險較高 |
| D. journalEntries 只留最近 100 筆＋重要事件 | 24KB | 約 180KB | 玩家翻不到很久以前的紀錄；派遣標籤、敗仗計數讀舊筆；**編號用 `length+1`，直接裁會撞號**，要先改 |
| E. generalMind 不動 | 0 | 0 | 已有上限，調低會改變武將記憶與觀感 |

建議順序：A → B → D。A＋B 一起第 30 年約 1.6MB→1.2MB。模板是大廳非同步載入的，補回時機要另外處理。

## 裝置上幾份、會不會滿

- 玩家存檔在 **IndexedDB**，不是 localStorage，不受約 5MB 限制（配額通常遠大於此，依瀏覽器與磁碟空間）。
- 平常主檔＋.bak 兩份（第 10 年約 1.4MB、第 30 年約 3.2MB）。加上 .restart／.swap／.loadfail×3／.prerestore，理論最多約 15 份（10MB／24MB）。
- localStorage 只有名冊快取（約等於 roster：第 10 年約 0.33MB、第 30 年約 0.8MB）與小偏好，離 5MB 還遠。
- 寫不進去：先丟卡片副本→備份槽→最舊另存副本，再失敗才丟錯；畫面顯示「進度還沒存好，請清出儲存空間」，換季存檔失敗跳窗可重試、存成功前不能換季。
- 以上是讀程式，沒在真瀏覽器塞滿實測。

## mentorIds 為何只在舊流程出現

舊流程（與開關全關）開局給 `child_starter_seedling`，建立時有父親（核心主將）卻沒寫師承，讀檔遷移才補上。新流程的孩子是年關後的 `child_first_year_entrusted`，建立時沒有父親，沒有東西可補。
