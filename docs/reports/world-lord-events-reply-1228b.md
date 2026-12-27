# 諸侯戰報接線（回總PM 1510）

補丁 `docs/patches/world-lord-events-1228b.patch`（底 `cloud/stack-1228-b` 3035115aea）。開關照舊關著，不加存檔欄位。

## 給畫面組用的查詢（`core/managers/GameSession.ts`）
- `peekLordWorldEvents()`：最近一次換季諸侯之間真的發生的事（只讀）。讀檔、新局、天下大亂、開關關著時是空的（天下大亂那一季諸侯剛打完的事件也一併清掉；每季結算開頭先清，不會殘留上一季的）。
- `peekLordWorldWar(warId)`：該場戰事紀錄，`rounds[].attackerLoss／defenderLoss` 是真正結算的折損（含盟軍）。一場仗有多回合，取 `round.season === event.season` 那一筆。
- 要在 `advanceSeason()` 完成後讀；`setSeasonWorldSink` 回呼當下諸侯這一季還沒結算。

## 諸侯互打的戰鬥事件
3035115aea 本來就有寫（`shared/lords/WorldRules.ts` 的 `fight()`）：分出勝負寫 `battle`，僵持寫 `stalemate`，兩種都帶 lordId、targetLordId、cityId、warId。表上 :513 那一行只是打玩家的另一條路。規則碼沒改。畫面請兩種都演／或只演 `battle`，由你們定。

## 表中未查證的三項
- `warDeclared` 寫入點：`WorldRules.ts` `apply()` 的 `declareWar`。
- 季基準：`event.season` ＝換季後的 `totalSeasonsElapsed`（剛開始的那一季）；`setSeasonWorldSink` 給的 `seasonIndex` 是剛結束的那一季，所以用 `seasonIndex + 1` 比對是對的。
- 勢力名：`ui/world/anim/WorldMapNationNames.ts` 的 `nationName(id)`（帶「軍」字，查不到回 undefined）；要君主名用 `ui/world/SeasonLordNames.ts` 的 `seasonLordName(id, false)`（有保底）。城名：`ui/world/anim/WorldMapCityNames.ts` 的 `cityName(city)` 吃城物件（`id`、`nameKey`）不是 id；查不到城物件時用 `core/world/CityZhNames.ts` 的 `cityZhFallback(id)`（照 `SeasonParadeLayer` 的寫法）。

## 和表的差異
- 事件種類以 `shared/lords/WorldRules.ts` 的 `WorldEventKind` 為準：`deserted`、`allianceBroken` 兩種都有。`core/world/WorldEventContract.ts` 的手抄型別少了 `deserted`，接真資料時請改 import shared 的。
- 玩家自己出征打下城的事件不在這個佇列（本次只做諸侯之間）。
