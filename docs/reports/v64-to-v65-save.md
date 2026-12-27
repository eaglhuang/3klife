**不擋公開**（存檔升級範圍內：沒發現掉資料、讀檔失敗或卡住。限制見最後一節，無引擎、無真機）

## v64 提交
- `ae06a01459`（分支 origin/pkg/1227-c2），RULE_VER 38、SAVE_VERSION 1.3.0。依據：mailbox 多封記載公開 version.json 的 id 是 ae06a0145（例 to-xiaodou/20261227-1530、to-claude/20261227-1110）。公開網址本機被網路政策擋，未直接抓。
- 它不是 v65（afb3bd1a95）的祖先：分岔點 1fd37df26f 之後兩邊各 116／559 個提交。19 個 v64 提交在 v65 找不到同名主旨；抽查 8 個，改到的檔案在 v65 不是「改動前」版本。未逐行證明都搬過去，建議出包者確認。

## 存檔結果（實跑：v64 真 GameSession 產出 → afb3bd1a95＋v65/e.patch 讀入；存→再讀 0 差異；各續玩 4 季 0 錯、不卡）
| 存檔 | 名冊前→後 | 道具/靈玉/虎符/裝備/領地/通關 | 說明 |
|---|---|---|---|
| y1-spring（教學中） | 13→13 | 不變 | 教學步驟 nextIndex=3 保留 |
| y1-autumn | 19→19 | 不變 | 趙雲補值 |
| y2／y3／y5／y10 | 22/26/31/32 不變 | 不變 | 趙雲補值 |
| defense（年終守城已開打未結算） | 22→22 | 不變 | 趙雲補值 |
| magistrate（7 歲縣令） | 16→16 | 不變 | 見下 |
| full-bag（道具各灌到上限） | 32→32 | 不變 | 趙雲補值 |
| assets（3 虎符含 1 裝上、2 裝備含 1 穿上、領地 3） | 32→32 | 不變 | 虎符/裝備為腳本直接補入 |

## 逐欄差異（全部，diff/*.txt）
- 趙雲 hp 1292→1722、兵種/地形/天氣適性各升一級：v64 少年版結業後仍停在少年值；v65 `systems/BattleRoster.ts:275 settleAcademyVitals` 讀檔補成年值，只增不減。刻意，屬修正。
- lineage 由缺欄補成空物件（y1-spring、magistrate）。
- pendingLifespanDeaths=[]、salaryLedger.warned=[] 空欄省略；resources 只有鍵順序不同。
- savedAt、commandOutbox 只是快照比對的假差異；磁碟比對 outbox 原封不動。

## 重點三項
1. 新第一年流程：公開預設關（`data/first-year-flow.json` firstYearRework=false）。即使強制開（FY=1），舊檔 isReworkSave()=false，y1-spring／y1-autumn 續玩無卡關，目標清單保留、只多完成 first_battle，沒有清掉或重給。獎勵卡與大街 UI 沒有實跑。
2. 未滿 15 歲縣令（不擋）：讀入後仍在任、金幣加成 +25% 照給；第一次換季在 `core/managers/GameSession.ts:9956` 靜默卸任（實跑：mag→null、加成 0）。沒有提示，玩家可能以為遺失。最小修法：卸任時送一則 toast／季報一行。
3. RULE_VER 38→47：客戶端讀 outbox 只檢查 ruleVer 是整數，v38 紀錄保留、之後新紀錄寫 47（y10 續玩後兩種並存）。領獎紀錄 rewardMeta 在本機，不看版號。讀碼：公開站沒設 GAME_API_URL 就不建 ServerLink，不會送出；即使送出被拒，`api/remote/CommandUploader.ts uploadOutbox` 只有成功才 ack，不丟紀錄。若出包時有設伺服器網址，要另查伺服器是否收 38/47。v64 沒有戰鬥接續快照，所以版號不符丟快照影響不到舊檔。

## 反向：v64 讀寫 v65 寫出的檔（實跑 y1-autumn、y10、assets）
- v64 重開讀入 ok，寫回磁碟差異 0（v64 `PlayerSaveService.ts` unknownSaveFields 原樣帶回 lastBattleClaimId 等新頂層欄）。
- v64 分頁先開著、v65 寫過後 v64 再存：被版本戳擋下（staleTab=true，E190），磁碟與名冊快取都沒被改。該分頁之後的進度不會存，需重新整理。
- 未測：v64 退版後再玩好幾季；v64 對世界地圖欄位（公開版沒開，未產生）。

## 沒有涵蓋
- 無 Cocos 引擎、無真機／瀏覽器；儲存用記憶體模擬 IndexedDB。localStorage 只含流程寫到的 CLIENT_DEVICE_ID、ucuf.player-roster、OFFLINE_ACTION_LOGS；直橫向、戰鬥設定、看過提示等 UI 鍵沒做。
- 自動玩有捷徑（彈窗替身、戰鬥代打、部分行動直呼服務）。「守城進行季」是戰鬥結算前的存檔；戰鬥中途離開的畫面行為沒測。
- 舊版自然玩不出虎符、穿裝、領地升級，故另做 assets 檔。

## 重跑（out/v64/）
`gen.sh` → `addassets.sh` → `load.sh <名>…`（FY=1 開新流程旗標）→ `rollback.sh <名>…`。工作樹 wt-old、wt-new 留著（各有臨時測試檔）。node_modules 沿用同一份，兩邊都能跑（package.json 只差 scripts）。
