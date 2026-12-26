# 畫面分層樣板：招賢頁

套用：底 `cloud/stack-1226-e`（2ad47a228），`git apply docs/patches/recruit-layering.patch`。

## 分層

| 層 | 檔 | 內容 |
|---|---|---|
| 資料層 | RecruitModel.ts | 翻譯鍵＋參數、數值、狀態、動作名稱；不翻字（人名、路人傳聞本來就是字） |
| 版面層 | RecruitLayout.ts ＋ ui-spec/layouts/recruit-hall-ux.metrics.json | 固定值在設定檔（直橫各一組），程式只放計算 |
| 繪製層 | RecruitPage.ts（共用 UxPage／UxPainter） | 沒有改 |

## 為什麼沒沿用 UCUF 的 layouts／skins

- UCUF layout 是固定節點樹＋Widget 對齊。本頁面板高度、立繪大小、字級、格子寬都依內容與安全區計算，頁數與傳聞列有無也會改變排法，節點樹寫不出來。
- 現有 `recruit-hall-main.json` 是舊頁（`?recruitLegacy=1`）的橫式 1920×1080 節點樹，沒有直式，舊頁仍在用，不能改。
- 顏色沿用共用元件現有的色名（UxStyle），沒有新增。
- 所以放 `ui-spec/layouts/<頁名>-ux.metrics.json`：只放數值。`.meta` 是雲端手寫，**請本機用 Cocos 開啟確認**。

## 怎麼看、怎麼驗

- 列出每個元件的位置與文字（直橫版）：`npx ts-node --transpile-only --project tsconfig.test.json tests/coreux/recruitDump.ts`（`--all` 列全部 15 種螢幕）。
- 位置對照：基準檔 `recruit-layout.golden.txt` 是用**改動前**的版面碼產生的；15 種狀態（含有無傳聞、超長字）× 15 種螢幕（含 667×375、375×667 矮螢幕），比對每個元件的全部欄位，改動後雜湊全部相同。哪裡不同：改前改後各印一次清單再 diff。基準綁武將、卡池資料，那邊改數值時要用 `--write` 更新。
- 擋 cc：`node tools_node/check-ui-layering.js`；測試也會跑。新頁分層後把檔名加進名單。
- 招賢館兩組測試 18/18、`tsc` 0 錯、`check-ui-selfdraw.js` 通過、`validate-ui-specs.js` 通過（原有警告）。

## 沒做到／注意

- 沒開 Cocos，沒看實畫面；JSON 匯入沿用 UxPainter 旁既有寫法（AcademyMobileSkin 匯入 ui-palette.json），打包沒實測。
- `tests/CoreUxRecruit.test.ts`、`RecruitLobbyWire.test.ts` 由 `npm run test:unit` 自動找到並執行（本頁先前寫「沒有入口會跑到」是錯的，已更正）。套上補丁後跑完整套件：22 個紅、和未套補丁時名稱相同。
- 共用標題列 `uxHeader`、`UX_MIN` 照指示不抽；設定檔的 `headH` 與標題列高度是兩份，有測試鎖住。
- 版面層仍直接寫固定標籤的翻譯鍵（返回、空名單、已招、未開放說明等）與換頁／返回這類畫面動作名；經驗條比例也在版面層算。資料層只管會隨遊戲狀態變的內容。要更嚴格可再搬。
- 排版算式裡的結構倍數（兩排 `* 2`、`gap * 4`）與背景圖路徑留在程式。
- cc 檢查擋得到 import／require／型別參照與間接引用，擋不到刻意繞法（全域 `cc.`、變數 require）。
- 實際花時：約 20 分鐘（台北 12/26 15:35–15:55，含子代理審查）。
