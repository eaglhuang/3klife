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

第 9、13 步推進一季後，季度戰報與「三國小報」會蓋住大廳。腳本用 `dismissSeasonPopups()` 關閉：依序嘗試 `btnClose`、「進入第N年N季」、「X」，再點「三國小報」。推進後與大廳操作步驟（第 10、14、15 步、生活圈各步、第 16 步）前各呼叫一次，每次最多 3 輪，沒有彈窗就略過。這是實跑腳本的動作，不是產品問題；int-1207 實跑診斷顯示季報已正常開啟。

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
| `life` | 大廳，第 15 步後 | 生活圈流程，依序：進生活圈 → 首次引導 → 雜貨鋪買一件 → 看市集 → 欠薪徽章 → 回大廳（每步獨立，見下表） | 見下方「生活圈子步驟」 |

#### 生活圈子步驟（`life` 群組）

每一步都獨立：失敗只寫入 `summary.steps` 與 `entries`，然後繼續下一步。核心 16 步的退出碼不受影響。失敗訊息會附上畫面文字與 `rm.locate` 的定位結果。

| 步驟名稱 | 做什麼 | 按鈕／文字來源（zh-TW.json） | 失敗判定 |
| --- | --- | --- | --- |
| `15b-life-enter` | 若已在大街則直接記錄；否則優先點「生活」，其次「出去逛逛」 | `life.entry.enter`（生活）、`life.street_entry.label`（出去逛逛） | 兩者都找不到 → 失敗 |
| `15b-life-first-guide` | 最多 4 步：看到「跟我來／大街我熟／要找：／已找到」提示，按「下一步／繼續／知道了」或「略過／跳過」 | `life.street_first.*`、`life.street_first.progress` | 沒看到提示 → 只記錄「未見（可能已完成）」，不算失敗 |
| `15b-life-grocery-buy` | 點「雜貨鋪」→「進店玩一次／進店看看」→ 點一樣物品放進背籃 → 「收籃」→ 「離開」 | `life.scene.mkt_grocery`、`life.shop_game.play`／`enter`／`leave`、`life.shop_game.pack.*` | 找不到雜貨鋪或進店鈕 → 失敗；結算文字沒出現 → 記「待實測」 |
| `15b-life-market` | 點「市集／掛單看板」（若有），檢查「市集今天很安靜」或「掛單／買家／行情」文字 | zh-TW.json 的 `life.listing_board.empty`（「市集今天很安靜」）已存在，以文字比對 | 兩種文字都沒有 → 失敗 |
| `15b-life-debt-badge` | 以文字比對「欠薪／欠款／拖欠／薪俸」，只記錄 | zh-TW.json 有 `ui.payroll.*`（如「欠薪：{0}，忠誠各 −{1}」「欠薪 {0} 季」「快離職」）；欠薪徽章點擊會顯示 `ui.payroll.badge.help` 白話說明 | 永不失敗（只記錄） |
| `15b-life-back-lobby` | 點「回大廳／返回大廳」直到場景為 `LobbyScene` | `life.entry.back`、`life.street.back`、`life.panel.backToLobby` | 仍不在大廳 → 失敗 |

C4（`15b-life-grocery-buy` 前置）：雜貨鋪要有成品可賣。無頭流程若手上沒有成品，可在網址帶 `?dev=1` 開測試工具，呼叫 `window.__dev.grantGoods(itemId, n)` 發放（`itemId` 為成品 id 或 `ITEM_GOOD_*`，`n` 為 1～20 的整數）。發放走共用庫房 API `item.grant`（來源 REWARD），與正式成品入庫相同；正式網址沒有 `?dev=1` 時 `window.__dev` 不存在。面板的「生活成品」區也可點 +1／+5／+20 發放。

截圖檔名：`<tag>-15b-life-enter.png`、`<tag>-15b-guide-step1.png`、`<tag>-15b-grocery-front.png`、`<tag>-15b-grocery-result.png`、`<tag>-15b-market.png`，回大廳失敗時另存 `<tag>-15b-life-back-failed.png`。
| `battle-hud` | 戰場出陣後 | 找計謀鈕 `BtnTactics`（或文字「計謀」），記錄位置、點開面板並截圖 | DeployPanel.ts、action-command-main.json |

### 待實測項目

