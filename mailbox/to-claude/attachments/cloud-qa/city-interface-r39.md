# 城市畫面介面（?cityTribute=1）

> **打探按鈕一定要呼叫 `purchaseCityScout`**（`ui/city-tribute/CityTributeTableModel.ts`），它會先用 `cityScoutPrice` 算出實際扣款額（沒持有時 1 檔 25、2 檔 60、3 檔 120 銀，持有同國較高情報時會扣差額）再扣款與記錄。直接呼叫 `scoutCity` 不會扣錢，等於免費打探。

唯一的城市介面文件。型別在 `assets/scripts/core/systems/CityContract.ts`，實作在 `GameSession.cityScreen`（`assets/scripts/core/managers/GameSession.ts`）。旗標關閉時全部回 null／拒絕。
打探的設計脈絡見 `docs/design/scout-entry-spec-1228.md`（該檔的「沒有 CityScreenApi 方法」等句已過時，以本檔為準）。

## CityScreenApi

| 方法 | 回傳 | 說明 |
|---|---|---|
| `cityStatusView(cityId)` | `CityStatusView \| null` | 城況；`detail` 標明 full／rough（見下） |
| `officerPostsView(cityId)` | `OfficerPostsView \| null` | 官職頁 |
| `officerCandidates(cityId, postId)` | `OfficerCandidateView[]` | 任命候選人 |
| `setOfficerAppointment(cityId, postId, generalId, move?)` | `{ok}` 或 `{ok:false, reason}` | 任命／拿下 |
| `autoAppointOfficersRealm()` | `number` | 全境自動任命，回傳換格數 |
| `cityExpView(cityId)` | `CityExpView \| null` | 城市經驗（只有玩家的城）；`cityName` 來自 `CityZhNames`（同大地圖城名保底）；`lastSeason` 目前回空陣列（見下） |
| `cityUpgradeCheck(cityId, largeType?)` | `CityUpgradeCheckView` | 升級條件（只讀，不改狀態、不扣費）；見下 |
| `applyCityUpgrade(cityId, largeType?)` | `CityUpgradeResult` | 玩家按下才升；成功回前後數字與新增項目，失敗回代碼；見下 |
| `scoutRefusal(cityId, level?)` | `string \| null` | 打探前的理由（沒有就是 null）；不扣錢不記 |
| `cityScoutPrice(cityId, level?)` | `CityScoutPriceResult` | 打探實際扣款額（唯一價格路徑，見下）；不能打探回 reasonKey；UI 先問這個 |
| `scoutCity(cityId, level?)` | `CityScoutResult` | 打探他家的城（見下）；只記次數、不扣錢；目前只開放 level 1，預設 1 |

`CityScoutPriceResult` = `{ok:true, amount}`（要扣的銀兩）或 `{ok:false, reasonKey}`（與 `scoutRefusal` 同一套理由）。

`CityScoutResult` = `{ok:true, count, level}`（本季第幾次、檔位）或 `{ok:false, reasonKey}`。

## 城況：full 與 rough

`buildCityStatusView`（`CityScreenViews.ts`）決定：玩家的城或打探過的城給 **full**（數值精確、年收入與已任官數照給）；其他沒打探過的城給 **rough**。

rough 顯示：規模、大城類型、開放官職數；十項數值取最近的 25 的倍數（0／25／50／75／100）；年收入為 0；已任官數為 0。

「打探過」= 城記錄的 `s` 鍵存在（跨季記住，換季只把次數歸 0）。

## 打探規則（暫定）

數值在 `assets/resources/data/city-exp.provisional.json` 的 `scout` 區塊（暫定）：每城每季 3 次。每次價格不另設，取情報購買的檔位（`intel-purchase.json` 的 `tiers`，經 `listIntelTiers()` 讀取）。實際扣款額由 `cityScoutPrice` 算出，畫面顯示與扣款都用這個值（只算一次）：

```
cityScoutPrice(cityId, level) = max(最低檔價, 檔位價(level) − 持有價)
```

- 最低檔價＝情報檔位表第一檔（25）；持有價＝同季同國、玩家已持有情報的檔價（無主之城為 0）。
- 三個例子（同國、同季）：沒持有 → 25／60／120；持有 25 再買 60 → 35；持有 60 或 120 再買 60 或 25 → 25。同國另一座城拿到同一個持有價。

