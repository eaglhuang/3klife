<!-- doc_id: doc_ui_register_v0 -->
# UI 登記冊（骨架）

狀態：骨架，程式掃描產出。能由程式得出的欄位已填；不能得出的一律「待查」，未猜測。審核欄預設未審。

## 掃描規則

1. 畫面單元來源（一）：`assets/resources/ui-spec/screens/*.json`，頂層含 `uiId` 者為一列（共 146 列）。
2. 畫面單元來源（二）：同資料夾的聚合檔 `gacha-screen.json`、`support-card-screen.json` 的 `screens`、`popups` 條目，各為一列（共 10 列）。
3. 程式登記（三）：`assets/scripts/core/config/UIConfig.ts` 的 `UIID` 與 `[UIID.X]: { layer }` 表，若無同名 `uiId` 的版面 JSON，補一列（共 10 列）。
4. 排除（子元件）：`layouts/`、`fragments/`、`templates/`、`widgets/`、`content/`、`contracts/`、`skins/`、`proof/`、`recipes/`、`regions/`；sidecar 檔 `*.interaction` `*.local-tokens` `*.runtime-version` `*.tab-routing` `*.skin-variants` `*.runtime-route`；`.meta`。版面 JSON 只用來量按鈕、判斷直橫版，不單獨成列。
5. 怎麼進去：掃 `assets/scripts`（2935 個 .ts，排除 UIConfig.ts）含 uiId 或畫面 id 的檔數與首見路徑；另掃 ui-spec 內 `"target": "<id>"` 的版面 action 來源。皆無則「待查」。
6. 按鈕數：版面 JSON 遞迴計 `type: "button"` 節點數。直版數取 `layoutPortrait` 所指檔。
7. 重複功能：與其他列共用同一 `layout` 檔者列為「同版面」；語意重複未能程式判定，留待查。
8. 標準不過項：依 `ui-ux-standard.md` 條文，程式只能判「按鈕 > 3」（條 9 提示）；其餘需實拍或人工，一律待查。
9. 測試：`tests/` 下 .ts/.js 檔內含 uiId、畫面 id 或版面名者算有；列出命中檔數。
10. 四語：版面字面 `text` 數＋相關腳本中文字面行數（粗判）。兩者皆 0 為「走鍵（程式判定）」；否則列出數字，需人工確認是否走翻譯鍵。
11. 主題歸類：依 uiId／畫面 id 的關鍵字規則（學府 → 抽卡商城 → 大地圖出巡 → 武將與寶物 → 戰場 → 生活圈 → 大廳與共用彈窗 → 其他），非人工判定；有疑者宜人工調整。
12. 名稱（中文）：版面 JSON 不含中文名稱，僅聚合檔條目有 `title`；其餘一律待查。主責組：JSON 與程式皆無此資訊，全列待查。

## 總數

- 總列數：**166**（畫面檔 146、聚合檔 10、UIConfig 補列 10）
- 各主題：戰場 20、生活圈 30、學府 30、大廳與共用彈窗 23、武將與寶物 33、抽卡商城 18、大地圖出巡 7、其他 5
- 掃描檔數：ui-spec screens 148 個；scripts 2935 個；tests 2975 個。

