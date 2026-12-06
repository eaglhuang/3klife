<!-- doc_id: doc_other_4252 -->
# 無頭實跑流程 playtest-flow.js

本文件說明 `tools_node/playtest-flow.js` 的用法。它用 puppeteer-core 開本機 Chrome 無頭模式，以真滑鼠（命中檢查由 `tools_node/playtest-real-mouse.js` 負責）走一遍新玩家流程，供發版前驗收用。

## 前置條件

- repo 已安裝 `puppeteer-core`（在工作樹內執行 `npm ci --prefer-offline`）。
- 設定環境變數 `CHROME_PATH`，指向本機 Chrome 或 Chromium 執行檔完整路徑。腳本不附瀏覽器，也不寫死任何本機路徑。

## 用法

```bash
# 線上試玩版或已啟動的本機開發伺服器
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --url <網址> --viewport 1920x1080

# 本機建置目錄（由腳本起靜態伺服器）
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --root <建置目錄> --viewport 812x375 --out <資料夾> --tag mobile-1

# 加跑可選步驟群
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --url <網址> --steps life,academy,battle-hud
```

| 參數 | 說明 |
| --- | --- |
| `--url` / `--root` | 二選一。`--url` 直接開網址；`--root` 由腳本起 127.0.0.1 靜態伺服器 |
| `--viewport` | `WxH`，預設 `1920x1080`；手機橫向用 `812x375` |
| `--out` | 截圖、console 日誌、run 日誌與 summary JSON 的輸出目錄，預設為系統暫存目錄下的 `playtest-flow` |
| `--tag` | 輸出檔名前綴，預設為 viewport 字串 |
| `--steps` | 可選步驟群，逗號分隔：`academy`、`life`、`battle-hud` |
| `--max-battle-sec` | 戰場自動代打觀察時限，預設 240 秒 |

退出碼：核心 16 步全數通過為 0；核心步驟失敗或瀏覽器崩潰為 1；參數錯誤為 2。

## 核心流程（16 步）

1. 開機到引擎就緒
2. 清開機遮罩
3. LoginScene 點「開始遊戲」，進大廳
4. 開場（點擊畫面繼續、各種確認鈕），直到大廳底欄「出征」可點
5. 出征 → 戰場子選單 → 編成
6. 戰場教學跳過與出陣
7. 自動代打觀察（記錄回合與記憶體樣本）
8. 結算回大廳
9. 推進一季
10. 第二次出征進戰場
11. 再來一場
12. 第二次結算回大廳
13. 第二次推進一季，記錄季報
14. 季報後大廳底欄「出征」仍可點
15. 生活圈「出去逛逛」入口（輔助）
16. 武將血脈分頁（輔助）

## 可選步驟群

入口找不到時不會崩潰。腳本會在 `summary.entries` 寫入 `status`，並截圖留證。

| 群組 | 執行時機 | 內容 | 入口來源 |
| --- | --- | --- | --- |
| `academy` | 大廳，第 4 步後 | 點大廳「學府」，檢查期中考評、季事件、心情文字，回大廳 | `ui.academy.flow.lobby.menu`（AcademyFlowView.ts）；期中、季事件、心情字樣來自 `ui.academy.flow.int.kind.*`、`ui.academy.flow.sess.energy_mood` |
| `life` | 大街，第 15 步後 | 點「雜貨鋪」，嘗試「出售／售出／賣出」，檢查「掛單」或「買家」文字，回大廳 | 出去逛逛節點 `StreetEntryButton`（LifeStreetEntry.ts）、文字 `life.street_entry.label`；雜貨鋪文字為 `life.scene.mkt_grocery`（zh-TW 為「雜貨鋪」） |
| `battle-hud` | 戰場出陣後 | 找計謀鈕 `BtnTactics`（或文字「計謀」），記錄位置、點開面板並截圖 | DeployPanel.ts、action-command-main.json |

### 待實測項目

- **出售成品**：原始碼中有 `MarketListingModel` 與交易決策邏輯，但沒有查到對應按鈕文字。腳本會記為「待實測」，需實機確認入口。
- **季報掛單與 NPC 買家**：只檢查文字是否出現，沒有查到固定節點名稱。

## 輸出

- `<out>/<tag>-summary.json`：步驟結果、`entries`（入口狀態）、console 統計、pageErrors、崩潰紀錄、回合與記憶體樣本
- `<out>/<tag>-console.log`：console 與 pageerror 全文
- `<out>/<tag>-run.log`：執行過程日誌
- `<out>/<tag>-<步驟>.png`：各步驟截圖

## 注意

- 腳本只讀取並操作頁面，不寫入任何遊戲存檔之外的檔案。
- 戰場與傳承相關的畫面流程由各自負責的專家維護。本腳本只做入口檢查，不修改它們的程式。
- 腳本未在本次開發中實跑（沒有可用建置），僅通過 `node --check` 與參數驗證。首次實跑時請確認 `CHROME_PATH` 與網址。
