# 親自指揮的城戰：查證與最小版方案（未接線；附純產生器）

底：r13（`fbad04cdd9`＋r13 補丁）。產生器 `city-battle-encounter-r13.patch` 只多兩個新檔。行號以 fbad04cdd9 為準。

## 一、為何現在只有自動結算
- 使用者 10/25 裁決「戰鬥先自動模擬直接跳結算」（`docs/agent-briefs/tasks/PROG/PROG-2-1088.md:21`；`ed66b05612`、`30ecd58dae`），之後的征伐頁沿用。
- 12/26 裁決「只有大地圖戰役抓得到」（`2deaff3c69`、`data/capture-rules.json`），但入口一直沒做（`core/systems/EncounterCaptive.ts:13`；全庫沒有 `worldCampaign:true`）。
- 之後的企劃要做實戰：企劃書 v2 第一期含「進戰場實戰」（`a54fcee320`，分支 planning/antigravity）；`cloud/F-conquest` 的 `docs/design/conquest-phase1-assessment.md` §3 已寫流程（旗標 `cityBattleOn`，估 6～10 小時）。停工原因沒查到，看起來是排在存檔層之後、等裁定。
- 沿革只查了特定關鍵字，完整 log 沒跑完。

## 二、可直接沿用的
| 要件 | 現成的 | 位置 |
|---|---|---|
| 借現有遭遇、覆寫敵將、帶額外參數 | 他國來犯守城 | `LobbyScene._startLordDefense`／`_launchYearEndDefense`（約 9754-9782） |
| 進場參數 | `_buildBattleEntryParams` → `switchScene(Battle)` | `LobbyScene.ts:13227` |
| 中途離開撿回 | 整包 `entry` 存本機 24 小時 | `core/systems/BattleResume.ts`、`battle/views/BattleResumeSession.ts:129` |
| 只結一次 | `battleClaimId` | `GameSession.ts:11575` |
| 傷兵、名聲、俘虜、戰績 | `recordBattle` | `GameSession.ts:11455` |
| 占城 | `_captureCity` | `GameSession.ts:6462` |

F 線走通表（`cloud/F-conquest` `docs/cloud-drivers/battle-matrix-report.md`）：主線、征鋒、守城的勝／敗／撤走得到結算；他國來犯、舊地新戰、撿回接續、重打**沒驗**。

## 三、最小版
出征確認窗多一顆「親自指揮」（原本的叫「交給部下」）。預設關：`?cityBattle=1`。
打哪座城仍由現有 `captureTargetCity` 決定（不做選城）。
流程：扣本季次數並存檔 → 產生遭遇 → 進戰場 → 結算走同一個出口。
**同一個出口**：把 `autoResolveBattle`（`core/systems/RivalNations.ts:417`）裡「敵兵 -30%／-10%、領地、邦交、黃金」抽成 `applySortieOutcome(world, id, win)`，自動與親打都呼叫它，再走 `recordRivalCampaign` 那套（占城、紀錄、解母國牽掛）。掛在 `recordBattle` 的新選項 `cityWar`（比照 `lordWar`），吃 `battleClaimId` 保護。

## 四、要改的檔
| 檔 | 改什麼 | 碰戰場核心規則 |
|---|---|---|
| `core/systems/CityBattleEncounter.ts`（已寫） | 產生敵方設定 | 否 |
| `battle/views/BattleSceneLoader.ts:287` | `loadEncounter` 認得 `citywar-` | 否（只是讀檔來源） |
| `shared/BattleEntryParams.ts`、`BattleScene.ts`、`BattleUIBridge.ts` | 入口參數帶 `cityWar`，結算時交回 | 否 |
| `core/managers/GameSession.ts` | `RecordBattleOptions.cityWar` 結算；城戰不寫 `clearedStageIds` | 否（結算層） |
| `core/systems/RivalNations.ts` | 抽函式，行為不變 | 大地圖規則檔 |
| `ui/coreux/CampaignLayout.ts`／`CampaignPage.ts` | 第二顆鈕（`uxConfirm` 現在是兩鈕，要加寬） | 否 |
| 大廳接線 | 開戰入口；不可重打、不可極速決戰 | 否 |

戰鬥規則（`BattleController` 等）不用改。**存檔欄位：不需要**（次數已在 `rivals`；撿回資料在本機）。

## 五、要裁
1. 戰利品：親打勝利同時有戰場獎勵（黃金、糧、掉寶）和出征獎金，要不要兩份都給？建議戰場獎勵照給、出征獎金也給（親打有風險），或只給出征獎金。
2. 敗了主將可能被擒離隊（F 線走查確認主線如此）。城戰照舊，還是比照守城戰放寬？建議照舊但確認窗寫明。
3. 敵國兵力不影響戰場（現在戰場看章節難度）。要不要用兵力調敵方隊數／難度？建議第一版不做。
4. 君主不可抓：名單空時現行規則會改抓敵方主將（就是君主）。要在俘虜判定加一條。
5. 撤退／超過回合／中途放棄：次數已扣、城不換主、敵兵不損？建議撤退照「敗」扣敵兵 0、邦交照扣。
6. `battleKind`：`siege` 會先扣主將攻城壽命且不退；產生器暫用 `field`。
7. 抓到俘虜的機率沿用戰場現行（打贏就抓第一位可抓的）是否可以。

## 六、分包與測試
| 包 | 內容 | 測什麼 |
|---|---|---|
| P0（已交） | 產生器 | 固定種子、君主、空名冊、全城全路合法 |
| P1 | 抽 `applySortieOutcome` | 自動出征同種子前後結果逐欄相同 |
| P2 | `cityWar` 結算 | 勝一次占一城；同 claimId 第二次無作用；敗、撤、平手；`clearedStageIds` 不變；存讀一致 |
| P3 | 入口與 `loadEncounter` | 預設關時新寫入口完全沒被叫到；開啟時參數正確；重打、極速決戰被擋 |
| P4 | 抓將（含君主豁免）、撿回接續 | 可抓名單、君主不入牢、重載後只結一次 |

P1、P2 不用裁就能先做結構，但 1、2、5 會改到行為，建議先裁。沒估實機時間；全流程要在瀏覽器按過才算通。