## 戰場（20 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R001 | 待查 | `action-command-screen`／`ActionCommandPanel`／Game | `screens/action-command-screen.json` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（5 檔） | 未全走鍵：版面字面 3、腳本中文字面行 133 | 未審 | — |
| R002 | 待查 | `battle-hud-screen`／- | `screens/battle-hud-screen.json` | 腳本引用 4 檔（首見 assets/scripts/core/systems/FortressBarView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（7 檔） | 未全走鍵：版面字面 65、腳本中文字面行 50 | 未審 | — |
| R003 | 待查 | `battle-log-screen`／`BattleLog`／Game | `screens/battle-log-screen.json` | 腳本引用 29 檔（首見 assets/scripts/battle/shared/BattleLogLabel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（20 檔） | 未全走鍵：版面字面 1、腳本中文字面行 358 | 未審 | — |
| R004 | 待查 | `battle-operation-guide-screen`／- | `screens/battle-operation-guide-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/components/BattleScenePanel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 9 | 未審 | — |
| R005 | 待查 | `battle-review-screen`／`BattleReviewPanel`／Popup | `screens/battle-review-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 4、腳本中文字面行 234 | 未審 | — |
| R006 | 待查 | `battle-scene-main`／`BattleScenePanel`／Game | `screens/battle-scene-main.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（5 檔） | 未全走鍵：版面字面 0、腳本中文字面行 167 | 未審 | — |
| R007 | 待查 | `battle-settings-screen`／`BattleSettings`／Popup | `screens/battle-settings-screen.json` | 腳本引用 41 檔（首見 assets/scripts/battle/views/AttackVfxPlayer.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（7 檔） | 未全走鍵：版面字面 8、腳本中文字面行 399 | 未審 | — |
| R008 | 待查 | `deploy-panel-screen`／`DeployPanel`／Game | `screens/deploy-panel-screen.json` | 腳本引用 11 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 154 | 未審 | — |
| R009 | 待查 | `duel-challenge-screen`／`DuelChallenge`／Popup | `screens/duel-challenge-screen.json` | 腳本引用 13 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（11 檔） | 未全走鍵：版面字面 0、腳本中文字面行 219 | 未審 | — |
| R010 | 待查 | `enemy-thinking-screen`／`EnemyThinking`／System | `screens/enemy-thinking-screen.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleUIBridge.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（12 檔） | 未全走鍵：版面字面 1、腳本中文字面行 162 | 未審 | — |
| R011 | 待查 | `need-deploy-hint-screen`／`NeedDeployHint`／System | `screens/need-deploy-hint-screen.json` | 腳本引用 8 檔（首見 assets/scripts/battle/views/TurnFlowManager.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 109 | 未審 | — |
| R012 | 待查 | `network-status-screen`／`NetworkStatus`／Game | `screens/network-status-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（2 檔） | 未全走鍵：版面字面 0、腳本中文字面行 236 | 未審 | — |
| R013 | 待查 | `strategist-hud-screen`／`StrategistHud`／Game | `screens/strategist-hud-screen.json` | 腳本引用 15 檔（首見 assets/scripts/battle/models/BattleState.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（15 檔） | 未全走鍵：版面字面 0、腳本中文字面行 279 | 未審 | — |
| R014 | 待查 | `tiger-tally-detail-panel-screen`／`TigerTallyDetailPanel`／Game | `screens/tiger-tally-detail-panel-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 5、腳本中文字面行 9 | 未審 | — |
| R015 | 待查 | `tiger-tally-screen`／`TigerTallyPanel`／Game | `screens/tiger-tally-screen.json` | 腳本引用 7 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 102 | 未審 | — |
| R016 | 待查 | `turn-banner-screen`／`TurnBanner`／System | `screens/turn-banner-screen.json` | 腳本引用 10 檔（首見 assets/scripts/battle/shared/BattleBannerSlot.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（14 檔） | 未全走鍵：版面字面 0、腳本中文字面行 208 | 未審 | — |
| R017 | 待查 | `ultimate-select-popup-screen`／`UltimateSelectPopup`／Popup | `screens/ultimate-select-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/components/ActionCommandComposite.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 18 | 未審 | — |
| R018 | 待查 | `unit-info-panel-screen`／`UnitInfoPanel`／Game | `screens/unit-info-panel-screen.json` | 腳本引用 8 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 0、腳本中文字面行 109 | 未審 | — |
| R019 | 待查 | `(程式登記 UIID.BattleHUD)`／`BattleHUD`／Game | `core/config/UIConfig.ts` | 腳本引用 16 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（16 檔） | 未全走鍵：版面字面 0、腳本中文字面行 230 | 未審 | — |
| R020 | 待查 | `(程式登記 UIID.BattleLogPanel)`／`BattleLogPanel`／Game | `core/config/UIConfig.ts` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 128 | 未審 | — |

## 生活圈（30 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R021 | 待查 | `bonding-proposal-screen`／`BondingProposal`／Popup | `screens/bonding-proposal-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/life/LifeMarriage.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 7、腳本中文字面行 336 | 未審 | — |
| R022 | 待查 | `bonding-setup-screen`／`BondingSetup`／Popup | `screens/bonding-setup-screen.json` | 腳本引用 12 檔（首見 assets/scripts/core/models/GeneralUnit.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 18 / 直 18 | 待查（語意重複） | 條9待查（按鈕 18） | 有（35 檔） | 未全走鍵：版面字面 48、腳本中文字面行 350 | 未審 | — |
| R023 | 待查 | `clan-shrine-screen`／`ClanShrine`／Popup | `screens/clan-shrine-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/ChildUnveiling.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 6 / 直 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（5 檔） | 未全走鍵：版面字面 14、腳本中文字面行 266 | 未審 | — |
| R024 | 待查 | `daily-report-screen`／`DailyReportPanel`／Popup | `screens/daily-report-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 6、腳本中文字面行 0 | 未審 | — |
| R025 | 待查 | `daughter-route-screen`／`DaughterRoutePopup`／Popup | `screens/daughter-route-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/DaughterRoutePopupController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 241 | 未審 | — |
| R026 | 待查 | `domestic-screen`／`Domestic`／Popup | `screens/domestic-screen.json` | 腳本引用 49 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 21 / 直 21 | 待查（語意重複） | 條9待查（按鈕 21） | 有（50 檔） | 未全走鍵：版面字面 50、腳本中文字面行 878 | 未審 | — |
| R027 | 待查 | `extreme-task-screen`／`ExtremeTaskPanel`／Popup | `screens/extreme-task-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/ExtremeTaskPanelController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（2 檔） | 未全走鍵：版面字面 7、腳本中文字面行 242 | 未審 | — |
| R028 | 待查 | `governor-hall-screen`／`GovernorHall`／Popup | `screens/governor-hall-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（7 檔） | 未全走鍵：版面字面 2、腳本中文字面行 403 | 未審 | — |
| R029 | 待查 | `hall-board-screen`／`HallBoard`／Popup | `screens/hall-board-screen.json` | 腳本引用 18 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 17 / 直 17 | 待查（語意重複） | 條9待查（按鈕 17） | 有（4 檔） | 未全走鍵：版面字面 38、腳本中文字面行 410 | 未審 | — |
| R030 | 待查 | `initial-showcase-screen`／`InitialShowcase`／Popup | `screens/initial-showcase-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/InitialGeneralShowcase.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 278 | 未審 | — |
| R031 | 待查 | `jealousy-popup-screen`／`JealousyPopup`／Popup | `screens/jealousy-popup-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/YearEndDefense.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 238 | 未審 | — |
| R032 | 待查 | `kaimeng-screen`／`Kaimeng`／Popup | `screens/kaimeng-screen.json` | 腳本引用 14 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（9 檔） | 未全走鍵：版面字面 0、腳本中文字面行 330 | 未審 | — |
| R033 | 待查 | `lobby-city-hub-screen`／`LobbyCityHub`／Popup | `screens/lobby-city-hub-screen.json` | 腳本引用 7 檔（首見 assets/scripts/ui/core/LobbyCityHubController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 13 / 直 13 | 待查（語意重複） | 條9待查（按鈕 13） | 有（13 檔） | 未全走鍵：版面字面 34、腳本中文字面行 271 | 未審 | — |
| R034 | 待查 | `lobby-season-hud-screen`／`LobbySeasonHud`／Popup | `screens/lobby-season-hud-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/scenes/lobby/LobbySeasonHud.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 235 | 未審 | — |
| R035 | 待查 | `marriage-proposal-screen`／`MarriageProposalPopup`／Popup | `screens/marriage-proposal-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/MarriageProposalPopupController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（5 檔） | 未全走鍵：版面字面 6、腳本中文字面行 244 | 未審 | — |
| R036 | 待查 | `oath-hall-screen`／`OathHall`／Popup | `screens/oath-hall-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 11 | 待查（語意重複） | 條9待查（按鈕 11） | 有（1 檔） | 未全走鍵：版面字面 12、腳本中文字面行 281 | 未審 | — |
| R037 | 待查 | `opening-intro-screen`／`OpeningIntro`／Popup | `screens/opening-intro-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 235 | 未審 | — |
| R038 | 待查 | `opening-letter-screen`／`OpeningLetter`／Popup | `screens/opening-letter-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（9 檔） | 未全走鍵：版面字面 2、腳本中文字面行 352 | 未審 | — |
| R039 | 待查 | `opening-offer-screen`／`OpeningOffer`／Popup | `screens/opening-offer-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 2 / 直 2 | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 4、腳本中文字面行 347 | 未審 | — |
| R040 | 待查 | `prison-cell-screen`／`PrisonCell`／Popup | `screens/prison-cell-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/PrisonCell.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 9 / 直 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（2 檔） | 未全走鍵：版面字面 1、腳本中文字面行 284 | 未審 | — |
| R041 | 待查 | `prison-choose-screen`／`PrisonChoose`／Popup | `screens/prison-choose-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/core/PrisonChooseController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 13 / 直 13 | 待查（語意重複） | 條9待查（按鈕 13） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 28 | 未審 | — |
| R042 | 待查 | `prisoner-disposal-screen`／`PrisonerDisposal`／Popup | `screens/prisoner-disposal-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/PrisonerDisposalController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 8 / 直 8 | 待查（語意重複） | 條9待查（按鈕 8） | 有（3 檔） | 未全走鍵：版面字面 8、腳本中文字面行 273 | 未審 | — |
| R043 | 待查 | `prisoner-popup-screen`／`PrisonerPopup`／Popup | `screens/prisoner-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 8 | 待查（語意重複） | 條9待查（按鈕 8） | 有（6 檔） | 未全走鍵：版面字面 11、腳本中文字面行 286 | 未審 | — |
| R044 | 待查 | `red-face-showcase-screen`／`RedFaceShowcase`／Popup | `screens/red-face-showcase-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/RedFaceShowcase.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 9 / 直 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（4 檔） | 未全走鍵：版面字面 8、腳本中文字面行 260 | 未審 | — |
| R045 | 待查 | `sage-oracle-screen`／`SageOracle`／Popup | `screens/sage-oracle-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（4 檔） | 未全走鍵：版面字面 13、腳本中文字面行 286 | 未審 | — |
| R046 | 待查 | `season-chronicle-screen`／`SeasonChronicle`／Popup | `screens/season-chronicle-screen.json` | 腳本引用 12 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（14 檔） | 未全走鍵：版面字面 2、腳本中文字面行 437 | 未審 | — |
| R047 | 待查 | `season-event-screen`／`SeasonEvent`／Popup | `screens/season-event-screen.json` | 腳本引用 27 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 2 / 直 2 | 待查（語意重複） | 待查（需實拍） | 有（24 檔） | 未全走鍵：版面字面 0、腳本中文字面行 524 | 未審 | — |
| R048 | 待查 | `season-report-screen`／`SeasonReport`／Popup | `screens/season-report-screen.json` | 腳本引用 18 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（17 檔） | 未全走鍵：版面字面 14、腳本中文字面行 348 | 未審 | — |
| R049 | 待查 | `year-end-ceremony-screen`／`YearEndCeremony`／Popup | `screens/year-end-ceremony-screen.json` | 腳本引用 15 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 2、腳本中文字面行 345 | 未審 | — |
| R050 | 待查 | `year-report-screen`／`YearReport`／Popup | `screens/year-report-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 6、腳本中文字面行 345 | 未審 | — |