- 檔位 1／2／3 ＝ rumor／scout／spy，價格 25／60／120 銀（取情報檔位表）。檔位 4 以上或非整數回 `city.scout.level`，不扣錢、不記次數。
- **每一檔都看到**：（a）這座城的詳細數值（打探過就是 full，與檔位無關）；（b）城主勢力的情報，依該檔的準確度，用 `buyIntel` 同一套結果（同季同國同檔＝同一份）：1 檔只答「下一季有沒有動靜」，2 檔給方向，3 檔給對象與件數。
- 情報只存在本機的 `intelBought`（與情報購買同一欄，不送伺服器）；不新增欄位、不改 SAVE_VERSION。
- 同季同國已有同檔或更高的情報：不重買、不降級記錄；價格仍是該檔價（城的詳細數值照給），情報部分不另收錢。
- 無主之城（沒有城主勢力，或城主已滅亡）：只開放 1 檔，只給城的詳細數值、沒有城主情報；2、3 檔回 `city.scout.level`，不扣不記。
- 次數、「打探過」記錄與其他規則不因檔位改變：仍算進每城每季 3 次。
- 不能打探自己的城：`city.scout.own`。
- 其他 reasonKey：`city.scout.off`（旗標關）、`city.scout.unknown`（不是城）、`city.scout.limit`（本季已滿）、`city.scout.level`（檔位不是 1～3）、`no_silver`（銀兩不足，沿用情報購買的 reasonKey）。
- 扣款走 UI port（`ui/city-tribute/CityTributeTableModel.ts` 的 `purchaseCityScout`）：先 `cityScoutPrice` 查理由與價（不扣錢），再由 port 的 `pay`（傳入同一個 `amount`）呼叫 `api.cmd('wallet.spend', { currency: 'silver', amount, reason })`（與情報購買 `LobbyRivalModel` 的 pay 同一條命令），最後才 `scoutCity` 一次記下次數與城主情報（同一次存檔，`hold` 壓住到放行）；扣款失敗回 `no_silver` 且不記次數、不記情報。`GameSession.scoutCity` 本身不扣錢。
- 不加城市經驗、不改金糧。
- 城主勢力：大地圖城主表（`worldTableView` 的 `cityOwner`，與畫面一致）給的勢力 id；玩家自己的城不適用。情報直接用 `buyIntel`（國為單位），不需要城的額外對應。

## 升級介面（cityUpgradeCheck／applyCityUpgrade）

規則不變，只把現行 `CityDevelopment.checkCityUpgrade` 的結果攤開給畫面。第一次升級（殘破→小城）只看經驗（現行 `city-exp.provisional.json` 階段 0 的產業門檻為 0）；中城→大城要選大城類型並達該類型主產業門檻；大城→都城要主產業與次產業門檻。

`cityUpgradeCheck` 回傳：

- `ok`：可以升（等同 `code === 'ok'`）。
- `code`：`ok`／`flag_off`（旗標關）／`not_player_city`／`max_tier`（已是都城）／`large_type_not_chosen`（大城步驟沒選類型）／`exp`（經驗不足）／`item`（產業不足）。
- `currentTier`／`nextTier`：`{id, name}`；都城沒有 `nextTier`；旗標關、不是玩家的城時兩者皆 `null`。
- `conditions`：逐項一筆 `{code, current, required, met}`。`code` 為 `exp`、產業 id（例如 `commerce`），或 `large_type`（大城還沒選類型時，`current` 0、`required` 1、`met` false）。已是都城時為空陣列。

`applyCityUpgrade` 回傳（`CityUpgradeResult`）：

- 成功：`ok`、`success: true`、`scale`、`largeType`，以及 `before`、`after` 兩組 `CityUpgradeSnapshot`（`tier`、`population`、`postCount`＝該規模官職數、`goldPerSeason`、`grainPerSeason`），與 `added`（`{code, before, after}` 陣列，來自既有 `buildCityExpView` 的 `gains`）。
- 失敗：`ok: false`、`success: false`、`code`（同上 `CityUpgradeFailCode`）、`reason`（舊的中文字串，保留給既有呼叫端）。
- 前後數字各由既有計算算一次：規模與官職數（`postCountOfScale`）、人口（`withDevScale` 後的城）、本季金糧（`cityTributeRowOf`，本季、不含官職乘數）。升級只改規模，所以人口與本季金糧前後相同（既有計算不讀規模）；這是實際結果，不是漏算。

費用：目前不收費，結果沒有 `cost` 欄位，升級不扣銀兩與糧草。

不做（之後另案）：升級費用、圍城與議和時暫停升級、假資料來源（fake-source）。

`cityExpView.lastSeason`：上一季來源表沒有可接的既有資料（同季計數器換季即丟，不跨季保留），所以目前回空陣列。之後若要顯示上一季來源，需要先存一份上季快照，那會是新的存檔欄位，屬另案。

## 存檔

只用既有欄位 `cityExtra[城].s`（`SaveExtraFields.ts`，0～99）。讀寫都接受 0。換季 `clearScouts` 把次數歸 0、保留鍵。不新增存檔欄位、不改 SAVE_VERSION。

## 按鈕

目前沒有接上任何畫面。諸侯榜（LordsBoard）只有每位諸侯的城數，沒有逐城列表；外交頁沒有城列表。大地圖組（ui/world）若要在他家的城上放「打探」按鈕，呼叫 `purchaseCityScout`（見上，不可直接 `scoutCity`）即可。
