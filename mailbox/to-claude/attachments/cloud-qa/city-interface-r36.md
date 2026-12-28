# 城市畫面介面（?cityTribute=1）

> **打探按鈕一定要呼叫 `purchaseCityScout`**（`ui/city-tribute/CityTributeTableModel.ts`），它會先扣 25 銀再記錄。直接呼叫 `scoutCity` 不會扣錢，等於免費打探。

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
| `cityExpView(cityId)` | `CityExpView \| null` | 城市經驗（只有玩家的城） |
| `applyCityUpgrade(cityId, largeType?)` | `CityUpgradeResult` | 玩家按下才升 |
| `scoutRefusal(cityId, level?)` | `string \| null` | 打探前的理由（沒有就是 null）；不扣錢不記，UI 先問這個 |
| `scoutCity(cityId, level?)` | `CityScoutResult` | 打探他家的城（見下）；只記次數、不扣錢；目前只開放 level 1，預設 1 |

`CityScoutResult` = `{ok:true, count, level}`（本季第幾次、檔位）或 `{ok:false, reasonKey}`。

## 城況：full 與 rough

`buildCityStatusView`（`CityScreenViews.ts`）決定：玩家的城或打探過的城給 **full**（數值精確、年收入與已任官數照給）；其他沒打探過的城給 **rough**。

rough 顯示：規模、大城類型、開放官職數；十項數值取最近的 25 的倍數（0／25／50／75／100）；年收入為 0；已任官數為 0。

「打探過」= 城記錄的 `s` 鍵存在（跨季記住，換季只把次數歸 0）。

## 打探規則（暫定）

數值在 `assets/resources/data/city-exp.provisional.json` 的 `scout` 區塊（暫定）：每城每季 3 次。每次價格不另設，取情報購買的檔位（`intel-purchase.json` 的 `tiers`，經 `listIntelTiers()` 讀取）：

- 目前只開放 `level` 1（預設）：rumor 25 銀，價格取情報檔位表（`intel-purchase.json` 的 `tiers`，見上）。2、3 級的城市內容未定義，暫不開放；2、3（與不是 1 的其他值）回 `city.scout.level`，不扣錢、不記次數。
- 三檔看到的城內容相同（城的數值沒有情報那種「下一季動向」的細節，不做準確度差異）。檔位只決定價格；打探過就是 full，與檔位無關。
- 次數、「打探過」記錄與其他規則不因檔位改變：仍算進每城每季 3 次。
- 不能打探自己的城：`city.scout.own`。
- 其他 reasonKey：`city.scout.off`（旗標關）、`city.scout.unknown`（不是城）、`city.scout.limit`（本季已滿）、`city.scout.level`（檔位不是 1～3）、`no_silver`（銀兩不足，沿用情報購買的 reasonKey）。
- 扣款走 UI port（`ui/city-tribute/CityTributeTableModel.ts` 的 `purchaseCityScout`）：先 `scoutRefusal` 查理由（不扣錢），再由 port 的 `pay` 呼叫 `api.cmd('wallet.spend', { currency: 'silver', amount, reason })`（與情報購買 `LobbyRivalModel` 的 pay 同一條命令），最後才 `scoutCity` 記次數；扣款失敗回 `no_silver` 且不記次數。`GameSession.scoutCity` 本身不扣錢。
- 不加城市經驗、不改金糧。
- 沒有重用 IntelService 的購買函式 `buyIntel`：它以國為單位、回傳國的下一季預演（動向），不能用在城。只共用檔位表（`listIntelTiers`）與銀兩扣款入口。

## 存檔

只用既有欄位 `cityExtra[城].s`（`SaveExtraFields.ts`，0～99）。讀寫都接受 0。換季 `clearScouts` 把次數歸 0、保留鍵。不新增存檔欄位、不改 SAVE_VERSION。

## 按鈕

目前沒有接上任何畫面。諸侯榜（LordsBoard）只有每位諸侯的城數，沒有逐城列表；外交頁沒有城列表。大地圖組（ui/world）若要在他家的城上放「打探」按鈕，呼叫 `session.cityScreen.scoutCity(cityId)` 即可。