## 學府（30 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R051 | 待查 | `academy-achievement-panel-screen`／`AcademyAchievementPanel`／Popup | `screens/academy-achievement-panel-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/systems/nurture/AcademyAchievementPanelModel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R052 | 待查 | `academy-ceremony-screen`／`AcademyCeremony`／Popup | `screens/academy-ceremony-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/systems/nurture/AcademyCeremonyViewModel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 44 | 未審 | — |
| R053 | 待查 | `academy-enroll-screen`／`AcademyEnroll`／Popup | `screens/academy-enroll-screen.json` | 腳本引用 14 檔（首見 assets/scripts/core/managers/ServiceLoader.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 16 / 直 16 | 待查（語意重複） | 條9待查（按鈕 16） | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 346 | 未審 | — |
| R054 | 待查 | `academy-event-screen`／`AcademyEvent`／Popup | `screens/academy-event-screen.json` | 腳本引用 15 檔（首見 assets/scripts/core/systems/nurture/AcademyAchievements.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（12 檔） | 未全走鍵：版面字面 1、腳本中文字面行 557 | 未審 | — |
| R055 | 待查 | `academy-factordraw-screen`／`AcademyFactorDraw`／Popup | `screens/academy-factordraw-screen.json` | 腳本引用 4 檔（首見 assets/scripts/core/systems/nurture/AcademyFactorDrawView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 2 | 未審 | — |
| R056 | 待查 | `academy-graduation-result-screen`／`AcademyGraduationResult`／Popup | `screens/academy-graduation-result-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/nurture/AcademyGraduation.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 2、腳本中文字面行 278 | 未審 | — |
| R057 | 待查 | `academy-interrupt-screen`／`AcademyInterrupt`／Popup | `screens/academy-interrupt-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/systems/nurture/AcademyTrainingEngine.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 4 / 直 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（11 檔） | 未全走鍵：版面字面 0、腳本中文字面行 596 | 未審 | — |
| R058 | 待查 | `academy-knowledge-shop-screen`／`AcademyKnowledgeShop`／Popup | `screens/academy-knowledge-shop-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/nurture/AcademyKnowledgeShop.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 11 | 待查（語意重複） | 條9待查（按鈕 11） | 有（7 檔） | 未全走鍵：版面字面 0、腳本中文字面行 276 | 未審 | — |
| R059 | 待查 | `academy-lineageentry-screen`／`AcademyLineageEntry`／Popup | `screens/academy-lineageentry-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/nurture/AcademyLineageEntryView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 2 | 未審 | — |
| R060 | 待查 | `academy-midterm-progress-bar-screen`／`AcademyMidtermProgressBar`／Popup | `screens/academy-midterm-progress-bar-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 244 | 未審 | — |
| R061 | 待查 | `academy-midterm-screen`／`AcademyMidterm`／Popup | `screens/academy-midterm-screen.json` | 腳本引用 13 檔（首見 assets/scripts/core/systems/nurture/AcademyMidtermGoalView.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 4 / 直 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（10 檔） | 未全走鍵：版面字面 0、腳本中文字面行 635 | 未審 | — |
| R062 | 待查 | `academy-mood-hint-bar-screen`／`AcademyMoodHintBar`／Popup | `screens/academy-mood-hint-bar-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 233 | 未審 | — |
| R063 | 待查 | `academy-outing-menu-screen`／`AcademyOutingMenu`／Popup | `screens/academy-outing-menu-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/systems/nurture/AcademyOutingMenuViewModel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 263 | 未審 | — |
| R064 | 待查 | `academy-progress-review-screen`／`AcademyProgressReview`／Popup | `screens/academy-progress-review-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/nurture/AcademyProgressReview.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 262 | 未審 | — |
| R065 | 待查 | `academy-reportcard-screen`／`AcademyReportCard`／Popup | `screens/academy-reportcard-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/systems/nurture/AcademyCeremonyViewModel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 10 | 未審 | — |
| R066 | 待查 | `academy-session-screen`／`AcademySession`／Popup | `screens/academy-session-screen.json` | 腳本引用 20 檔（首見 assets/scripts/core/systems/nurture/AcademyPointsViewModel.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 52 | 待查（語意重複） | 條9待查（按鈕 52） | 有（20 檔） | 未全走鍵：版面字面 0、腳本中文字面行 564 | 未審 | — |
| R067 | 待查 | `academy-summer-camp-select-screen`／`AcademySummerCampSelect`／Popup | `screens/academy-summer-camp-select-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 254 | 未審 | — |
| R068 | 待查 | `academy-summer-event-popup-screen`／`AcademySummerEventPopup`／Popup | `screens/academy-summer-event-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 256 | 未審 | — |
| R069 | 待查 | `academy-support-deck-screen`／`AcademySupportDeck`／Popup | `screens/academy-support-deck-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/AcademySupportDeckController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 33 | 待查（語意重複） | 條9待查（按鈕 33） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 41 | 未審 | — |
| R070 | 待查 | `academy-support-formation-screen`／`AcademySupportFormation`／Popup | `screens/academy-support-formation-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 22 / 直 22 | 待查（語意重複） | 條9待查（按鈕 22） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 266 | 未審 | — |
| R071 | 待查 | `academy-tactic-replace-screen`／`AcademyTacticReplace`／Popup | `screens/academy-tactic-replace-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/AcademyFlowController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 251 | 未審 | — |
| R072 | 待查 | `academy-talentawaken-screen`／`AcademyTalentAwaken`／Popup | `screens/academy-talentawaken-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/services/GameAcademySaveStore.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 127 | 未審 | — |
| R073 | 待查 | `child-growth-popup-screen`／`ChildGrowthPopup`／Popup | `screens/child-growth-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/YearEndDefense.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 有（2 檔） | 未全走鍵：版面字面 2、腳本中文字面行 235 | 未審 | — |
| R074 | 待查 | `lineage-milestone-screen`／`LineageMilestone`／Popup | `screens/lineage-milestone-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 492 | 未審 | — |
| R075 | 待查 | `mentor-borrow-screen`／`NurtureMentorBorrow`／Popup | `screens/mentor-borrow-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/MentorHoldingsController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 9 | 待查（語意重複） | 條9待查（按鈕 9） | 無 | 未全走鍵：版面字面 11、腳本中文字面行 237 | 未審 | — |
| R076 | 待查 | `mentor-card-detail-screen`／`MentorCardDetail`／Popup | `screens/mentor-card-detail-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 1、腳本中文字面行 369 | 未審 | — |
| R077 | 待查 | `nurture-flow-screen`／`NurtureFlow`／Popup | `screens/nurture-flow-screen.json` | 腳本引用 18 檔（首見 assets/scripts/ui/core/AcademyFlowView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 38 | 待查（語意重複） | 條9待查（按鈕 38） | 有（14 檔） | 未全走鍵：版面字面 33、腳本中文字面行 667 | 未審 | — |
| R078 | 待查 | `nurture-graduation-screen`／`NurtureGraduationRecord`／Popup | `screens/nurture-graduation-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 5、腳本中文字面行 234 | 未審 | — |
| R079 | 待查 | `nurture-session-screen`／`NurtureSession`／UI2D | `screens/nurture-session-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（16 檔） | 未全走鍵：版面字面 15、腳本中文字面行 303 | 未審 | — |
| R080 | 待查 | `borrow-mentor`／聚合檔條目 | `screens/support-card-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 無 | 待查 | 未審 | — |

