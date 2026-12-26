<!-- @spec-source → 見 docs/cross-reference-index.md -->

> **已被取代**：使用者 12/26 改為打一座城，見 `conquest-city.md`。本檔的進戰場接法、中斷補結算、難度匹配仍可參考。
# 大地圖攻城戰（親征）接口設計（初稿）

- 狀態：第二稿（補隊長六點），只有設計，沒寫程式。第 4 節待併入 C 線的現況調查；難度數值待 A 線模擬。
- 依據：使用者裁定「大地圖攻打敵方要進戰場打一場，打贏有機會抓到守將」，1226-f 起分包。
- 行號以 `cloud/stack-1226-e` b854591c7 為準，路徑相對 `assets/scripts/`。標「不確定」的沒有查證。
- 本文稱新玩法「親征」、既有自動結算「代打」（名稱可改）。

## 0. 現況摘要

| 事實 | 位置 |
|---|---|
| 征伐打的是「勢力」不是城；`sortie()` 直接自動結算 | `ui/coreux/CampaignModel.ts:64-90` |
| 公式：我方＝戰力和×80×(0.8~1.2)，敵方＝兵力×(0.8~1.2)；勝：敵兵 -30%、敵領地 -1、金 500+折兵/10；敗：敵兵 -10%；都會邦交 -50、解盟、交戰 | `core/systems/RivalNations.ts:397-458` |
| 每季出征次數記在勢力狀態 `campaignSeason/campaignCount`，結算時才記 | `core/systems/RivalCampaignQuota.ts:39`、`CampaignModel.ts:73` |
| 戰後紀錄：世界事件、日誌、AUTO_RESOLVE 快照 | `core/managers/GameSession.ts:6142` |
| 戰場只收 `encounterId`，地形、`battleKind`、開場布陣、`worldCampaign` 都從 `encounters.json` 讀 | `battle/views/BattleSceneLoader.ts:283`、`battle/views/BattleScene.ts:320` |
| 敵主將可用參數換（守城戰就是這樣換來犯主將） | `ui/scenes/LobbyScene.ts:8946-8975` |
| 俘虜開關已是「只有 worldCampaign 開」，但還沒有任何關卡標它 | `assets/resources/data/capture-rules.json`、`core/systems/EncounterCaptive.ts:42` |
| 抓到是必中、沒有排除君主 | `battle/views/BattleUIBridge.ts:2825-2865`、`core/systems/PrisonerOfWar.ts:148` |
| 戰鬥沒有中途存檔或續戰：`battle/` 沒有監聽 `EVENT_HIDE`／`pagehide`，localStorage 只放偏好與預覽開關 | 全目錄搜尋 |

## 1. 流程

```
征伐頁選勢力（或點敵城的「出征」）
  → 兩個選項：親征／代打（代打＝現行 sortie()，一字不改）
  → 出征編制頁（沿用大廳出征編制，對手顯示守將）
  → 按出戰：記本季次數、邦交 -50、解盟、交戰，存檔；本機寫一筆「進行中」
  → 戰場
  → 戰後結算：依勝敗改敵方兵力與領地、發金、寫世界事件與日誌，存檔
  → 回大廳 → 重開征伐頁顯示戰果
```

接口（新增，均為建議名稱）：

```ts
// core/systems/ConquestBattle.ts（純邏輯）
pickDefender(nation, rulerId, excludedIds, turnKey): { generalId: string; isRuler: boolean } | null
conquestEncounterId(nation, kind: 'field' | 'siege'): string
applyCampaignOpening(world, nationId): RivalWorld          // 邦交、解盟、交戰
applyCampaignOutcome(world, nationId, win): CampaignDelta  // 兵力、領地、金
// shared/BattleEntryParams.ts
conquest?: { nationId: string; rulerId: string }
// core/managers/GameSession.ts RecordBattleOptions
conquest?: { nationId: string }
```

- `applyCampaignOpening/Outcome` 從 `autoResolveBattle` 抽出來，代打與親征共用；抽出後代打的數字與 `Math.random` 用量必須不變（既有測試守著）。
- 指紋範圍（`node tools_node/rule-ver-fingerprint.js --list`）不含 `shared/BattleEntryParams.ts`、`RivalNations.ts`、`EncounterCaptive.ts`，本設計不需升 `RULE_VER`；實作時仍要跑一次確認。

