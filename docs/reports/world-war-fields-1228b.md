# 天下戰事補欄位（底 cloud/stack-1228-b 46339de935）

## 做了什麼
- ① 出兵城：換季事件裡的 `warDeclared` 多帶 `fromCityId`。模擬原本沒有「從哪座城出兵」，所以在宣戰當下定一條規則：和目的城相鄰、屬於攻方、守軍最多的那座（同數取城代號小的）。只放在事件上，不進存檔、不影響戰鬥結果與亂數。**這條規則是我定的，要改請說。**
- ② 守城戰果：新增 `GameSession.recordLordWorldDefense(warId, playerWon, attackerLoss, defenderLoss)`。結果（warId、cityId、outcome、season）排進和換季同一個事件佇列。城已被另一筆仗打走時，這筆收兵、不再結算。
- ③ 演過的不重播：新增 `core/world/WarShowSeen.ts`，記在本機（localStorage，按家族代號分開；重開新局自動丟掉）。**沒有新增存檔欄位。**

## 演出分支要接的兩處（94af318cc2 目前沒接，合併時要改）
1. `WorldWarShow.originCity`（`WorldWarShowLayer._origin` 呼叫）現在是挑直線最近的城，和上面的規則可能不同城。改成 `WarScene` 帶 `evs.find(e => e.kind === 'warDeclared')?.fromCityId`，沒有就不演行軍，`originCity` 刪掉。
2. `playedWarKeys`（只在記憶體）改用 `loadWarShowSeen(sys.localStorage, session.clanUuid, season)` 傳給 `buildWarPlan`，演完用 `markWarShowSeen` 記下。不接的話，重開後玩家攻下的城會再演一次。

## 目前的限制
- 諸侯現在不會打玩家，也沒有守城戰場，②只是入口，遊戲裡還走不到。接的人要自己處理玩家失去領地（`_territories`）。
- 諸侯之間的事件佇列不存檔：換季後沒開大地圖就關遊戲，那一季的演出就看不到了（不會重播，但也不會補播）。
- 換裝置或清掉本機資料，玩家攻城那段會再演一次。

## 若要跨裝置或補播，需要的存檔欄位（還沒加，等點頭）
| 欄位 | 內容 | 用途 |
|---|---|---|
| `worldWarSeen` | 字串陣列，最多 200 | 換裝置不重播 |
| `worldSeasonEvents` | 最近一季的事件陣列 | 關遊戲後還能補演 |

## 驗證
- `tsc -p tsconfig.test.json --noEmit` 通過；RULE_VER 指紋一致。
- 全套測試 23360 過、2 敗、4 略過；兩敗是底版本來就有的（政策檔檢查、框圖美術缺）。全套起跑後我又加了「城已被打走就收兵」那一小段，之後只重跑諸侯與天下相關 49 測（全過），沒有再跑全套。
- 沒有開遊戲畫面實測。
- 另一個沒看過過程的子代理審過；它點的守城收兵已修（該修正沒有再送審），演出分支兩處接線寫在上面。