## 大廳與共用彈窗（23 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R081 | 待查 | `character-ds3-main`／- | `screens/character-ds3-main.json` | 腳本引用 6 檔（首見 assets/scripts/ui/components/character-ds3/CharacterDs3OverviewChild.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（1 檔） | 未全走鍵：版面字面 20、腳本中文字面行 255 | 未審 | — |
| R082 | 待查 | `lobby-hall-screen`／- | `screens/lobby-hall-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/HallLandscapeChrome.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 0 / 直 0 | 待查（語意重複） | 待查（需實拍） | 有（13 檔） | 未全走鍵：版面字面 160、腳本中文字面行 239 | 未審 | — |
| R083 | 待查 | `lobby-leaderboard-screen`／`LobbyLeaderboard`／Popup | `screens/lobby-leaderboard-screen.json` | 腳本引用 5 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 無 | 未全走鍵：版面字面 17、腳本中文字面行 236 | 未審 | — |
| R084 | 待查 | `lobby-main-screen`／- | `screens/lobby-main-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/UILabelText.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 9 / 直 10 | 待查（語意重複） | 條9待查（按鈕 10） | 有（4 檔） | 未全走鍵：版面字面 87、腳本中文字面行 249 | 未審 | — |
| R085 | 待查 | `lobby-mission-detail-dialog-screen`／`LobbyMissionDetailDialog`／Popup | `screens/lobby-mission-detail-dialog-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 7 / 直 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（3 檔） | 未全走鍵：版面字面 40、腳本中文字面行 262 | 未審 | — |
| R086 | 待查 | `lobby-officer-hud-screen`／`LobbyOfficerHud`／Popup | `screens/lobby-officer-hud-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/OfficerPanelsController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 234 | 未審 | — |
| R087 | 待查 | `lobby-officer-page-screen`／`LobbyOfficerPage`／Popup | `screens/lobby-officer-page-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/core/OfficerPanelsController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 2 / 直 2 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 3、腳本中文字面行 0 | 未審 | — |
| R088 | 待查 | `lobby-ranking-board-screen`／`LobbyRankingBoardPanel`／Popup | `screens/lobby-ranking-board-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/lobby/LobbyRecordsPanels.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 3 / 直 3 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 8、腳本中文字面行 0 | 未審 | — |
| R089 | 待查 | `onboarding-tutorial-screen`／`OnboardingTutorial`／Popup | `screens/onboarding-tutorial-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（9 檔） | 未全走鍵：版面字面 4、腳本中文字面行 362 | 未審 | — |
| R090 | 待查 | `rank-progress-screen`／`RankProgress`／Popup | `screens/rank-progress-screen.json` | 腳本引用 14 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 2、腳本中文字面行 231 | 未審 | — |
| R091 | 待查 | `rank-unlock-popup-screen`／`RankUnlockPopup`／Popup | `screens/rank-unlock-popup-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/OfficerFeatureUnlocks.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 3、腳本中文字面行 256 | 未審 | — |
| R092 | 待查 | `result-popup-screen`／`ResultPopup`／Popup | `screens/result-popup-screen.json` | 腳本引用 20 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（19 檔） | 未全走鍵：版面字面 0、腳本中文字面行 201 | 未審 | — |
| R093 | 待查 | `result-popup-victory-screen`／`ResultPopupVictory`／Popup | `screens/result-popup-victory-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/components/VictoryResultComposite.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 4 / 直 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（6 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R094 | 待查 | `retire-review-screen`／`RetireReview`／Popup | `screens/retire-review-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（9 檔） | 未全走鍵：版面字面 0、腳本中文字面行 412 | 未審 | — |
| R095 | 待查 | `breakthrough-animation`／聚合檔條目 | `screens/support-card-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 無 | 待查 | 未審 | — |
| R096 | 待查 | `title-screen`／- | `screens/title-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/TitleScreenBinder.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 19、腳本中文字面行 1 | 未審 | — |
| R097 | 待查 | `toast-message-screen`／`ToastMessage`／System | `screens/toast-message-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/ToastPlacement.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 278 | 未審 | — |
| R098 | 待查 | `tournament-screen`／`TournamentPanel`／Popup | `screens/tournament-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/TournamentPanelController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 14、腳本中文字面行 283 | 未審 | — |
| R099 | 待查 | `year1-goals-screen`／`Year1Goals`／Popup | `screens/year1-goals-screen.json` | 腳本引用 13 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 373 | 未審 | — |
| R100 | 待查 | `youth-pick-screen`／`YouthPick`／Popup | `screens/youth-pick-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 234 | 未審 | — |
| R101 | 待查 | `(程式登記 UIID.LobbyMain)`／`LobbyMain`／UI | `core/config/UIConfig.ts` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 0、腳本中文字面行 249 | 未審 | — |
| R102 | 待查 | `(程式登記 UIID.SystemAlert)`／`SystemAlert`／System | `core/config/UIConfig.ts` | 腳本引用 1 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R103 | 待查 | `(程式登記 UIID.Toast)`／`Toast`／Notify | `core/config/UIConfig.ts` | 腳本引用 79 檔（首見 assets/scripts/battle/controllers/BattleController.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（59 檔） | 未全走鍵：版面字面 0、腳本中文字面行 1151 | 未審 | — |

## 武將與寶物（33 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R104 | 待查 | `bloodline-mirror-ascension-screen`／`BloodlineMirrorAscension`／Fullscreen | `screens/bloodline-mirror-ascension-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 同版面：bloodline-mirror-awakening-screen、bloodline-mirror-loading-screen、bloodline-mirror-unowned-screen | 待查（需實拍） | 有（9 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R105 | 待查 | `bloodline-mirror-awakening-screen`／`BloodlineMirrorAwakening`／Fullscreen | `screens/bloodline-mirror-awakening-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 同版面：bloodline-mirror-ascension-screen、bloodline-mirror-loading-screen、bloodline-mirror-unowned-screen | 待查（需實拍） | 有（6 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R106 | 待查 | `bloodline-mirror-loading-screen`／`BloodlineMirrorLoading`／Fullscreen | `screens/bloodline-mirror-loading-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 同版面：bloodline-mirror-ascension-screen、bloodline-mirror-awakening-screen、bloodline-mirror-unowned-screen | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 2、腳本中文字面行 251 | 未審 | — |
| R107 | 待查 | `bloodline-mirror-unowned-screen`／`BloodlineMirrorUnowned`／Fullscreen | `screens/bloodline-mirror-unowned-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 同版面：bloodline-mirror-ascension-screen、bloodline-mirror-awakening-screen、bloodline-mirror-loading-screen | 待查（需實拍） | 有（6 檔） | 未全走鍵：版面字面 1、腳本中文字面行 234 | 未審 | — |
| R108 | 待查 | `elite-troop-codex-rail-screen`／`EliteTroopCodexRail`／Popup | `screens/elite-troop-codex-rail-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R109 | 待查 | `elite-troop-codex-screen`／`EliteTroopCodex`／Popup | `screens/elite-troop-codex-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 30、腳本中文字面行 291 | 未審 | — |
| R110 | 待查 | `factor-inherit-feedback-screen`／`FactorInheritFeedback`／Popup | `screens/factor-inherit-feedback-screen.json` | 腳本引用 3 檔（首見 assets/scripts/core/systems/FactorInheritFeedback.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 252 | 未審 | — |
| R111 | 待查 | `general-bloodline-vignette-screen`／`BloodlineVignette`／Popup | `screens/general-bloodline-vignette-screen.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/BloodlineVignetteText.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 250 | 未審 | — |
| R112 | 待查 | `general-detail-bloodline-v3-screen`／`GeneralDetailBloodlineV3`／Popup | `screens/general-detail-bloodline-v3-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R113 | 待查 | `general-detail-screen`／`GeneralDetail`／Popup | `screens/general-detail-screen.json` | 腳本引用 59 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 12 | 待查（語意重複） | 條9待查（按鈕 12） | 有（28 檔） | 未全走鍵：版面字面 12、腳本中文字面行 972 | 未審 | — |
| R114 | 待查 | `general-detail-unified-screen`／`GeneralDetailUnified`／Popup | `screens/general-detail-unified-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/components/GeneralDetailComposite.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 8 | 待查（語意重複） | 條9待查（按鈕 8） | 有（5 檔） | 未全走鍵：版面字面 16、腳本中文字面行 19 | 未審 | — |
| R115 | 待查 | `general-journal-screen`／`GeneralJournalPanel`／Popup | `screens/general-journal-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 5、腳本中文字面行 234 | 未審 | — |
| R116 | 待查 | `general-list-screen`／`GeneralList`／Game | `screens/general-list-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（8 檔） | 未全走鍵：版面字面 19、腳本中文字面行 346 | 未審 | — |
| R117 | 待查 | `general-portrait-screen`／`GeneralPortrait`／Popup | `screens/general-portrait-screen.json` | 腳本引用 22 檔（首見 assets/scripts/battle/views/EnemyLastWordsStage.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（6 檔） | 未全走鍵：版面字面 0、腳本中文字面行 385 | 未審 | — |
| R118 | 待查 | `general-quickview-screen`／`GeneralQuickViewPanel`／UI_2D | `screens/general-quickview-screen.json` | 腳本引用 2 檔（首見 assets/scripts/core/config/Constants.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 1、腳本中文字面行 1 | 未審 | — |
| R119 | 待查 | `general-version-gallery-screen`／`GeneralVersionGallery`／Popup | `screens/general-version-gallery-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/GeneralVersionGallery.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 9 / 直 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（4 檔） | 未全走鍵：版面字面 18、腳本中文字面行 241 | 未審 | — |
| R120 | 待查 | `honor-wall-panel-screen`／`HonorWall`／Popup | `screens/honor-wall-panel-screen.json` | 腳本引用 11 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 1 / 直 1 | 待查（語意重複） | 待查（需實拍） | 有（10 檔） | 未全走鍵：版面字面 4、腳本中文字面行 338 | 未審 | — |
| R121 | 待查 | `item-bag-screen`／`ItemBag`／Popup | `screens/item-bag-screen.json` | 腳本引用 11 檔（首見 assets/scripts/core/systems/ItemBagView.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 25 | 待查（語意重複） | 條9待查（按鈕 25） | 有（8 檔） | 未全走鍵：版面字面 15、腳本中文字面行 300 | 未審 | — |
| R122 | 待查 | `job-change-screen`／`JobChange`／Popup | `screens/job-change-screen.json` | 腳本引用 12 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（6 檔） | 未全走鍵：版面字面 10、腳本中文字面行 363 | 未審 | — |
| R123 | 待查 | `journal-hub-screen`／`JournalHubPanel`／Popup | `screens/journal-hub-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 12 | 待查（語意重複） | 條9待查（按鈕 12） | 有（5 檔） | 未全走鍵：版面字面 9、腳本中文字面行 234 | 未審 | — |
| R124 | 待查 | `mercenary-panel-screen`／`MercenaryPanel`／Popup | `screens/mercenary-panel-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/MercenaryBond.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 11 | 待查（語意重複） | 條9待查（按鈕 11） | 有（6 檔） | 未全走鍵：版面字面 10、腳本中文字面行 238 | 未審 | — |
| R125 | 待查 | `relation-graph-screen`／`RelationGraph`／Popup | `screens/relation-graph-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/systems/RelationGraph.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 17 | 待查（語意重複） | 條9待查（按鈕 17） | 有（4 檔） | 未全走鍵：版面字面 2、腳本中文字面行 262 | 未審 | — |
| R126 | 待查 | `spirit-card-detail-screen`／`SpiritCardDetail`／Popup | `screens/spirit-card-detail-screen.json` | 腳本引用 11 檔（首見 assets/scripts/ui/components/TallyDetailPortraitPage.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 2 | 待查（語意重複） | 待查（需實拍） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 272 | 未審 | — |
| R127 | 待查 | `spirit-codex-screen`／`SpiritCodex`／Popup | `screens/spirit-codex-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 7 | 待查（語意重複） | 條9待查（按鈕 7） | 有（5 檔） | 未全走鍵：版面字面 6、腳本中文字面行 249 | 未審 | — |
| R128 | 待查 | `spirit-tally-detail-screen`／`SpiritTallyDetail`／Popup | `screens/spirit-tally-detail-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（3 檔） | 未全走鍵：版面字面 3、腳本中文字面行 259 | 未審 | — |
| R129 | 待查 | `support-card-list`／聚合檔條目 | `screens/support-card-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R130 | 待查 | `support-card-detail`／聚合檔條目 | `screens/support-card-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R131 | 待查 | `support-card-team-edit`／聚合檔條目 | `screens/support-card-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R132 | 待查 | `ultimate-codex-screen`／`UltimateCodex`／Popup | `screens/ultimate-codex-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/UltimateUpgrade.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 1 | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 243 | 未審 | — |
| R133 | 待查 | `warehouse-panel-screen`／`WarehousePanel`／Popup | `screens/warehouse-panel-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/WarehousePanelController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（5 檔） | 未全走鍵：版面字面 5、腳本中文字面行 15 | 未審 | — |
| R134 | 待查 | `(程式登記 UIID.GeneralDetailBloodline)`／`GeneralDetailBloodline`／PopUp | `core/config/UIConfig.ts` | 腳本引用 5 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 265 | 未審 | — |
| R135 | 待查 | `(程式登記 UIID.GeneralQuickView)`／`GeneralQuickView`／PopUp | `core/config/UIConfig.ts` | 腳本引用 10 檔（首見 assets/scripts/battle/views/BattleScene.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 159 | 未審 | — |
| R136 | 待查 | `(程式登記 UIID.SpiritFamilyOverview)`／`SpiritFamilyOverview`／PopUp | `core/config/UIConfig.ts` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（4 檔） | 未全走鍵：版面字面 0、腳本中文字面行 299 | 未審 | — |

## 抽卡商城（18 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R137 | 待查 | `destiny-opening-screen`／`DestinyOpening`／Popup | `screens/destiny-opening-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/systems/DestinyOpening.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 13 / 直 13 | 待查（語意重複） | 條9待查（按鈕 13） | 有（13 檔） | 未全走鍵：版面字面 8、腳本中文字面行 255 | 未審 | — |
| R138 | 待查 | `destiny-shop-screen`／`DestinyShop`／Popup | `screens/destiny-shop-screen.json` | 腳本引用 10 檔（首見 assets/scripts/core/services/LocalGachaService.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 4 / 直 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 13、腳本中文字面行 277 | 未審 | — |
| R139 | 待查 | `duplicate-pull-popup-screen`／`DuplicatePullPopup`／Popup | `screens/duplicate-pull-popup-screen.json` | 腳本引用 6 檔（首見 assets/scripts/ui/core/DuplicatePullPopupController.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（4 檔） | 未全走鍵：版面字面 21、腳本中文字面行 260 | 未審 | — |
| R140 | 待查 | `gacha-ds3`／- | `screens/gacha-ds3.json` | 腳本引用 4 檔（首見 assets/scripts/ui/core/GachaActionBindings.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（6 檔） | 未全走鍵：版面字面 30、腳本中文字面行 239 | 未審 | — |
| R141 | 待查 | `gacha-main-screen`／`GachaMain`／UI2D | `screens/gacha-main-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 10 | 待查（語意重複） | 條9待查（按鈕 10） | 有（7 檔） | 未全走鍵：版面字面 51、腳本中文字面行 296 | 未審 | — |
| R142 | 待查 | `gacha-pull-result`／- | `screens/gacha-pull-result.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/GachaFlowCoordinator.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 0 / 直 0 | 待查（語意重複） | 待查（需實拍） | 有（2 檔） | 未全走鍵：版面字面 102、腳本中文字面行 19 | 未審 | — |
| R143 | 待查 | `gacha-main`／聚合檔條目 | `screens/gacha-screen.json` | 腳本引用 7 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 同版面：gacha-result | 待查（需實拍） | 有（7 檔） | 未全走鍵：版面字面 0、腳本中文字面行 266 | 未審 | — |
| R144 | 待查 | `gacha-result`／聚合檔條目 | `screens/gacha-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 同版面：gacha-main | 待查（需實拍） | 有（7 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R145 | 待查 | `gacha-destiny-shop`／聚合檔條目 | `screens/gacha-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 走鍵（程式判定：無中文字面） | 未審 | — |
| R146 | 待查 | `divination-popup`／聚合檔條目 | `screens/gacha-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 無 | 待查 | 未審 | — |
| R147 | 待查 | `gacha-shop-ds3`／- | `screens/gacha-shop-ds3.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 無 | 未全走鍵：版面字面 221、腳本中文字面行 0 | 未審 | — |
| R148 | 待查 | `hero-wish-pick-screen`／`HeroWishPickPanel`／Popup | `screens/hero-wish-pick-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 3 | 待查（語意重複） | 待查（需實拍） | 有（1 檔） | 未全走鍵：版面字面 2、腳本中文字面行 0 | 未審 | — |
| R149 | 待查 | `recruit-hall-screen`／`RecruitHall`／Popup | `screens/recruit-hall-screen.json` | 腳本引用 9 檔（首見 assets/scripts/ui/core/FullscreenPageGate.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 11 | 待查（語意重複） | 條9待查（按鈕 11） | 有（3 檔） | 未全走鍵：版面字面 5、腳本中文字面行 247 | 未審 | — |
| R150 | 待查 | `season-pass-screen`／`SeasonPass`／Popup | `screens/season-pass-screen.json` | 腳本引用 9 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 6 | 待查（語意重複） | 條9待查（按鈕 6） | 有（2 檔） | 未全走鍵：版面字面 6、腳本中文字面行 361 | 未審 | — |
| R151 | 待查 | `shop-choose-screen`／`ShopChoose`／Popup | `screens/shop-choose-screen.json` | 腳本引用 3 檔（首見 assets/scripts/ui/core/PremiumPageSkin.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 14 / 直 14 | 待查（語意重複） | 條9待查（按鈕 14） | 有（1 檔） | 未全走鍵：版面字面 0、腳本中文字面行 26 | 未審 | — |
| R152 | 待查 | `shop-main-screen`／`ShopMain`／Popup | `screens/shop-main-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 11 | 待查（語意重複） | 條9待查（按鈕 11） | 有（5 檔） | 未全走鍵：版面字面 1、腳本中文字面行 289 | 未審 | — |
| R153 | 待查 | `wish-altar-screen`／`WishAltarPanel`／Popup | `screens/wish-altar-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/lobby/LobbyWishOfferPanels.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 10 / 直 10 | 待查（語意重複） | 條9待查（按鈕 10） | 有（3 檔） | 未全走鍵：版面字面 30、腳本中文字面行 0 | 未審 | — |
| R154 | 待查 | `(程式登記 UIID.Gacha)`／`Gacha`／UI | `core/config/UIConfig.ts` | 腳本引用 119 檔（首見 assets/scripts/core/api/clientstorage/GachaLegacyStorage.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（116 檔） | 未全走鍵：版面字面 0、腳本中文字面行 874 | 未審 | — |

## 大地圖出巡（7 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R155 | 待查 | `lobby-deck-select-screen`／`LobbyDeckSelect`／Popup | `screens/lobby-deck-select-screen.json` | 腳本引用 2 檔（首見 assets/scripts/ui/core/DeckSelectController.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 7、腳本中文字面行 239 | 未審 | — |
| R156 | 待查 | `lobby-lead-select-screen`／`LobbyLeadSelect`／Popup | `screens/lobby-lead-select-screen.json` | 腳本引用 1 檔（首見 assets/scripts/ui/scenes/LobbyScene.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（4 檔） | 未全走鍵：版面字面 12、腳本中文字面行 234 | 未審 | — |
| R157 | 待查 | `quick-sortie-screen`／`QuickSortie`／Popup | `screens/quick-sortie-screen.json` | 腳本引用 5 檔（首見 assets/scripts/ui/core/BattlePopupMaterialPlan.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 4 / 直 4 | 待查（語意重複） | 條9待查（按鈕 4） | 有（3 檔） | 未全走鍵：版面字面 0、腳本中文字面行 250 | 未審 | — |
| R158 | 待查 | `rival-diplomacy-screen`／`RivalDiplomacy`／Popup | `screens/rival-diplomacy-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/managers/GameSession.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 15 | 待查（語意重複） | 條9待查（按鈕 15） | 有（5 檔） | 未全走鍵：版面字面 8、腳本中文字面行 356 | 未審 | — |
| R159 | 待查 | `sandtable-territory-screen`／`SandtableTerritory`／Popup | `screens/sandtable-territory-screen.json` | 腳本引用 8 檔（首見 assets/scripts/core/config/UIConfig.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 15 | 待查（語意重複） | 條9待查（按鈕 15） | 有（4 檔） | 未全走鍵：版面字面 28、腳本中文字面行 344 | 未審 | — |
| R160 | 待查 | `scout-panel-screen`／`ScoutPanel`／Popup | `screens/scout-panel-screen.json` | 腳本引用 6 檔（首見 assets/scripts/core/systems/ScoutIntel.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 5 / 直 5 | 待查（語意重複） | 條9待查（按鈕 5） | 有（7 檔） | 未全走鍵：版面字面 22、腳本中文字面行 276 | 未審 | — |
| R161 | 待查 | `sortie-setup-screen`／`SortieSetup`／Popup | `screens/sortie-setup-screen.json` | 腳本引用 7 檔（首見 assets/scripts/ui/components/ComboRosterPanel.ts） | 待查 | 有（直版 layoutPortrait） | 有（橫版 layout） | 橫 21 / 直 21 | 待查（語意重複） | 條9待查（按鈕 21） | 有（17 檔） | 未全走鍵：版面字面 6、腳本中文字面行 247 | 未審 | — |

