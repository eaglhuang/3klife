# 打探入口規格（1228）

> 更新（本次）：介面與規則以 `docs/city-interface.md` 為準；`scoutCity` 已在 CityScreenApi，限他家的城，費用與次數見該檔。2、3 級的城市內容未定義，暫不開放（只開放 level 1，扣 25 銀，檔位價取情報檔位表）；扣款改走 UI port 的 `wallet.spend`，`GameSession.scoutCity` 不扣錢。下文「不在 CityScreenApi」「費用沒定義」為舊狀態。

狀態：規格；本次沒有改任何 ui/world 檔，也沒有新增 CityScreenApi 方法。依據：a3dc1db14b＋1644 裁決基底。

## 一、可用的函式（既有）

都在 `assets/scripts/core/managers/GameSession.ts`，只在 `?cityTribute=1` 下生效。

| 函式 | 參數 | 回傳 | 行為 |
|---|---|---|---|
| `recordCityScout(cityId: string)` | 城 id | `number`：該城本季目前打探次數 | 次數加一（上限 `SAVE_EXTRA_LIMITS.scoutMax` = 99，見 CityExtraSave.countScout）。旗標關閉、或不是玩家的城，回 0 且不寫入。 |
| `cityScoutCount(cityId: string)` | 城 id | `number` | 讀本季次數；換季後為 0。 |

- 換季：季結算時 `clearScouts` 清掉所有城的打探次數（CityExtraSave.ts，存檔欄位 `s`）。
- 不加城市經驗、不扣金糧，打探不呼叫 `recordCityActivity`。
- 注意：這兩個方法目前**不在 `CityScreenApi`**（core/systems/CityContract.ts:132）。大地圖組只拿得到 `session.cityScreen`，所以現在拿不到。

## 二、按鈕顯示什麼

- 剩餘次數 = 99 − `cityScoutCount(cityId)`。目前沒有「每季配額」，99 只是存檔上限；若企劃要更小的配額，需另定數值（未定義）。
- 費用：銀兩，取情報購買檔位價 25／60／120（level 1／2／3，預設 1；0158 裁定，不再另收 50 金）。
- 不顯示的情況：旗標關閉；不是玩家的城（`recordCityScout` 回 0）。

## 三、放置位置（不動 ui/world）

1. **各城收益總表**（`assets/scripts/ui/city-tribute/CityTributePage.ts`，由 `openCityTributeTable` 開）：展開列（`cityTributeToggleRow`）內加一顆按鈕，只對玩家的城顯示。不在 ui/world，可由本線接。
2. **城市狀態頁**（`cityStatusView(cityId)`，組裝在 `core/systems/CityScreenViews.ts` 的 `buildCityStatusView`）：要在 `CityStatusView` 多一個欄位（例如剩餘次數）才能顯示；這屬於 CityContract 變更，需另案。畫面本身由大地圖組畫，按鈕歸他們。
3. 季報（SeasonReportComposite）只開各城收益表，不建議放按鈕。

## 四、大地圖組要呼叫的函式與回傳

- 點打探按鈕時呼叫：`session.recordCityScout(cityId)`。
- 回傳值就是新的本季次數；畫面顯示剩餘 = 99 − 回傳值。
- 回傳 0 時：視為「不可打探」，不要顯示按鈕或顯示停用。
- 不得自己計數、不得直接寫存檔欄位、不得讀 `.meta`。
- 點完後照 LobbyScene 的做法存檔（`if (session.hasSaveService) await session.save()`）。
- 若要用 `session.cityScreen` 取得打探，需先在 CityScreenApi 加 `scoutCity(cityId): { ok: true; count: number } | { ok: false; reason: string }`，由 `cityScreen` getter 轉給 `recordCityScout`。這是建議，尚未實作，需總 PM 同意。

## 五、未定義／待裁

- 每季配額（目前只有 99 的存檔上限）。
- 2、3 級的城市內容未定義，暫不開放（目前只 level 1，25 銀）。
- 是否要開放非玩家的城（目前規則只給玩家的城）。