### 中斷與回來

| 情況 | 處理 |
|---|---|
| 編制頁按取消 | 清掉暫存的 `_conquestPrep`（比照 `_yearEndPrep`，`LobbyScene.ts:4654`）；次數不扣、邦交不變 |
| 編制頁轉手機 | 守城的 `_yearEndPrep` **沒有**列在不可重載條件裡（`LobbyScene.ts:7069-7073`）。實際靠編制頁開著時大廳不算閒置（`ScreenOrientationTier.ts:84-87`）且編制頁自己重排（`LobbySortieSetup.ts:138`）撐住。親征照同一做法，另把 `_conquestPrep !== null` 加進 `flowBusy`，避免中間畫面收掉的瞬間重載 |
| 戰場轉手機 | 沿用現行轉向提示（`battle/views/BattleRotateGate.ts`），提示期間戰鬥不暫停 |
| 撤退 | 現行判敵勝（`BattleController.ts:2738`）→ 按敗北結算 |
| 敗北 | 敵兵 -10%、不掉領地；我方折損照一般戰鬥（見第 7 節） |
| 戰鬥中被系統收掉／關 app | 見下面兩案 |
| 回大廳 | 征伐頁不在大廳保留名單（`LobbyScreenRetention.ts`）→ 用只放記憶體的 `pendingConquestResult` 重開征伐頁，走 `_windows` 排隊，排在俘虜頁與換季彈窗之後 |

### 戰鬥中斷：兩案

| | 甲：開戰即扣，沒有戰果 | 乙（建議）：開戰記「進行中」，下次進遊戲用代打結算 |
|---|---|---|
| 玩家感受 | 手機瀏覽器被收掉＝白白少一次 | 仍有一場戰果，只是不是自己打的 |
| 能否刷 | 不能 | 次數不能刷；但快打輸時故意關掉可改吃代打一次（代打勝率高於手上局面時划算） |
| 存檔欄位 | 不加 | **不加**，見下 |

乙的做法：

1. 開戰時把次數、邦交寫進存檔後，另在本機 `localStorage` 記 `{ clanUuid, nationId, season, count, fighters }`（同戰鬥偏好 `BattleSettingsView.ts:187` 的放法，不進存檔）。
2. 戰鬥一分出勝負，**先**把 `result` 寫進這筆（同步寫入），再走 `recordBattle`。
3. 進大廳看到這筆：有 `result` 就照它結算（打贏不會因為斷線變成輸）；沒有就用 `autoResolveBattle` 結算。
4. 不重複結算：兩條路都寫一筆戰鬥快照，`seed` 帶 `季-勢力-第幾次`（既有欄位 `offlineBattleSnapshots`，只留最近 20 筆，親征用既有型別 `OFFLINE_SKIRMISH`）。已有同 seed 就只清掉本機那筆。
5. 限制：換裝置或清掉瀏覽器資料，本機那筆就沒了，退化成甲案。本機存檔也在同一個儲存區，一起不見的機會大。

### 存檔時點（打贏後、寫入前斷線）

| 時點 | 寫了什麼 | 這之後被收掉 |
|---|---|---|
| 按出戰 | `setRivals`（`GameSession.ts:5801`）：次數、邦交、交戰 | 走上面甲／乙 |
| 戰鬥中 | 不寫 | 同上 |
| 分出勝負 | 本機那筆補 `result`（乙案） | 下次照 `result` 補結算 |
| `recordBattle` | 敵方兵力領地、金、名冊、世界事件、俘虜，**同一次** `save()`（`GameSession.ts:10839` 附近） | 已完整入帳 |
| 存完 | 清掉本機那筆 | 清之前被收掉：靠 seed 擋重複 |

- 現在抓俘虜是另一條非同步流程、自己存一次（`BattleUIBridge.ts:2825-2865`、`GameSession.ts:5428`），和 `recordBattle` 中間斷掉會「有戰果沒俘虜」或反過來。親征要把抓俘虜併進 `recordBattle` 的那一次存檔（`RecordBattleOptions.conquest.captured`）。
- 存檔走本機（`ServiceLoader.ts:546`、`ApiSaveGateway.ts:37`），結算本身不需要網路，「斷網」不影響，要防的是分頁被收掉。
- 乙案補結算時的抓俘虜：只有本機那筆有 `result` 且勝才擲；代打補結算比照代打，不抓。

