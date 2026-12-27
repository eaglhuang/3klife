# 開新檔殘留（基底 origin/cloud/stack-1228-b，commit 4072535cb1，未 push）

GS = assets/scripts/core/managers/GameSession.ts

## ① 已修
- `startNewGame` 加 `this._battleSerial = 0`。存檔欄位與 SAVE_VERSION 未動。
- 測試 tests/FirstBattleTickets.test.ts「打過仗→開新檔→進大廳不補發」：修前紅（「新檔沒打仗，不補發」，1 failed / 7 passed），修後 8/8。
- tsc 0 錯；FirstBattleTickets、NewGameResetE2E、BattleSnapshotWiring、SupportTicketSources、FirstBattleCleared、OriginGiftAfterNewGame 全過。沒跑全套。

### battleId `B<n>` 重置後會不會撞舊局
- 不會（以 grep assets/scripts 為準）。`B<n>` 只寫進記憶體的 `_lastBattleSnapshots`（GS:1144），getter 只有測試在用，不存檔。
- 冪等鍵都不含它：首戰券 `support-ticket:first-battle`、里程碑 `milestone:{generalId}:{id}`，紀錄在 `_rewardMeta`，開新檔已重置。`scoreClaim` 在 assets/scripts 找不到。
- 戰後防重用的是另一個 `battleClaimId = battle-{隨機種子}`（BattleUIBridge:2874），與序號無關。
- 舊局的 `_lastBattleSnapshots` 仍在記憶體，可能與新局 `B1` 同號；目前沒有讀取方。

### 讀檔是否同樣殘留：是（探針實跑確認，未改）
- `applySnapshot`（GS:12014 起）不清 `_battleSerial`：讀入沒打過仗的存檔後仍為 3。
- 同處 `_firstBattleCleared`、`_firstBattleTicketGranted` 是「記憶體 OR 存檔」：讀另一份存檔後仍是 true。前者讓新讀入的檔被當成打過仗（補發券、大街解鎖），後者讓它領不到券。
- 這個 OR 是刻意的（PROG-2-11004，防同一局的舊檔蓋回）。要修得先分辨「同一局」與「換了一份檔」（例如比 npcPlayerId），不是單純清零。

## ② 開新檔未清的執行期狀態（只列清單）
可達性：grep 到呼叫 startNewGame 的只有開場流程（沒有存檔時）與開發工具 `resetGame`（DevDebugHost.ts:86，不重載場景）。正式玩家多半是新行程開新局，下列主要影響開發／QA 重開與同一行程內重開。嚴重度是「若走到」的後果。

「確認」＝探針實跑或讀碼確定欄位沒清且會被使用；「推論」＝後果未實跑。

| 欄位 | 檔:行 | 殘留造成什麼 | 嚴重度 | 依據 |
|---|---|---|---|---|
| `_nurture`（NurtureService 的培育 session） | GS:1191 | 舊局在學孩子寫進新檔 | 高 | 確認（stub port：快照仍含舊 session） |
| `_occupancy` | GS:2498 | 舊局哺乳／學府／教官占用寫進新檔，同 id 武將不能出陣 | 高 | 寫進新檔確認；不能出陣為推論 |
| `BloodlineGraph` 單例 | ServiceLoader.ts:198、BloodlineGraph.ts:274-285 | 同 id 人物沿用舊局父母連結（registerChild 有連結就不覆蓋） | 高 | 推論 |
| `_worldStage` | GS:1507 | 舊局天下大勢（含已死武將）寫進新檔；lastSeason 較大可能影響新局抽事件 | 高 | 寫進新檔確認；抽事件為推論 |
| `_pendingPartingClaims` | GS:1342 | 舊局未入帳的離隊禮物發到新檔 | 中 | 推論（無重置點） |
| `_pendingAlly` | GS:3057 | 舊局邀到的援軍加入新局第一仗 | 中 | 推論 |
| `_hallMapSavedOwners` | GS:1511 | 寫進新檔；未綁地圖幾何時顯示舊版圖 | 中 | 寫進新檔確認 |
| `_worldEvents` | GS:1505 | 舊局未演出的事件在新局播出 | 中 | 推論 |
| `_seasonActivity`、`_seasonEconomyBase` | GS:7136、7138 | 第一份季報混入舊局戰績、人口民心變化算錯 | 中 | 推論（只在季結時清） |
| `_interactionQuota` | GS:2526 | 舊局也在第 0 季時，新局沿用已用次數（季不同會自動重置） | 低 | 推論 |
| `_loadedSavedAtMs` | GS:7154 | 用舊檔時間算離線時數，新局可能跳離線互動 | 低 | 推論 |
| `_tallyNotices`、`_rivalNotices`、`_dualCardSettlements` | GS:3666、6100、3668 | 舊局提示／彈窗在新局出現 | 低 | 推論 |
| `_tallyFoodDiscountArmed` | GS:1522 | 新局第一次結算可能套缺糧折扣 | 低 | 推論 |
| `_vacantLeadChecked` | GS:10466 | 新局不再做主將空缺補位 | 低 | 推論 |
| `_victoryEpiphanyClan`、`_victoryEpiphanyAskedKey` | GS:5512、5514 | 依 clanUuid／key 比對，相同時沿用舊狀態 | 低 | 推論 |
| `_lastBattleClaimId` | GS:1143 | 種子隨機，撞號機率可忽略 | 極低 | 推論 |
| `_lastBattleSnapshots`、`_lastExpiredInventory`、`_lastLifeBondBirths`、`_lastCellarProtectedFood` | GS:1144、1267、2951、6774 | 「上一次」類讀值在下次覆寫前是舊局的 | 極低 | 推論 |
| `_npcInteractionLimiter`、`_outingBoxUnsaved` | GS:1163、4794 | 集合沒清，鍵相同時舊局限制沿用 | 極低 | 推論 |
| `_lifeGrudgeMiss`、`_lordBondMiss`、`_devQuotaUnlimited` | GS:2784、2826、2679 | 診斷計數與開發開關 | 可忽略 | 推論 |
| 模組層變數：StreetEntry `savedState`/`rewardClaimed`（StreetEntry.ts:205-206） | ui/life | 新局大街首訪任務沿用舊進度、獎勵視為已領 | 中 | 推論（只有測試用 reset） |
| 模組層：`duo100Quota`（LifeProtoScene.ts:381）、`praiseState`（LifeMarketRunner.ts:53）、`quietDailyFiled`（LobbyScene.ts:592）、`pendingBattleTip`（DefeatDiagnosis.ts:138） | 各檔 | 舊局的當日額度／提示沿用 | 低 | 推論 |

刻意保留、不算殘留：`_playerOriginId`／`_playerSeatId`（GS:1513、1515；開場先選出身再開新局，清掉會壞）。但開發工具 resetGame 也會沿用舊出身（探針確認寫進新檔）。
另：`startNewGame` 本身不清名冊；開場流程隨後 `replaceAll`，開發工具靠 `resetRoster`。

未逐一查：ServiceLoader 的 CloudSaveSync 基準（baseSave／lastLocal）、LocalGachaService 快取、其他 UI 模組層變數只做了 grep 掃描。

> 底 d852f7e2c1。全測 23062 過／1 紅（底頭既有：框圖檔案守門）／4 略。
