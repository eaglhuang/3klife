<!-- @spec-source → 見 docs/cross-reference-index.md -->
# 大地圖攻城戰（親征）接口設計（初稿）

- 狀態：初稿，只有設計，沒寫程式。第 4 節待併入 C 線的現況調查；難度數值待 A 線模擬。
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
| 沒看到戰鬥中途存檔 | 搜尋結果，不確定有無其他恢復機制 |

## 1. 流程

```
征伐頁選勢力（或點敵城的「出征」）
  → 兩個選項：親征／代打（代打＝現行 sortie()，一字不改）
  → 出征編制頁（沿用大廳出征編制，對手顯示守將）
  → 按出戰：記本季次數、邦交 -50、解盟、交戰，存檔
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
- `shared/` 改動後要跑 `node tools_node/rule-ver-fingerprint.js`。不確定 `BattleEntryParams.ts` 在不在指紋範圍。

### 中斷與回來

| 情況 | 處理 |
|---|---|
| 編制頁按取消 | 清掉暫存的 `_conquestPrep`（做法比照 `_yearEndPrep`，`LobbyScene.ts:4654`）；次數不扣、邦交不變 |
| 編制頁轉手機 | 大廳若重載會丟掉暫存 → `_conquestPrep` 不為空時不重載；守城的 `_yearEndPrep` 現在有沒有這層保護，不確定 |
| 戰場轉手機 | 沿用現行轉向提示（`battle/views/BattleRotateGate.ts`），提示期間戰鬥不暫停 |
| 撤退 | 現行判敵勝（`battle/controllers/BattleController.ts:2738`）→ 按敗北結算 |
| 敗北 | 敵兵 -10%、不掉領地；我方折損照一般戰鬥 |
| 戰鬥中關 app | 不做續戰。因為次數與邦交在開戰時已寫入，重開不能免費重打；敵方兵力領地不變 |
| 回大廳 | 征伐頁不在大廳保留名單（`ui/scenes/LobbyScreenRetention.ts`）→ 用只放記憶體的 `pendingConquestResult` 重開征伐頁；要走 `_windows` 排隊，排在俘虜頁與換季彈窗之後 |

### 結算要避開的重複與誤記

- 不帶 `stageId`，不進 `clearedStageIds`，不發關卡首勝獎勵（`GameSession.ts:10654` 起的 `recordBattle`）。
- 戰利只給征伐金（500+折兵/10），不再疊 `victoryGrant`。
- 強制 `tutorial: false`、`teachingSpirit: null`（同守城，`LobbyScene.ts:8969`），並關自動代打。
- 世界事件與日誌沿用 `battleWorldEvents`（`core/systems/RivalWorldEvents.ts:158`），不寫 AUTO_RESOLVE 快照；也要呼叫 `endHomeWar`。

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

- 可用資料：`NationState.troops/territories/officerPower`（`RivalNations.ts:69`）、`nationPowerScore`（`YearEndDefense.ts:102`）、`ai-difficulty.json`、`ai-profiles.json`（守將部署偏好，`BattleSceneLoader.ts` `loadAiDeployPreference`）、`loadEnemyScale`（會依我方戰力拉近數值，`BattleSceneLoader.ts:372`）。
- 敵方預備兵 `enemyReserve` 看起來只給快速結算用（`BattleUIBridge.ts:2099-2147`），不確定是否影響一般戰鬥；要靠它做難度前先查。
- 有沒有 `siege`：暫定「打根據地（剩 1 塊領地）」用攻城樣板，其餘野戰。
- `worldCampaign` 要加進 `EncounterConfig` 型別。
- 樣板必須從大廳關卡清單濾掉（`LobbyScene.ts:1301` 目前只濾 extreme 與 defense），`buildStageChainNodes` 等讀整份 `encounters` 的地方要一起檢查。
- 注意 `loadEnemyScale` 的戰力匹配可能抵銷「勢力越強越難」，請 A 線模擬時一併看。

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

`core/systems/world/CityCapture.ts` 有逐城失守／奪回的純邏輯，有沒有接上不確定，做 C 前先看。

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

## 7. 待使用者決定

1. 親征要不要扣兵源與糧草？現在代打完全不扣；親征走一般出征會扣兵損（`GameSession.ts:10858` `_applySortieCost`），兩邊不一致。
2. 親征和代打是否共用每季 2 次（建議共用）。
3. 親征戰敗時，我方主將會不會被敵方擒（`_applyGeneralCaptures` 現在對一般戰鬥生效，建議照舊並在出戰確認寫明）。
4. 沒抓到守將要不要給替代獎勵。
5. 出戰人選：代打固定取戰力前 3（`GameSession.ts:5934`），親征用編制頁（主將＋牌組），是否接受兩邊不同。
6. 第 4 節 A／B／C。
7. 30% 與三檔難度條件是暫定值。
