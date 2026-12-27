# 中斷測試補測（底 b49e44fe5d）

## 修好（依序疊）
| 補丁 | 中招 | 修法 |
|---|---|---|
| dc-16-ransom | 俘虜贖回：人先放走落盤、黃金走指令晚一步，中途關掉兩邊都沒了（測試裡 7500） | 同一筆寫入 |
| dc-17-shopgame | 街市店面小遊戲：次數與熟練度先落盤、獎勵晚領，中途關掉白玩一次、40 銀和物品沒了 | 同一筆寫入 |
| dc-18-more-tests | `tests/CostCrashMore.test.ts` 11 列 | |

都不動 RuleVersion 與共用規則檔。

## 通過
爭風吃醋選項 B、行會雜差工錢、烹飪銀兩、學府知識商店（買戰法、升學堂）、結業商店、派遣領黃金（兩個入口）、任務榜黃金（換季結算）。

## 沒改，要裁
1. **抽到已有的人，重複卡只在記憶體**（`ui/scenes/LobbyScene.ts` `_enrollGachaGenerals` → `_routeGachaOwnedDuplicates`）：錢和保底已存，卡要等分流做完才入帳。
   - 第二年起是三選一彈窗：彈窗開著多久，窗口就多長；這時關頁，那張卡就沒了。要修得把「待分流的重複卡」存進存檔（新選填欄位）。
   - 第一年自動升星：窗口只有毫秒級；可不加欄位，但要把招募流程的升星挪到扣款那一筆裡，動到畫面流程，未做。
   - 重現列放在 `CostCrashMore.test.ts` 的 `PENDING_ROWS`（現況會紅，不進整套）。
2. **爭風吃醋的狀態完全不存**（`core/systems/BondingJealousyRuntime.ts`）：每年上限、被抓次數、稱號重開就歸零，所以選項 C 的銀兩可重複拿；提親被拒次數與冷卻也只在記憶體。要新存檔欄位。
3. **烹飪熟練度從沒發出去**（`ui/life/cocos/LifeProtoScene.ts` `applyCookingReward`）：傳的技能 id 是 `cooking`，資料裡只有 `cooking_brew`，結果靜默失敗，畫面卻寫有加經驗。要改成哪個技能 id 由企劃定。

## 仍沒蓋到
新的監獄選擇頁（同一支 `ransom()`，接線沒跑）；剛俘虜、還沒入獄時的贖回選項（沒查）；升星卡那列直接呼叫 `_routeGachaOwnedDuplicates`。全部是無頭測試。
