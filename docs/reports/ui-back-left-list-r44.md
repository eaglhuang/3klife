# 返回鍵在左的頁面清單（r44，轉 UIUX 組；本輪不改）

## 共用件

- **uxHeader**：`assets/scripts/ui/coreux/UxDraw.ts:208`。返回鈕固定在標題列左側（`x + pad`，`icon: 'left'`）。所有下列呼叫端都繼承這個位置。
- **彈窗 kit 返回鈕 `popup.back`**：`assets/scripts/ui/kit/UiPopup.ts:58`，位置由 kit 決定。統兵評價已在本頁改為 `back: false`（補丁 `ui-rating-back-corner-r44`，commit ac578084），其他彈窗未檢查。

## uxHeader 呼叫端（檔案:行號 → 頁面）

| 頁面 | 檔案:行號 | 返回鈕名稱 | 備註 |
|---|---|---|---|
| 外交（RivalBoard） | ui/coreux/RivalBoard.ts:56 | BtnRivalBack | 外交頁；本輪量測確認在左 |
| 倉庫 | ui/coreux/WarehouseLayout.ts:118 | BtnWhBack | |
| 年終 | ui/coreux/YearEndLayout.ts:17 | BtnYearEndSkip | 返回字樣為「跳過」 |
| 家臣名冊（領主板） | ui/coreux/LordsBoardLayout.ts:17 | BtnLordsBack | |
| 設定 | ui/coreux/SettingsLayout.ts:83 | BtnSettingsBack | |
| 存檔備份 | ui/coreux/SettingsLayout.ts:150 | BtnBackupBack | |
| 設定子頁 | ui/coreux/SettingsLayout.ts:197 | BtnConfirmBack | |
| 出征編隊 | ui/coreux/DeployFormationLayout.ts:92 | BtnDeployBack | |
| 太守府 | ui/coreux/GovernorHallLayout.ts:186 | 見檔案 | 標題列右側有資源欄 |
| 結親配對 | ui/coreux/BondingPairLayout.ts:340 | 見檔案 | 提親相關 |
| 儀式抽卡 | ui/coreux/CeremonyDrawLayout.ts:85 | BtnDrawBack | |
| 更多選單 | ui/coreux/MoreMenuLayout.ts:53 | BtnMoreBack | |
| 商店首頁 | ui/coreux/ShopHomeLayout.ts:36 | BtnShopHomeBack | |
| 每日派遣 | ui/coreux/DailyDispatchLayout.ts:131 | BtnDispatchBack | |
| 城池小卡 | ui/coreux/CityCardLayout.ts:19 | BtnCityCardBack | |
| 抽卡結果 | ui/coreux/DrawResultLayout.ts:98 | BtnDrawL… | `v.back===null` 時改用 titleOnly（無返回鈕） |
| 抽卡結果（清單） | ui/coreux/DrawResultLayout.ts:129、130 | BtnDrawList、BtnDrawLobby | 同上，條件分支 |
| 信箱 | ui/coreux/MailboxLayout.ts:193 | 見檔案 | 另有 :43 以空字串呼叫，待確認是否畫出空鈕 |
| 相簿 | ui/coreux/AlbumLayout.ts:314 | 見檔案 | |
| 戰報結算 | ui/coreux/BattleResultLayout.ts:322、333 | BtnResultBack | 兩處 |
| 編年史 | ui/coreux/ChronicleLayout.ts:17 | 見檔案 | |
| 行囊 | ui/coreux/BagLayout.ts:161 | BtnBagBack | |
| 招募 | ui/coreux/RecruitLayout.ts:51、140、169 | BtnRecruitBack | 三處 |

## 未逐頁確認

- 上表「見檔案」與 MailboxLayout:43 的空返回鈕，本輪未實機確認是否實際在左側，請 UIUX 組逐頁確認。
- DrawResultLayout 的返回鈕受 `v.back===null` 條件影響，實際顯示與否需依狀態判斷。
- 只列 `uxHeader(` 的直接呼叫；若有頁面另外自組返回鈕而未呼叫 uxHeader，本清單不含。