## 其他（5 列）

| 編號 | 名稱（中文） | 識別（id／uiId／層級） | 來源檔 | 怎麼進去 | 主責組 | 直拿圖 | 橫拿圖 | 按鈕數（橫／直） | 重複功能 | 標準不過項 | 測試（tests/） | 四語 | 審核狀態 | 審核版本 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| R162 | 待查 | `character-ds3`／- | `screens/character-ds3.json` | 腳本引用 12 檔（首見 assets/scripts/ui/components/character-ds3/CharacterDs3OverviewChild.ts） | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 9 | 待查（語意重複） | 條9待查（按鈕 9） | 有（18 檔） | 未全走鍵：版面字面 17、腳本中文字面行 369 | 未審 | — |
| R163 | 待查 | `rate-info-popup`／聚合檔條目 | `screens/gacha-screen.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 無 | 待查 | 未審 | — |
| R164 | 待查 | `v2-workflow-skip-editor`／- | `screens/v2-workflow-skip-editor.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R165 | 待查 | `v2-workflow`／- | `screens/v2-workflow.json` | 待查 | 待查 | 無 layoutPortrait 欄 | 有（橫版 layout） | 橫 0 | 待查（語意重複） | 待查（需實拍） | 無 | 走鍵（程式判定：無中文字面） | 未審 | — |
| R166 | 待查 | `(程式登記 UIID.SupportCard)`／`SupportCard`／PopUp | `core/config/UIConfig.ts` | 腳本引用 32 檔（首見 assets/scripts/core/api/localserver/SupportCardEffect.ts） | 待查 | 無 layoutPortrait 欄 | 無 layout 欄 | 待查（無 layout 欄） | 待查（語意重複） | 待查（需實拍） | 有（23 檔） | 未全走鍵：版面字面 0、腳本中文字面行 421 | 未審 | — |