### 結算要避開的重複與誤記

- 不帶 `stageId`，不進 `clearedStageIds`，不發關卡首勝獎勵（`GameSession.ts:10654` 起）。
- 戰利只給征伐金（500+折兵/10），不再疊 `victoryGrant`。
- 強制 `tutorial: false`、`teachingSpirit: null`（同守城），並關自動代打。
- 世界事件與日誌沿用 `battleWorldEvents`（`RivalWorldEvents.ts:158`）；也要呼叫 `endHomeWar`。

## 2. 守軍

**守將**（`pickDefender`）：
1. 候選＝`nation.officerRoster.officers`（來源 `rival-rosters.json`，玩家已有的已被排除：`core/systems/RivalOfficers.ts`）。
2. 再排除：君主（`rivalRulerIds[nationId] ?? NATION_DEFS.leaderId`）、待處置與大牢中的人。
3. 依戰力排序，用「季序＋本季第幾次」固定挑一位（不用亂數，重開不會換人）。
4. 沒有候選（只剩君主）→ 君主親自守城，可以打、抓不到。

**配兵與難度**：目前沒有任何路徑用 `nation.troops` 決定戰場敵兵量。提案三檔樣板寫進 `encounters.json`（`conquest-field-1..3`、`conquest-siege-1..3`），都標 `worldCampaign: true`、`allowQuickResolve: 'never'`：

| 檔 | 條件（暫定） | `aiDifficulty` | 開場布陣 |
|---|---|---|---|
| 1 | 兵力 < 3500 | easy | 1 隊 |
| 2 | 3500～6999 | normal | 2 隊 |
| 3 | ≥ 7000 | hard | 3 隊 |

- 可用資料：`NationState.troops/territories/officerPower`（`RivalNations.ts:69`）、`nationPowerScore`（`YearEndDefense.ts:102`）、`ai-difficulty.json`、`ai-profiles.json`（守將部署偏好）。
- `enemyReserve` **只影響快速結算（戰場內自動跳過）**（`BattleUIBridge.ts:2093-2147`、`QuickResolveGate.ts:115`），不影響一般戰鬥，不能拿來做難度。樣板已設 `allowQuickResolve: 'never'`。
- 暫定「打根據地（剩 1 塊領地）」用攻城樣板，其餘野戰。
- `worldCampaign` 要加進 `EncounterConfig` 型別。
- 樣板必須從大廳關卡清單濾掉（`LobbyScene.ts:1301` 目前只濾 extreme 與 defense）；`buildStageChainNodes` 等讀整份 `encounters` 的地方一起檢查。

### 戰力匹配會抵銷三檔差距（已讀碼確認）

- `BattleScene.ts:337`（重開走 `BattleSceneFlow.ts:86`）一定呼叫 `loadEnemyScale`，並帶我方主將戰力。**六個樣板都會生效**。
- `matchAiScaleToPlayerPower`（`AiPowerMatch.ts:55`）：敵主將「模板戰力×statScale」和我方差超過 ±20% 就拉回邊界，再夾在 0.7～2.5。所以我方弱時第 3 檔被壓到約我方 1.2 倍、我方強時第 1 檔被抬到約 0.8 倍；三檔的屬性差距最多剩這 40% 帶寬，很多情況下同一個守將三檔打起來屬性一樣。
- 難度表的其他差異不受影響（`aiIq`、能否放奧義、虎符、SP，`BattleController.ts:1115`）。
- 樣板沒有 `chainId`，章節固定 1（`StageChainNodes.ts:115`），不加成。
- 連勝連敗微調（`AiAdaptiveDifficulty.ts:56`）照舊。
- **能關，但現在沒有開關**。建議：關卡加 `powerMatch: false`，`loadEnemyScale` 讀到就不帶我方戰力（它本來就讀 `encounters.json`，改兩三行，其他關卡不受影響，不在指紋範圍）。親征樣板設 `false`。

### 給 A 線的模擬輸入

