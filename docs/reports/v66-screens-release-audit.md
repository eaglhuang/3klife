# v66 新畫面的借圖與歸還（讀碼；底 fe7aeec738，對照 cloud/stack-1230-a）

沒有讀信箱附件 v66-on-fe7aeec738.patch（本線不讀寫信箱），查的是公開分支上的程式。真引擎的記憶體、引用數都沒量。

| 畫面 | 載入處 | 歸還處 | 結果 |
|---|---|---|---|
| 天下戰事演出 | `WorldWarShowLayer.ts:141-145` 地理資料、`:193-200` 煙與斬擊貼圖（scope） | `:178-185` dispose；由 `WorldMapPanel` 的 `_endWarShow`（關閉 `hide()`、`onDestroy`、演完）呼叫 | 有還 |
| 天下戰事演出 | `WorldWarShowLayer.ts:431` 主將頭像 `borrowInto` | 節點銷毀時 | 有還 |
| 巡遊／事件演出 | `SeasonParadeEventShow.ts:337` 立繪 `borrowInto` | `destroy()` 銷毀節點時 | 有還 |
| 巡遊資料 | `SeasonShowEntry.ts:40,48` `resources.load` JSON 兩份 | 沒有 | 常駐小資料表，只登記，不補 |
| 店面小遊戲 | `LifeShopGamePanel.ts` 只有色塊與文字，沒載圖 | 關閉 `root.destroy()`（`:160`） | 無需歸還 |
| 俘虜贖回 | `PrisonActionButtons.ts:52` 複製按鈕節點，沒載圖 | 隨面板銷毀 | 無需歸還 |
| 宿舍劇情（`LifeWeekEntry`） | 透過 `UxPage` 畫背景、立繪 | `close()` 有 `hide()`；父層直接銷毀時原本沒還 | **漏，已補** |
| 第一年相遇頁 | `FirstYearMeetPage.ts:31,66` `UxPage` | 按完成有 `hide()`；父層銷毀（`:76` 那條路）原本沒還 | **漏，已補** |

## 漏點與補丁（uxpage-destroy-release-1230d.patch）
`ui/coreux/UxPage.ts` 只在 `hide()` 呼叫 `painter.clear()`。節點直接被銷毀時，背景大圖與半身像的借用（`getBigImageCache().acquire`）不會 release，那幾張在快取裡一直算「使用中」，淘汰不掉。現在節點銷毀時也 clear()；所有用 `UxPage` 的畫面一起受惠。測試用假引擎數 release 次數（沒補時 0、補後 1）；真引擎銷毀中途呼叫 clear() 沒跑過。

## 只登記、沒改
- `ui/components/LordInteractionPanel.ts:127-144` 浮字每次建立、演完銷毀，沒用物件池。
- 名稱與匯入搜尋找的畫面，可能有漏；`WorldReportOverlay` 只有 `close()` 會 clear()，銷毀路徑沒查內容有沒有大圖。

## 測試
- 套在 cloud/stack-1230-a：全套 24076 過／5 紅。
- 套在 fe7aeec738：新測試單跑過、tsc 與自繪守門過；全套中途崩（假引擎 `loadAny` 拋 `cb is not a function`，堆疊在 ResourceManager 的重試計時器），沒有總數。沒有驗證不套補丁是否一樣會崩。
