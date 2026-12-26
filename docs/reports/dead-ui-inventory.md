# 被取代卻還留著的舊畫面盤點（D 線，只列不刪）

盤點底：cloud/stack-1227-b（1fd37df26）。大小是 `du -b` 含 .meta（位元組）。
路徑縮寫：`S/`＝assets/resources/ui-spec/，`U/`＝assets/scripts/ui/。「組」＝S/screens、S/layouts、S/skins 同名檔。
查法：git 追蹤的文字檔整詞搜尋（去副檔名），另查字串拼接、ts import、場景元件引用。任何畫面仍可能被 QA 網址 `?formalScreenId=` 叫出。
舊大廳 lobby-main-screen 由 C 在刪，不列。

## 重點

- 唯一確認**每次進大廳仍載入**的舊頁：recruit-hall-screen（LobbyScene.ts:1259 背景掛載）。建議先停掛載。
- 包體效益最大：general-detail-bloodline-v3 專屬圖（推估約 2.29 MB）、gacha-shop-ds3 組（686 KB）。
- 省秒：除 recruit-hall（少載約 34 KB JSON、少建一棵節點樹，**沒量測、秒數無法推估**）外，其餘正式流程不載入，啟動推估省 0 秒。

## A. 旗標／網址參數仍可達

| 項目 | 被誰取代 | 誰還引用／是否載入 | 大小 | 風險 |
|---|---|---|---|---|
| S/screens/recruit-hall-screen 組 | LobbyScene.ts:7495 開新頁；U/coreux/RecruitLobbyWire.ts:37 | 大廳背景掛載；`?recruitLegacy=1` 可切回 | 34,464 | 中：RecruitHallController 新頁也用，不可刪 |
| S/screens/general-detail-screen 組 | U/components/GeneralDetailComposite.ts:71-80 預設 unified | `?ui=legacy` 或 localStorage 才載；tools_node 驗證腳本 | 71,810；專屬圖約 358 KB | 中 |

## B. 已有新版，正式流程不載入

| 項目 | 被誰取代 | 剩餘引用 | 大小 | 風險 |
|---|---|---|---|---|
| gacha-screen、gacha-main-screen 組 | U/core/GachaScreenNodes.ts:13 改用 gacha-ds3 | UIConfig、content schema、擷圖／smoke 工具、ucuf 測試 | 119,660；專屬圖約 246 KB | 中 |
| rival-diplomacy、governor-hall 組 | U/scenes/lobby/LobbyRivalWire.ts:2 | LoadingScene.ts:357 預覽目標、擷圖工具、theme-registry、ThemeSystem 測試 | 46,826；rival_bg 31,750 | 中 |
| item-bag、warehouse-panel 組 | U/scenes/lobby/LobbyStorageWire.ts:2 | ItemBagTabs 測試 | 34,032 | 低中 |
| season-report、season-event 組 | U/components/SeasonReportComposite.ts:13；U/scenes/lobby/LobbyEventModals.ts:84 | 佇列測試、playtest 工具、content 檔 | 27,497 | 中 |
| year-report 組 | LobbyScene.ts:8605 改程式繪製 | playtest 工具 | 6,661 | 低中 |

## C. 舊 TypeScript（會編進包，不實例化）

| 檔（U/） | 取代者 | 只剩引用 | 大小 | 風險 |
|---|---|---|---|---|
| components/DeployPanel.ts | DeployComposite（BattleScene.scene） | DeployDragDebug 測試、基線檔 | 43,230 | 中 |
| components/BattleHUD.ts | 檔內第 9 行自註已取代 | BattleScenePanel.ts:396 型別與死分支、測試、擷圖工具 | 22,595 | 中：保留 battle-hud-screen 規格 |
| components/ResultPopup.ts | ResultPopupComposite（BattleUIInitializer.ts:80 遇舊元件直接丟錯） | ResultPopup 測試 | 5,711 | 低：保留 result-popup 規格 |
| core/ 的 ItemBag、WarehousePanel、RivalDiplomacy、GovernorHall Controller.ts | B 表的兩個 Wire | 只被測試引用 | 39,184 | 中：多個測試靠它驗規則 |
| core/PrisonerPopupController.ts 與 prisoner-popup 組 | LobbyScene.ts:8234 改用 prisoner-disposal-screen | 只被測試引用 | 8,819＋14,568 | 中 |

## D. 查無正式引用

| 項目 | 分類 | 大小 | 風險 |
|---|---|---|---|
| general-detail-bloodline-v3 | 不載入；runtime-state-registry、GeneralDetailDailyBoundary 測試、工具仍列 | 組 42,437；專屬圖推估至少 2,290,723 | 中：v3_final 有兩組圖與新頁／圖鑑共用，不可整夾刪 |
| gacha-shop-ds3 組 | 無程式引用（只自我引用與 UI 快照檔） | 686,423 | 低 |
| S/layouts 的 gacha-ds3、gacha-pull-result、battle-hud-screen、title-screen `.layout.json` | 畫面指向無 `.layout` 版本 | 217,268 | 中：轉版工具可能讀寫 |
| character-ds3（非 -main） | 無 TS 使用 | 63,744 | 中：同名資料夾仍在用，勿用字串批刪 |
| academy-achievement-panel、elite-troop-codex-rail、ultimate-select-popup、tiger-tally-detail-panel、support-card | 沒人載入；是否「被取代」不確定 | 約 7 萬 | 低中 |
| 學府 knowledge-shop、outing-menu、summer-camp-select、support-deck、progress-review、midterm-progress-bar、mood-hint-bar | 規格只被測試引用，View 邏輯仍用；手機頁是否整組取代不確定（橫式未實跑） | 含 achievement 共 210,394 | 高：測試比對節點 |
| v2-workflow*、legacy-h2u-dryrun* | 工具示範檔 | 19,854 | 中：dom-to-ui 自測 |
| daily-report、nurture-session、prison-choose、hero-wish-pick、spirit-card-detail | 不確定（控制器仍以版面節點為契約，或功能未接線） | 約 8.9 萬 | 高：先別刪 |

不算舊版：data/support-cards.json 仍被讀（LobbyScene.ts:5521）；學府事件／期中彈窗旗標是新版未開；橫式版面與勝負結算舊卡仍在用。
**沒查完**：資料檔、i18n、fragments、prefab、非 skin 圖片沒有逐一清查。

## 建議刪除順序

1. recruit-hall 停止背景掛載（之後再刪舊頁）。
2. bloodline-v3 專屬圖、gacha-shop-ds3。
3. ResultPopup；item-bag、warehouse、year-report 規格。
4. 舊 gacha、rival／governor、season 組，連工具與測試一起改。
5. 舊 TS 類別與控制器（先把測試裡的規則檢查搬走）。
6. `.layout`、character-ds3、工具示範檔（先確認轉版流程）。
7. general-detail 舊頁、學府與「不確定」項，需裁決。

註：本表由子代理盤點；我抽查 recruit-hall 掛載、gacha-shop-ds3 與 bloodline-v3 引用三處，其餘未逐條覆核，刪前要再查一次。