| 項目 | 值 |
|---|---|
| 樣板 | 3 檔 × 野戰／攻城＝6 |
| statScale | 0.7／1.0／1.3（`powerMatch` 開與關各跑一次做對照） |
| 敵方開場 | 1／2／3 隊；`aiIq`、奧義、虎符照 `ai-difficulty.json` 對應列 |
| 守將 | 每檔取候選裡最弱、中位、最強各一（非君主） |
| 我方戰力 | 低／中／高：`playerPowerOfGeneral`（`BattleSceneLoader.ts:359`）在 `generals.json` 的第 20／50／90 百分位 |
| 目標勝率（暫定，中戰力） | 第 1 檔約 80%、第 2 檔約 65%、第 3 檔約 50% |

## 3. 抓守將

- 只在 `captureBattleKindOf(...) === 'worldCampaign'` 時：君主（`params.conquest.rulerId`）直接不抓；其他擲一次，機率放 `capture-rules.json`：`"worldCampaignRate": 0.3`（缺值用 0.3）。
- 改點：`parseCaptureRules`／`DEFAULT_CAPTURE_RULES`（`EncounterCaptive.ts`）與 `BattleUIBridge._captureEnemyGeneral`。B 線的「抓不到替代獎勵」補丁也改同一個函式，要排順序。
- 沒抓到：暫定只顯示「守將脫逃」，不給替代獎勵（**待使用者**）。
- 抓到後的人仍留在敵方名冊；靠第 2 節「排除大牢與待處置」避免他又出來守城。招募後由換季的 `dropOwnedRivalOfficers` 移除；釋放就自然回到敵方。招募到移除之間已在玩家名冊，`pickDefender` 也要排除我方名冊。
- 其他開關維持全關。

## 4. 目標城與領地

現況：
- 打贏只讓該勢力 `territories` -1（`RivalNations.ts:437-440`），玩家的不增加。
- 地圖州歸屬由各勢力的領地「數量」＋玩家 `_territories.length` 按比例重新分配（`GameSession.ts:5767-5777`、`core/systems/HallMapOwnership.ts:68`），所以空出哪一州、點的那座城變不變色，都不保證。
- 城色另有季末演出易主與飛地資料覆蓋（`ui/world/anim/WorldMapCityOwners.ts`），和征伐沒有直接連動。
- 大地圖點城只開城卡或名單，沒有攻打鈕（`ui/world/WorldMapPanel.ts:1070-1090`）。
- 敵方 `fallen` 要等換季事件才設（`core/systems/RivalPlayerEvents.ts:111-117`）。

提案（**需使用者決定**）：

| 案 | 做法 | 存檔 | 代價 |
|---|---|---|---|
| A（建議先做） | 仍是勢力層級；城卡「出征」＝打這座城所屬勢力；結果頁用前後 `hallMapOwners` 差異說明「哪一州易手」，沒有就只寫「敵方失一塊領地」 | 不加 | 點的城不一定變色 |
| B | A＋打贏時玩家也得一塊領地（寫進既有 `territories`） | 欄位不加，但內容語意變 | `_territories` 連著太守府與經濟，影響面不確定，要先查 |
| C | 逐城歸屬：打哪座拿哪座 | 要加 | 最符合直覺，工最大，要跟州分配與季末演出整合 |

逐城失守／奪回的純邏輯 `core/systems/world/CityCapture.ts` **沒有接上**：只有 `tests/CityCapture.test.ts` 引用（`core/world/SeasonShowCityCapture.ts` 是季末演出用的另一套）。

### B 案影響面（已查）

- `_territories` 目前遊戲中**沒有任何地方會改**：`setTerritories`／`loseTerritory`（`GameSession.ts:7645-7660`）沒有呼叫端。B 會是第一個寫入者。
- 存檔安全：和預設不同才寫 `territories`（`GameSession.ts:11485`），`normalizeKeepTerritories`（`LifespanSave.ts:89`）接受任何不重複 id。不加欄位，舊版讀得回來。
- 會跟著變的：地圖州分配（`GameSession.ts:5772`）、AI 季推進與局勢判斷（`5971`、`5995`、`RivalNations.ts:295`）、勢力排名（`LobbyRivalModel.ts:75`）、太守府領地數（`LobbyScene.ts:3114`）、對話條件（`GameDialogueStateSource.ts:40`）。
- `lastStand`（只剩主城的背水加成）沒有使用端，不受影響。
- 沒查：這些數字變大後的平衡（AI 是否更常針對玩家）。建議 A 線一起模擬。

### 玩家看到什麼（文案只寫意思）

