**結論**：v66 存檔沒有變小——30 年主檔 2.2–2.7MB（另有同大小 .bak），約 60–67% 是只增不減的 commandOutbox；瀏覽器 30 年撞不到配額，原生版是根本不落盤，先撞的是伺服器端單次上限。
方法：a674ff9405、TenYearPlayDriver 真流程（Node＋記憶體後端，非瀏覽器/引擎）30 年、0 錯誤。s1/s2＝一季追加出征(TEN_SORTIE=3，實得約 14–16 場/年，學府年僅 1 場)，s3＝不追加。KB＝UTF-8/1000。逐欄位/逐鍵見 size.csv。
|年末 主檔 KB|1|5|10|20|30|
|---|---|---|---|---|---|
|s1 主動出征|190|621|1091|2009|2738|
|s2 主動出征(換種子)|192|588|991|1652|2201|
|s3 一般|171|573|954|1694|2322|
|localStorage 合計(UTF-16，s1)|122|214|265|302|276|
IndexedDB：player.save＋.bak 兩份（s1 30年 5.54MB）；另 generals_archive_l5 50KB、spirit_cards 8KB、rollup_history 2KB。localStorage：ucuf.player-roster 約 190–250KB（隨人數，有增有減）、OFFLINE_ACTION_LOGS 15–32KB（Node 無 IDB 的回退才有）、CLIENT_DEVICE_ID。
對照 docs/reports/save-size-and-quota.md（20年 1575KB、outbox 1014KB）：現在 s3 1694/1060（+8%）、s1 2009/1169（+28%，出征多）。**未改善**。
|只增不減（30年 KB，三種子）|每年增幅(20→30年)|上限（檔:行）|
|---|---|---|
|commandOutbox 1323–1703（item.grant 約占 8 成）|36–54KB|無；沒伺服器永不 ack（core/api/outbox/CommandOutbox.ts；ack 僅 CommandUploader.ts:66）|
|journalEntries 141–260（306–642 筆）|5–10KB|無（core/systems/JournalLog.ts:89）|
|generalMind 134–191|1–4KB|每將事件約 40（core/mind/OfflineGeneralMindService.ts:85）；隨人數|
|gachaMentorJournal 86–125（drawn 明細占 96%）|1–2KB|無（core/managers/GameSession.ts:11366）|
|annualRanking.highlights 10–58|0.3–2KB|未見（core/systems/annual_ranking/AnnualGeneralLedger.ts:61）|
|rewardMeta.grants 39–58|約 1.4KB|200 筆（shared/reward/RewardRules.ts:16），30年 93 筆未到|
|rivals.nations 36（roster 6→340、bonds→250）|約 1.2KB|未見（core/systems/RivalBonding.ts:59）|
|itemAcquisitionLog 6–11／itemMeta.ledger 14／worldWars 19|趨平|200（ItemAcquisitionLog.ts:19）／100／60（實測封頂）|
roster 116–154KB、marketListings 7–13KB 有增有減或小幅跳升，非單調。
**容量推估（線性外推，非實測）**
- 瀏覽器 localStorage 5MB：約 0.3MB 且持平，不會撞。IndexedDB（配額通常數百 MB 起）：百年約 7MB×2，不會撞。
- 原生版／無 IndexedDB：記憶體暫存，容量無關、重開即失（ServiceLoader.ts createSaveStorageAdapter）。
- 伺服器請求 5MB（server/src/sync-limits.ts:19、server-cf/src/http.ts:9）：整份上傳約第 60–75 年超過。
- 若日後把整份存檔存進 Cloudflare DO SQLite：單列約 2MB（平台知識，未驗），約第 20–27 年就超過；目前客戶端沒走這條。
**裁剪提案（只提案、未改）**
1. 無伺服器時 outbox 不留或只留最近 N 筆（省 6 成以上；代價：日後無法補傳重演，需總PM定）。
2. journalEntries 超過 N 年只留高優先；relatedGeneralUids／reaction 舊筆清掉。
3. gachaMentorJournal 舊筆只留結果、丟 drawn 明細。
4. .bak 改壓縮或只在換季寫；localStorage 名冊雙寫可停（先確認讀檔回退依賴）。
