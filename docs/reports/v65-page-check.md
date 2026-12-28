# v65 候選頁面檢查（06a22a21c＋ad3eae56bb，本機合併、未推）

沒有 Cocos 引擎，沒看過任何畫面；依版面 json、讀碼與測試替身。合併無衝突，型別檢查（test 設定）與 TS2304／2552 為 0，沒跑全套。出擊確認與續戰沒看到卡死（相關測試過）。

## 找到的（都不是這次改動造成）
1. 英靈卡詳情／虎符詳情的 `EquipButton`、`UpgradeButton`、`TroopDetailButton`：沒有文字、沒有點擊處理（`ui-spec/layouts/spirit-tally-detail-main.json`；掛載處 `LobbyCodexPanels.ts`、`TigerTallyDetailComposite.ts` 只綁關閉鈕）。需實機確認看不看得到。
2. 返回鍵不在右上角：出擊編制（直橫，左下 `sortie-setup-main*.json`）、戰俘處置（直橫，左上 `prisoner-disposal-main*.json`）、天下大地圖直向（左下，`WorldMapPortrait.ts`，刻意設計且有測試斷言）。

重現用失敗測試：`docs/patches/back-button-v65.test.ts.txt`（5 敗；suite `createBackButtonTopRightSuite`）。

## 行號與建議改法（06a22a21c；路徑省略 `assets/`，給 v66）

### 返回鍵
| 頁面 | 位置 | 是「返回」嗎 | 建議 |
|---|---|---|---|
| 出擊編制 | `resources/ui-spec/layouts/sortie-setup-main.json:653-657`（left 14, top 874）、`.portrait.json:648-652`（left 16, top 1766） | 是。字用 `common.back`（`scripts/ui/core/SortieSetupController.ts:456`）、返回圖示（`PremiumSortieSkin.ts:38`），按下＝取消本次編制並回上一頁（`LobbySortieSetup.ts:166`） | `widget` 改 `right`＋靠頂的 `top`。右上目前放什麼沒核對，改前要看版面 |
| 戰俘處置 | `resources/ui-spec/layouts/prisoner-disposal-main.json:50-54`（left 28）、`.portrait.json:50-54` | 是（「‹ 回大廳」，`PrisonerDisposalController.ts:222`、`LobbyScene.ts:8697`） | `left: 28` 改 `right: 28`；標題列是否讓得開沒核對 |
| 天下大地圖直向 | `scripts/ui/world/WorldMapPortrait.ts:41`（左下 48×48） | 是 | 刻意設計（1226-d）且有測試斷言左下。建議交總PM／使用者裁定，不要直接改 |

### 三顆沒字沒反應的鈕
`resources/ui-spec/layouts/spirit-tally-detail-main.json:205-207`：`EquipButton`、`UpgradeButton`、`TroopDetailButton`。掛載只綁關閉鈕（`scripts/ui/scenes/lobby/LobbyCodexPanels.ts:93-95`、`scripts/ui/components/TigerTallyDetailComposite.ts:103`）。建議：功能做出來之前把這三個節點從版面拿掉（或 `active: false`），不要放空白鈕。需實機確認目前是否看得到。