- **雜貨鋪買一件**：腳本走的是雜貨鋪小遊戲（進店 → 放物品進背籃 → 收籃），買入的確切按鈕未在 zh-TW.json 查到，結果以結算文字判定，未出現則記「待實測」。
- **市集看板**：zh-TW.json 已有「市集今天很安靜」（`life.listing_board.empty`），文字比對可用；實機仍需確認實際出現的節點。
- **欠薪徽章**：只在有人欠薪時顯示，點擊會出現白話說明；實機需確認沒人欠薪時徽章隱藏、有欠薪時點擊可見提示。
- **首次引導 4 步**：提示文字來自 `life.street_first.*`，按鈕文字以「下一步／略過」比對，實機需確認。

## r9 新功能檢查點（`checks` 群組）

`--steps checks` 會跑 C1～C5 檢查點。每一項獨立：回傳 `PASS`／`FAIL`／`SKIP` 寫入 `summary.checks`，並截圖 `<tag>-<id>.png`；例外與找不到節點都只記錄，不中斷、不影響核心 16 步的退出碼。`SKIP` 表示該功能在此建置尚未存在，訊息會說明原因。

| 編號 | 位置 | 斷言 | 截圖 |
| --- | --- | --- | --- |
| C1 `c1-street-unlocked` | 第 8 步結算回大廳之後 | 大廳有「出去逛逛」文字，且沒有「打完第一場／鎖定／未開放／locked」等上鎖字樣 | `c1-street-unlocked` |
| C2 `c2-year1-strip` | 第 4 步大廳就緒之後 | 節點 `Year1Strip` 前綴（模糊匹配）與文字「第 N/6 步」可見，且進度條不蓋住底欄「出征」中心點；#3320 未合併時節點不存在 → `SKIP` | `c2-year1-strip` |
| C3 `c3-life-treasury-bar` | 生活圈內（不在大街時會先點「生活」或「出去逛逛」） | 文字符合「黃金 N 銀兩 N」（`LifeTreasuryBar`，#3319） | `c3-life-treasury-bar` |
| C4 `c4-grocery-sell-panel` | 雜貨鋪 → 收購面板 | 未帶 `--injected-goods`：出現空狀態文案「庫房還沒有成品…」；帶 `--injected-goods`：空狀態消失，出現「賣 1 個」或「全賣」 | `c4-grocery-sell-panel` |
| C5 `c5-season-skip-all` | 第 9 步推進一季之後、逐則關閉之前 | 出現「略過全部」才點；點後按鈕與「三國小報／季報」都收起。彈窗不足 2 則時 `SKIP` | `c5-season-skip-all` |

### 注入成品（C4 第二段，僅供測試）

C4 的可賣清單需要庫房至少 1 件成品。腳本**不注入任何東西**，也不改產品程式。做法是兩次執行：

1. 第一次不帶 `--injected-goods`：檢查空狀態引導文案。
2. 第二次帶 `--injected-goods`：操作者需在啟動前，用既有測試入口（開發者工具，網址帶 `?dev=1`，存檔匯入）給存檔 1 件成品。腳本只檢查結果。

目前開發者工具的面板設定（`assets/resources/data/dev-tools/dev-tool-panels.json`）沒有直接發放物品的項目，所以「注入」這一步仍待確認，目前只有存檔匯入一條路。若要改成腳本自動注入，需要另開卡決定測試入口，不在本次範圍。

## 視窗尺寸

兩種視窗都用同一支腳本，只換 `--viewport`：

```bash
# 桌面 1920x1080
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --url <網址> --viewport 1920x1080 --steps checks --tag r9-desktop
# 手機橫向 812x375
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --url <網址> --viewport 812x375 --steps checks --tag r9-mobile
# 注入成品後的可賣清單（僅供測試）
CHROME_PATH=<chrome 路徑> node tools_node/playtest-flow.js --url <網址> --viewport 1920x1080 --steps checks --injected-goods --tag r9-inject
```

## 輸出

- `<out>/<tag>-summary.json`：步驟結果、`entries`（入口狀態）、`checks`（r9 檢查點）、console 統計、pageErrors、崩潰紀錄、回合與記憶體樣本
- `<out>/<tag>-console.log`：console 與 pageerror 全文
- `<out>/<tag>-run.log`：執行過程日誌
- `<out>/<tag>-<步驟>.png`：各步驟截圖

## 注意

- 腳本只讀取並操作頁面，不寫入任何遊戲存檔之外的檔案。
- 戰場與傳承相關的畫面流程由各自負責的專家維護。本腳本只做入口檢查，不修改它們的程式。
- 腳本未在本次開發中實跑（沒有可用建置），僅通過 `node --check` 與參數驗證。首次實跑時請確認 `CHROME_PATH` 與網址。
