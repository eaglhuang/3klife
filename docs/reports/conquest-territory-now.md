# 大地圖征伐：領地現況（只讀碼）

基準：`cloud/stack-1226-e` @ `3eecda0c1`。路徑省略 `assets/scripts/`。
方法：讀碼＋一次臨時探針測試（真設定資料、假引擎）。沒有在真瀏覽器實機操作。

## 結論先講
1. 征伐打的是**整個勢力**，不是某座城；沒有「點敵城出征」。
2. 打贏只扣敵方（領地數 −1、兵 −30%），玩家拿黃金；**玩家的領地、城數、收入、兵源都不增加**。畫面卻寫「奪下一塊領地」。
3. 地圖顏色由「各勢力領地**數量**」按比例重分十三州，和打了哪裡無關。
4. 存檔的 `territories` 欄位可以記「某城歸玩家」，不必加欄位；但目前沒有任何遊戲流程寫它。
5. 敵方**不會**把地打回去；他們來犯而玩家守住，反而再扣一塊領地。

## ① 出征實際打誰
- `ui/coreux/CampaignModel.ts:64 sortie(d, nationId)`：參數只有勢力 id；`ui/coreux/CampaignLayout.ts:34 campaignBoard` 列的是勢力名單。
- `core/systems/RivalNations.ts:417 autoResolveBattle(world, id, …)`：我方前 3 強戰力 ×80 ×(0.8~1.2) 對上該勢力**總兵力** ×(0.8~1.2)，自動結算，沒有戰場。
- 大地圖點城只開說明卡（`ui/world/WorldMapPanel.ts:1076`；`ui/coreux/CityCardEntry.ts:35` 只處理返回），沒有出征鈕。
- 每季最多 2 次（`assets/resources/data/world-stage/campaign-quota-tuning.json`）。

## ② 打贏後的變化
| 項目 | 變化 |
|---|---|
| 敵方兵力 | −30%（敗：−10%） |
| 敵方領地數 `rivals[].territories` | −1（本來 0 就不扣） |
| 敵方邦交 | −50、解除同盟、進入交戰 |
| 玩家黃金 | +500＋敵損兵/10 |
| 玩家領地 `session.territories` | **不變** |
| 玩家城數／收入／兵源上限 | **不變**（兵源上限看太守府等級，不看領地） |

- `setTerritories`／`loseTerritory`（`GameSession.ts`）在整個 `assets/scripts` 沒有呼叫端，所以玩家領地永遠只有開局的 `home-city` 一筆。
- 領地歸零的勢力在下一次換季標為滅亡（`core/systems/RivalPlayerEvents.ts:112`）。
- 年度「天下大亂」會把他國重置成開局值（`RivalNations.ts:295 applyEraShift`）。

## ③ 地圖哪裡變色、由什麼決定
兩層：
- **州色**：`GameSession.ts:5767 hallMapOwners` → `core/systems/HallMapOwnership.ts:68 allocateHallMapOwnership`。依各勢力（玩家＝`territories.length`）領地數比例分 13 州，根據地州優先。
- **城色**：`ui/world/anim/WorldMapCityOwners.ts:29 resolveCityOwners`，優先序：季末事件強制值 > `data/world-city-owner.v1.json`（12 座飛地）> 所在州的持有者。由 `ui/world/WorldMapEntry.ts:254 _applyMarks` 套用。共 61 城。
- 季末演出的城池易主只是演出：`season-show-tuning.json` 的 `restoreOwners: false`，不寫存檔（`ui/world/SeasonCycleMount.ts:212`）。

探針（開局 14 勢力共 31 領地，玩家 1；玩家根據地以荊州為例，反覆戰勝同一勢力）：
| 打誰 | 第幾勝州色才變 | 變了什麼 |
|---|---|---|
| 魏（5） | 第 4 勝（剩 1） | 兗州 魏→劉表、豫州 劉表→孫堅 |
| 袁紹（4） | 第 3 勝（剩 1） | 冀州 袁紹→劉表、豫州 劉表→孫堅 |
| 呂布（1） | 第 1 勝 | 并州 呂布→劉表、豫州 劉表→孫堅 |

也就是大多數勝場地圖**完全沒變**，變的時候地也不是給玩家（玩家始終 1 州）。

## ④ 存檔欄位夠不夠
| 欄位 | 內容 | 備註 |
|---|---|---|
| `territories` | `{id, isHome}[]`（玩家領地） | 非預設才寫（`GameSession.ts:11488`），讀檔 `:11555` |
| `rivals.nations[].territories` | 他國領地**數** | 沒有記是哪幾城 |
| `hallMapOwners` | 州→勢力 | 每次由領地數重算，改它沒有用 |

- **可行**：`normalizeKeepTerritories`（`core/systems/LifespanSave.ts:89`）接受任何非空、不重複的 id，加一筆 `{id: 城id, isHome: false}` 就能記「此城歸玩家」，探針已確認讀進來再存出去不掉。不用加欄位、不用升版本。
- **但要一起處理**：
  - `territories.length` 已被州色分配、霸權／天下大亂判定、主城面板「領地 N」、對白狀態讀取；加城會同時影響這些（玩家會開始分到更多州）。
  - 地圖城色目前不讀 `territories`，要讓 `_applyMarks` 把玩家城併進強制值。
  - 「哪座敵城被拿走」只能從玩家清單反推；敵方仍只有數量。AI 之間的城池歸屬沒有持久化。
  - 他國是整包重置（天下大亂）時，玩家城仍保留，總數會多出來，要決定規則。
  - 雲端同步白名單沒有 `territories`（目前公開版也沒設伺服器）。

## ⑤ 敵方會不會打回來
- 會**來犯**：換季時交戰或邦交 ≤ −40 的勢力依性格機率進攻（`GameSession.ts:5966 _tickRivals`）。
- 但用的是同一個 `autoResolveBattle`：玩家守住 → 來犯方領地 −1；玩家輸 → 來犯方只少 10% 兵，**玩家不掉地、不掉兵、不掉錢**。
- 唯一會扣玩家資源的是南蠻這類劫掠（定期扣糧與兵，不扣地）。
- `core/systems/HereditaryKeep.ts:42` 已有「主城不可失、外圍可失」的規則，但沒有呼叫端，可直接拿來做反攻。

## 給設計（D 線）的最小接法建議
1. 出征改帶目標城 id（先限相鄰城，可重用 `core/world/AttackTargetCity.ts` 的挑法）。
2. 勝利時把城 id 加進 `territories`，地圖把它塗玩家色。
3. 敵方來犯勝利時呼叫現成的 `loseTerritory`。
4. 收入與兵源要不要隨城數增加是新規則，需企劃定數值；目前完全沒有這條線。