| 情況 | 結果頁要讓玩家知道 |
|---|---|
| A，且地圖有州易手 | 打贏了；敵方少一塊領地；哪一州現在歸誰 |
| A，地圖看起來沒變 | 打贏了；敵方勢力被削弱（兵力、領地數的前後值）；地圖按各家領地多寡劃分，要再削弱才看得出換色 |
| A，敵方只剩根據地 | 下一次打下去有機會滅其勢力；滅亡在換季時生效 |
| B | 打贏了；我方多一塊領地（前後值）；地圖上我方範圍可能擴大 |
| 敗北 | 敵方仍受一些折損；本季還能打幾次 |

出征前的目標說明也要講清楚「這次是打某某勢力」，不要讓玩家以為是佔那座城。

## 5. 存檔欄位

- 第 1～5 包**不需要新欄位**：次數、邦交、兵力、領地都在既有 `rivals`；俘虜在既有 `prison`。`pendingConquestResult` 只放記憶體。
- 只有選 C 才要（建議形狀，等使用者與 Duet 決定）：`worldCityOwners?: Record<cityId, nationId | 'player'>`，只記和預設不同的城。要同步改 `PlayerSaveSnapshot`（`core/services/PlayerSaveService.ts:205`）、正規化與版本。
- 若之後在 `NationState` 加欄位，要同時改 `normalizeRivalWorld`（`RivalNations.ts:502`），否則讀檔會丟。

## 6. 分包（每包可獨立上線、獨立退回）

| 包 | 內容 | 玩家看得到 | 退回方式 |
|---|---|---|---|
| P1 | `ConquestBattle.ts` 純邏輯、抽出開戰／結果函式、守將挑選 | 無 | revert；代打行為不變 |
| P2 | 六個樣板關卡＋清單過濾＋型別 | 無（沒有入口） | revert |
| P3 | 抓守將 30%、君主除外 | 無（仍沒入口） | revert 或把機率改 1 |
| P4 | 征伐頁「親征」→編制→戰場→結算；資料檔開關 `conquest-battle.json: { enabled }` | 有 | 開關關掉即回到只有代打 |
| P5 | 回大廳重開征伐頁顯示戰果（含俘虜、易手州） | 有 | revert，戰果仍已入帳 |
| P6 | 大地圖城卡「出征」鈕（開征伐頁並預選勢力） | 有 | revert |
| P7 | 第 4 節 B 或 C（裁定後） | 有 | 另議 |

每包附測試：P1 數值與亂數用量不變；P2 大廳清單不含樣板；P3 君主不抓、機率邊界、其他戰鬥不受影響；P4 取消不扣次數、開戰即扣、撤退＝敗、不發首勝；P5 彈窗排隊；P6 滅亡與次數用盡時按鈕狀態。

## 7. 待使用者決定（甲／乙＋建議）

**題 1｜親征要付什麼代價？**
- 甲：跟一般出征一樣，扣兵損與糧草，主將戰敗有被敵方擒走的風險。
- 乙：跟現在的代打一樣，什麼都不扣、不會被擒。
- 建議甲：親征多了抓守將的好處，沒有代價的話代打就沒人用了。

**題 2｜親征和代打的次數與出戰人選？**
- 甲：共用每季 2 次；親征在編制頁自己選人，代打照舊自動挑戰力前 3。
- 乙：親征另算次數；兩邊都在編制頁選人。
- 建議甲：不增加每季可打的量，代打也一字不改。

**題 3｜打贏後地圖要怎麼變？**
- 甲（A 案）：只削弱敵方勢力，結果頁說明；城不一定變色。
- 乙（B 案）：玩家也多一塊領地。
- 建議甲先上、之後再議乙：乙是第一次改玩家領地，平衡還沒模擬。逐城佔領（C 案）要加存檔欄位，另案。

**題 4｜打到一半被手機收掉怎麼算？**
- 甲：這次就沒了。
- 乙：下次進遊戲用代打幫你結算。
- 建議乙：玩家不會覺得被吃掉一次，也不用加存檔欄位。

**題 5｜沒抓到守將要不要補償？**
- 甲：不補，只說守將脫逃。
- 乙：比照其他戰鬥的「抓不到替代獎勵」。
- 建議甲：親征本身已有征伐金，抓將是額外彩頭。

暫定值（不用現在決定）：抓到機率 30%；三檔以兵力 3500／7000 分界；中戰力目標勝率 80／65／50%。
