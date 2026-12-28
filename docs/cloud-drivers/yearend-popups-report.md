# 年終守城打完到新年：跳出視窗清單

版本：r12 工作樹。走查腳本：`docs/cloud-drivers/walk-popups.js`（假引擎，只按畫面按鈕）。只有清單與合併建議，沒有改遊戲程式。
檔案路徑省略 `assets/scripts/`；`Lobby` = `ui/scenes/LobbyScene.ts`。

## 跑過什麼

| 情境 | 結果 |
|---|---|
| 第 1 年 勝／敗（跳過出身） | 跑完，換年後都是 19 個視窗、20 下，視窗順序相同 |
| 第 1 年 勝，出身 gentry、farmer | 跑完，順序與上面相同 |
| 第 2 年 勝／敗（跳過出身） | 跑完，勝 12 個視窗 14 下，敗 10 個 12 下 |
| 第 1 年 勝，其餘 10 種出身（knight-errant、merchant、healer、soldier、teacher、blacksmith、carpenter、actor、monk、fallen-general） | 跑完，都是 19 窗 20 下，順序相同 |
| 各出身的敗場、各出身的第 2 年 | 沒跑 |

出身定義：`resources/data/origin/origin-config.json`（12 種，可跳過）。

重要限制：
- 走查用的開局不是第一年改造流程存檔（`isReworkSave`），所以第一年彈窗上限（`core/systems/LobbyAutoPopupBudget.ts:48-56`）沒有作用，歲末盤點卡（`ui/scenes/lobby/FirstYearMomentsFlow.ts:60-68`，打仗前）也沒出現。改造流程存檔的第 1 年結果可能不同（例如本季收入改成一行提示，`Lobby:10228`），沒驗。
- 戰鬥用代打，戰場結算畫面沒走（`ui/components/VictoryResultComposite.ts:503`、`ui/components/ResultPopup.ts:84`）。
- 回大廳沒重建場景，直接叫換年入口 `Lobby:9984`。
- 第 2 年要在腳本裡替戰鬥認領代號加年份，否則代打結果不記帳。

## 第 1 年換年（勝敗相同）

| 順序 | 名稱（節點） | 要選／純告知 | 按幾下 | 佇列／誰開的 | 必看或可略 | 檔案:行號 |
|---|---|---|---|---|---|---|
| 1 | 本季收入（RewardScreen） | 純告知 | 1 | 事件彈窗佇列（EventModals，reward） | 點一下收掉，已入帳 | `Lobby:10217-10231`、`ui/scenes/lobby/LobbyEventModals.ts:75` |
| 2–14 | 諸侯來訪 13 件：戰爭威脅、聯姻提議、結盟商議、諸侯來訪、諸侯送禮、通商邀約（LordInteractionHost） | 要選（2～3 選項） | 每件 1，共 13 | 換季前段佇列 `lord-visit`＋LordVisitPending 存放處 | 必選，沒有略過鈕 | `Lobby:10273-10276`、`4571-4585`、`ui/components/LordInteractionPanel.ts:111-115` |
| 15 | 季節事件，例：軍中索酒（SeasonEventHost） | 要選（A／B） | 1 | 事件彈窗佇列（season-event） | 必選 | `Lobby:10263`、`LobbyEventModals.ts:184-196` |
| 16 | 年終典禮動畫（YearEndCeremonyHost） | 純告知 | 0（等播完；點台子可快轉榜單） | 自動彈窗佇列 `yearEnd`／補開 | 第一次必看，看過一次才有跳過 | `ui/scenes/lobby/LobbySeasonPanels.ts:402-445`、`ui/components/YearEndCeremonyPanel.ts:225,289,396` |
| 17 | 回顧→怪怪獎→抽籤三頁（YearEndPages） | 純告知 | 3（或「跳過典禮」1） | 典禮播完直接開 | 可略 | `LobbySeasonPanels.ts:438`、`ui/coreux/YearEndPages.ts:23-53` |
| 18 | 典禮「收下賞賜」（同 16 的畫面） | 純告知（確認） | 1 | 同 16 | 必按；賞賜在結算時已入帳 | `LobbySeasonPanels.ts:516`、`Lobby:9963-9968` |
| 19 | 第 1 年總結（YearReportHost） | 純告知 | 1 | YearReportController | 必按確認 | `Lobby:9240-9262`、`ui/components/YearReportPage.ts:147` |

