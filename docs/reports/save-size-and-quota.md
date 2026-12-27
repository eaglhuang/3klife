# 存檔容量與配額（1434115db4，新流程，Node 非瀏覽器、無 Cocos 引擎）
**結論**：主存檔在 IndexedDB（庫 3KLifeData/kv，鍵 player.save），不在 localStorage；localStorage 20 年僅約 241KB（UTF-16），自動玩下不會逼近 5MB。主存檔 1 年 158KB、10 年 900KB、20 年 1.57MB（UTF-8 JSON；UTF-16 3.0MB），其中 64% 是**只增不減、無上限的 commandOutbox**（沒接伺服器時永遠不 ack）。主檔＋.bak 兩份同寫。另兩個重點：原生版存檔只在記憶體；配額滿時換季「記憶體前進、磁碟沒寫」，只跳「推進季度失敗」。
## ① 欄位大小（實跑：十年驅動跑 20 年、80 季、0 錯誤；KB＝UTF-8/1000）
| 欄位 | 1年/10年/20年 KB | 只增 | 上限（檔:行） |
|---|---|---|---|
|commandOutbox|19/498/1014|是|**無**；只合併相鄰 wallet.earn（core/api/outbox/CommandOutbox.ts:121,139）；ack 僅 CommandUploader.ts:66|
|roster|67/122/133|會減|隨武將數，無上限；20年39人|
|generalMind|6/75/132|是|每將事件約40（core/mind/OfflineGeneralMindService.ts:85）；總量隨人數|
|journalEntries|4/41/84（12→205筆）|是|**無**（core/systems/JournalLog.ts:89）|
|gachaMentorJournal|19/60/69|是|**未見**（GameSession.ts:11199）|
|questState / rivals / annualRanking / tallyLoyalty|0,5,1,1／13,12,4,3／21,21,7,3|是|未查到|
|rewardMeta / itemAcquisitionLog|3,1／12,3／21,4|是|200（RewardRules.ts:16；ItemAcquisitionLog.ts:19）|
|missionSave / itemMeta|3,8／12,14／16,14|有減|50（MissionSave.ts:213）／100（ItemRules.ts:165）|
|marketListings / chronicleArchive / seasonDigest|7,1,3／7,4,3／7,4,3|持平|40筆／12（SeasonChronicle.ts:373）／12（SeasonDigest.ts:20）|
outbox 20年 3654 筆：item.grant 721KB、academy.step 176KB、task.advance 74KB。IndexedDB 另有 cold_archive_season_*（每季一鍵，3年時各2B）、rollup_history 1.3KB。
**低估（推算）**：自動玩一季只打一場、每類做一次、抽卡少、沒聊天。重度玩家若操作量 3–5 倍，outbox 每季約 13KB→40–65KB，20年主檔約 3.5–6MB（主＋備 7–12MB）。journal、教官抽卡紀錄、roster 同樣低估；聊天只有下載台詞快取，本次為0。
## ② 存哪裡
- Web：IndexedDB（ServiceLoader.ts:741）。**原生或無 indexedDB：MemoryStorageAdapter，重開即失，只寫 log**（:745，讀碼）。
- IndexedDB：player.save、.bak、.rev（PlayerSaveService.ts:1371-1379，同一交易）；異常時另有 .loadfail/.prev/.best/.prerestore（各含主＋備）與重開備份，最壞超過主檔 10 份。commandOutbox 在主檔內；SyncManager 的 sync.action-log/meta 也在此。
- localStorage 成長鍵（實跑 20年，UTF-16）：ucuf.player-roster 222KB（與主檔 roster 重複；另 .corrupt 最多一份）、OFFLINE_ACTION_LOGS 19KB（僅 IndexedDB 失敗時；node 無 IDB 才看到）、CLIENT_DEVICE_ID。
- 其他鍵（讀碼，小）：3klife.battleResume（上限200KB，BattleResume.ts:22）及 .owner、3klife.firstSightSeen.v1、hall-chat-lines.v1、ucuf.world-war.seen.<clan>、outing-inflight-1224、outing-pending-box-1224、ucuf.gacha.wallet.v1/pity.v1（舊，遷移後刪）、ucuf.gacha.single-player-mode/dev-auto-topup、life.howto.seen.v1、life.first_guide.v1、初訪提示、orientation.pref、season_auto_show、3klife.{locale,audioPrefs,juicePrefs,battleControlPrefs,autoPauseKeyMoments,devtool.*}、UI_CAPTURE_*/PREVIEW_*（開發）、伺服器連線鍵（auth/deviceId/seedPool/baseRev，有設 GAME_API_URL 或本機開發才用）。「逐則已讀」未找到獨立鍵。
- 5MB：39 人約 0.24MB，每增一人約 5.7KB，約 800 多人才近 5MB（推算）。20 年內不會。
## ③ 配額滿／停用（「實跑」＝假 storage 丟錯）
| 寫入點 | 行為 | 提示 | 依據 |
|---|---|---|---|
|主存檔 PlayerSaveService.ts:1341-1389|先清另存副本重試，仍失敗就丟錯；主/備/rev 同交易，不半寫|無通用提示，不停存|實跑(磁碟不變)+讀碼|
|換季 GameSession.ts:10098 → LobbyScene.ts:10031|記憶體 12→13 季，磁碟停在12；季末發薪等步驟被跳過|toast「推進季度失敗」（誤導）|實跑|
|換季失敗後再按|補跑季末步驟（unsettled→false）後又失敗，停在13；恢復後一次存檔寫入13|同上|實跑|
|GameSession 的 `void this.save()` 34 處|拒絕沒人接|無|讀碼|
|名冊 PlayerRosterService.ts:127-139|清 .corrupt 重寫，仍失敗吞掉；主檔仍含 roster|僅 log|實跑|
|戰鬥暫存 BattleResume.ts:109-118|回 false 並清掉舊暫存|無|實跑|
|抽卡模式 LocalGachaService.ts:627（讀 :616）|直接丟錯；讀取在欄位初始化(:162)|無|實跑|
|名冊讀取 PlayerRosterService.ts:75（停用儲存）|丟 SecurityError|無|實跑|
|IndexedDB 開啟/讀取被拒|load 丟錯、停止存檔|讀檔失敗彈窗(LobbyScene.ts:1900-1912)|實跑(丟錯+停存)；彈窗讀碼|
|SyncManager.ts:209、:361|:209 無 try（啟動路徑）；:361 在 persistChain 內接住|無 / log|讀碼|
|偏好/提示（LifeHowTo、LifeFirstGuide、FirstSight、WarShowSeen、Locale、HallChat）|try 吞掉|無|讀碼|
|初訪提示 LifeFirstVisitHint.ts:88、WorkTutorialStorage.ts:17、ServerLink.ts:138-245|無 try|無|讀碼|
- iOS 無痕：新版 Safari 仍有 IndexedDB/localStorage，但關閉即清，遊戲無提示（平台知識，未實測）。停用儲存時 Cocos 的 sys.localStorage 可能換成空實作（憑記憶，未驗），上表啟動丟錯未必發生。
## ④ 耗時（Node、記憶體後端，含 JSON 複製；非瀏覽器、非 IndexedDB）
|年末|1|2|5|10|15|20|
|---|---|---|---|---|---|---|
|主檔 KB|158|278|553|900|1175|1575|
|save ms|11|9|15|27|39|42|
|load ms（讀＋套用）|16|19|28|38|41|52|
手機估 3–10 倍（推算）。另 rev 在前 3 年到 816（每季約 68 次存檔），每次重寫主＋備（20年約 3MB／次）。
## 建議
**可直接修**（不改存檔結構）
1. 存檔失敗要有常駐提示（比照 SavePausedHint），`void this.save()` 統一接 catch。
2. 換季存檔失敗的文案改為「已換季但未存檔」，並提供重試存檔，擋住再按換季。
3. 原生版／無 IndexedDB 時畫面告知「不會保存」。
4. 無 try 的 localStorage 讀寫補保護（LocalGachaService、SyncManager:209、名冊讀取等）。
5. 合併同一操作內的多次存檔（節流）。
**要總PM定**（動存檔結構或規則）
1. 沒接伺服器時 commandOutbox 要不要記／設上限／定期截斷（影響日後補上傳重演）。可省約 64%。
2. journalEntries、gachaMentorJournal、generalMind、rivals 清單要不要設上限或歸檔。
3. .bak 與多份另存副本的保留份數；roster 是否停止在 localStorage 雙寫。
4. 原生版持久化後端（SQLite 或其他）。
資料：out/size/y20.jsonl、fault.json；臨時改動只在 wt-sz（TenYearPlayDriver、cc stub 加 __keys）。
