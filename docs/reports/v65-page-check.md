# v65 候選頁面檢查（06a22a21c＋ad3eae56bb，本機合併、未推）

沒有 Cocos 引擎，沒看過任何畫面；依版面 json、讀碼與測試替身。合併無衝突，型別檢查（test 設定）與 TS2304／2552 為 0，沒跑全套。出擊確認與續戰沒看到卡死（相關測試過）。

## 找到的（都不是這次改動造成）
1. 英靈卡詳情／虎符詳情的 `EquipButton`、`UpgradeButton`、`TroopDetailButton`：沒有文字、沒有點擊處理（`ui-spec/layouts/spirit-tally-detail-main.json`；掛載處 `LobbyCodexPanels.ts`、`TigerTallyDetailComposite.ts` 只綁關閉鈕）。需實機確認看不看得到。
2. 返回鍵不在右上角：出擊編制（直橫，左下 `sortie-setup-main*.json`）、戰俘處置（直橫，左上 `prisoner-disposal-main*.json`）、天下大地圖直向（左下，`WorldMapPortrait.ts`，刻意設計且有測試斷言）。

重現用失敗測試：`docs/patches/back-button-v65.test.ts.txt`（5 敗；suite `createBackButtonTopRightSuite`）。