第 1 年有 13 件來訪，是因為第一年整年只存不顯示（`ui/core/LordVisitPending.ts:62-64`、`ui/core/LobbyPopupGuards.ts:10-12`），換年那一刻一次倒出來。實測第 1～3 次換季都沒跳來訪。

## 第 2 年換年

| 順序 | 勝 | 敗 | 要選／純告知 | 按幾下 |
|---|---|---|---|---|
| 1 | 本季收入 | 同 | 純告知 | 1 |
| 2–4 | 諸侯來訪 3 件（美人會邀請、聯姻提議 2） | 同 | 要選 | 3 |
| 5 | 官職晉升賞賜（RewardScreen，`Lobby:2200`） | 沒有 | 純告知 | 1 |
| 接著 | 季節事件 2 張 | 同 | 要選 | 2 |
| 接著 | 典禮（多了「跳過典禮」） | 同 | 純告知 | 1（跳過）或 0（看完） |
| 接著 | 典禮三頁 | 同 | 純告知 | 3 |
| 接著 | 收下賞賜 | 同 | 純告知 | 1 |
| 接著 | 朝廷敕封晉升（RankUnlockPopupHost，`Lobby:6629-6648`，排 `_windows` 的 rankUnlock） | 沒有 | 純告知（可改去教官池） | 1 |
| 最後 | 第 2 年總結 | 同 | 純告知 | 1 |

官職晉升兩窗是那一輪剛好升官才有，推測勝場的官職經驗較多，沒逐一查證。

## 有條件才出現、這次沒跳的（只讀程式）

| 名稱 | 要選／純告知 | 佇列 | 檔案:行號 |
|---|---|---|---|
| 俘虜處置（開著時換年整個延後） | 要選 | `_windows` prisoner | `Lobby:9050`、`9988` |
| 頓悟小卡（回答完才換年） | 要選 | `_windows` epiphany | `Lobby:8800`、`9990` |
| 提親 | 要選 | 自動彈窗 `marriage` | `Lobby:10079`、`8690` |
| 女兒路線 | 要選 | 自動彈窗 `daughter` | `Lobby:10078`、`8620` |
| 傳承里程碑 | 要選 | 自動彈窗 `lineage` | `Lobby:10080`、`2521` |
| 孩子成長小事 | 要選 | 自動彈窗 `childGrowth` | `Lobby:10083` |
| 吃醋（換年時不排） | 要選 | 自動彈窗 `jealousy` | `Lobby:10081`、`5624` |
| 諸侯圍城提示（換年時排最後） | 要選（迎戰／先不理） | 自動彈窗 `lordAttack` | `Lobby:10056-10063`、`9879` |
| 季節劇情小卡 | 多為告知 | 事件彈窗佇列 | `LobbyEventModals.ts:90` |

每日靈玉、每日補給、三國日報是進大廳的日常窗（這次只在開場出現）。季報與三國小報只收進信箱，不跳窗（`Lobby:10243` 起）。自動彈窗佇列換年上限 4（`core/systems/SeasonPopupQueue.ts` 的 `YEAR_CHANGE_POPUP_CAP`），超過的收進信箱（`Lobby:10102`）。

## 合併建議（只建議，不實作）

1. 諸侯來訪收成一頁清單，每列原地選，由另一條線處理。第 1 年最多可省 12 個視窗；選擇次數不變，效果仍逐件走原本的 `choose`。
2. 純告知且可合併：本季收入、官職晉升賞賜、朝廷敕封、第 N 年總結（第 1 年 2 窗，第 2 年勝場 4 窗）可收成一頁「年度結算」，一鍵收下；朝廷敕封的「去教官池」鈕要保留。現有 `core/systems/SeasonWrap.ts`（`SEASON_WRAP_PAGE_ENABLED = false`）與 `ui/scenes/lobby/LobbySeasonWrap.ts` 已有合一頁骨架，建議沿用。
3. 典禮三頁與收下賞賜可併成一步，但典禮本身保留原樣。
4. 季節事件要選、有花費，不併進告知頁。走查中第 2 年有一張卡按 A 關不掉、要改按 B（推測銀兩不足，沒查證畫面有沒有提示）。