## 待查欄統計（格數）

| 欄 | 待查格數 |
|---|---|
| 名稱（中文） | 166 |
| 怎麼進去 | 16 |
| 主責組 | 166 |
| 按鈕數 | 15 |
| 重複功能 | 160 |
| 標準不過項 | 89 |
| 四語 | 4 |

## 審核紀錄

全部列預設「未審」，審核版本「—」。依 `ui-ux-standard.md` 第六節，通過須附直橫實拍並由側輔組蓋章；本骨架未附實拍。

## 戰力數字出現處

依程式與多語系字串掃描（2026-12-25），未逐頁實機確認。「大字」指以大字號顯示戰力數值。

| 檔名:行 | 畫面中文名 | 是否大字 | 說明 |
|---|---|---|---|
| assets/scripts/ui/general-detail/GeneralDetailScreen.ts:806-807 | 武將詳情 | 是（72 號字） | 單一武將戰力；算法 GeneralDetailModel.buildPower |
| assets/scripts/ui/general-detail/GeneralDetailScreen.ts:1374-1376 | 武將詳情（戰力說明彈窗） | 否 | 點戰力看說明一句 |
| assets/scripts/ui/core/TournamentPanelController.ts:119 | 錦標賽報名狀態 | 否 | 文字行「出戰：…（戰力 N）」，總戰力小字 |
| assets/scripts/ui/core/ScoutPanelController.ts:146 | 偵查面板 | 否 | 將領「評級」文字串接，非數值 |
| assets/scripts/battle/views/UnitRenderer.ts:3403 | 戰鬥單位列 | 未確認 | 註解寫「戰力」，程式實為 AttackBadge 區段，需實機確認 |
| assets/scripts/ui/core/SortieSetupController.ts:351-373 | 出征編制 | 否 | 顯示統率／智力等單項星數，未見總戰力數字 |
| assets/resources/i18n/zh-TW.json:11078 (`ui.general.ux.power`) | 武將詳情（戰力標籤） | 是 | 上列武將詳情的標籤字樣 |
| assets/resources/i18n/zh-TW.json:6732 (`sortie.best.reason.power`) | 出征編制（建議理由） | 否 | 「戰力不及」一句，無數字 |

查無結果（已查）：
- 搜尋畫面：未找到顯示總戰力的程式。
- 諸侯榜（ui/coreux/LordsBoardPage.ts）：國力分數有算（LordsBoardModel.ts:33），頁面未顯示數字。
- 版面 JSON（assets/resources/ui-spec/layouts）：無「戰力」「power」字樣的版面欄位。
- 資料層（GameSession.ts:7734、9980 `estimateSortiePower`）：只傳資料，UI 顯示未查到。

待確認：出征編制頁是否有總戰力大字，需實機或版面截圖確認；本次結論是未見。
