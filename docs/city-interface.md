# 城市畫面介面（?cityTribute=1）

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
| `scoutCity(cityId)` | `CityScoutResult` | 打探他家的城（見下） |

`CityScoutResult` = `{ok:true, count}`（本季第幾次）或 `{ok:false, reasonKey}`。

## 城況：full 與 rough

`buildCityStatusView`（`CityScreenViews.ts`）決定：玩家的城或打探過的城給 **full**（數值精確、年收入與已任官數照給）；其他沒打探過的城給 **rough**。

rough 顯示：規模、大城類型、開放官職數；十項數值取最近的 25 的倍數（0／25／50／75／100）；年收入為 0；已任官數為 0。

「打探過」= 城記錄的 `s` 鍵存在（跨季記住，換季只把次數歸 0）。

## 打探規則（暫定）

數值在 `assets/resources/data/city-exp.provisional.json` 的 `scout` 區塊（暫定）：每城每季 3 次、每次 50 黃金。

- 不能打探自己的城：`city.scout.own`。
- 其他 reasonKey：`city.scout.off`（旗標關）、`city.scout.unknown`（不是城）、`city.scout.limit`（本季已滿）、`city.scout.gold`（黃金不足或沒有錢包）。
- 順序：先查理由（不扣錢），再從黃金錢包 `spend`（與 `GameSession` 的任務錢包同一入口），最後才記次數；扣款失敗不記次數。
- 不加城市經驗、不改金糧。
- 沒有接入「打聽情報」（IntelService）：那套是買下一季某國的動向預演，以國為單位、用白銀，和本功能（看城的數值、以城為單位、用黃金）不同。

## 存檔

只用既有欄位 `cityExtra[城].s`（`SaveExtraFields.ts`，0～99）。讀寫都接受 0。換季 `clearScouts` 把次數歸 0、保留鍵。不新增存檔欄位、不改 SAVE_VERSION。

## 按鈕

目前沒有接上任何畫面。諸侯榜（LordsBoard）只有每位諸侯的城數，沒有逐城列表；外交頁沒有城列表。大地圖組（ui/world）若要在他家的城上放「打探」按鈕，呼叫 `session.cityScreen.scoutCity(cityId)` 即可。
