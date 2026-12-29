# r50 狀態對照（cloud/v66-r50，de8c3cfc0）｜基準為推定｜讀碼，未實機

## 基準（推定，非確認）
- 主基準：cloud/stack-1229-a 的 0e45b3c6a（推定為 1229-rc9，依版號字樣推定；未在 GitHub 找到 eea8d83ea 建置提交）。
- 已 unshallow（只限 stack-1229-a、v66-r50）。merge-base(0e45b3c6a, de8c3cfc0) = a4ba8b86f。
- 0e45b3c6a..de8c3cfc0 共 803 個提交，2730 檔有差。
- 副查：cloud/stack-1230-a 3afd2d32f3（比 0e45 多 23 提交），與 r50 互不為祖先。它有的改動 r50 沒有，不影響下列判定。
- 判法：(a) 檔案內容 r50 vs 0e45；(b) 0e45..r50 有哪些提交碰該檔。「同檔有改但與該問題無關＝沒修」。
- 題號與舊審核編號的對應是推測（依內容比對）。

## 一覽（issue｜相關檔｜基準→r50｜判定）
5431｜LobbyScene.ts、LobbyOverlayRules.ts、LobbyEntryLayout.ts、FirstYearOnboardingCard.ts｜8868a56865 在 LobbyScene.ts _syncSubpage 加 `streetEntryGate.set('lobby-subpage', open)`（子頁開著時收起出去逛逛）。LobbyOverlayRules、LobbyEntryLayout 與基準相同。FirstYearOnboardingCard 內容與基準相同，教學文字未改。｜部分（子頁收起有改；教學提示未改）

5432｜WishAltarController.ts、wish-altar-main(.portrait).json、DailySubsidyNotice.ts｜WishAltarController 只改一行「靈玉不足」→「靈玉不夠」（1 行）。版面與 DailySubsidyNotice 同基準。黑底紅塊、子選單沒收未見對應改。｜沒修

5433｜HonorWallCollectionController.ts、honor-wall-panel-main.json、LobbyRecordsPanels.ts｜版面與控制器同基準。LobbyRecordsPanels 只改點擊無宿主時 `showNotOpenYet()`（7f7ecb8523）。黑底空白、狀態重複未見對應改。｜沒修

5434｜LobbyCityHubController.ts、officer-feature-unlocks.json｜131458dc39 的 LobbyCityHubController 改動是 i18n 包裝（t('ui.lobby.…')）。子選單寬、培育子選單、紅點未見改。解鎖檔同基準。｜沒修

5435｜NurtureHubModel.ts、UiSceneHub.ts、LobbyScene.ts｜8868a56865：NurtureHubModel 加 `topClear: L.topClear`；UiSceneHub jumpLead 用 topClear（直屏）。LobbyScene 培育院開著時把城池底欄 veil 透明（底列蓋住問題）。氣泡行 `bubble: i > 0 ? undefined : later ? '明年春天見！'…` 與基準相同，未改。｜部分（底欄蓋與頂端有改；氣泡疊未改）

5436｜FirstYearMeetPage.ts、YouthMeetLayout.ts｜FirstYearMeetPage 只加台詞來源 `youthMeetLineText(...)`（1 行）。YouthMeetLayout 與基準相同。畫風未改。｜沒修

5437｜BondingSetupController.ts、bonding-setup-main(.portrait).json｜Controller 只改註解 20→18 歲（1 行）。版面檔兩份皆與基準相同。｜沒修

5438｜GeneralListComposite.ts、GeneralListLayout.ts、general-list-main.portrait.json｜版面檔與 GeneralListLayout 同基準。GeneralListComposite 新增篩選列與欄頭文字，但篩選列預設關（ROSTER_CHIP_FILTER_DEFAULT_ON=false；`_chipShiftedTops` 關閉時回傳原值）。返回鈕與排序鈕位置未改。｜沒修

5439｜ExtremeTaskPanelController.ts、extreme-task-main.json｜版面與控制器同基準。｜沒修

5440｜BattleReviewController.ts、battle-review-main.json｜版面與控制器同基準。｜沒修

5441｜LobbyRankingBoardController.ts、lobby-ranking-board-main.json、DailyReportController.ts、daily-report-main.json｜四檔同基準。風雲榜、日報的標題與空白未改。｜沒修

5442｜GroceryShopController.ts、LifeMarketBoardPanel.ts（新）、LifeMarketBoardZh.ts（新）、FindPersonResolver.ts、LifeFindPageLayout.ts｜GroceryShopController 加 withSavesHeld 壓存檔（邏輯，非畫風）。LifeMarketBoardPanel 為 r50 新檔（131458dc39），是否接到公開版路徑未查。FindPersonResolver、LifeFindPageLayout 與基準相同，找人蓋住未改。｜無法判定（看板）；找人部分沒修

5443｜LifeTeaPanel.ts（新，304 行）、LifeTeaLeafLayout.ts（新）、LifeProtoScene.ts（茶館泡茶鈕 `teaBrewEnabled`，預設關）｜新泡茶面板僅 ?teaBrew=1 預覽開。既有茶館字級未見改。｜無法判定

5444｜LifeProtoScene.ts（新增 LifeFigureStoryPage 與「有事找你」清單，r50 新）、MailboxLayout.ts、LifeMailEnvelopeLayout.ts｜MailboxLayout、封套版面與基準相同。新頁有返回鈕，但未驗是否蓋住。小狗浮空的 dogRoadFilter 相關行未改。｜無法判定

5445｜StreetCrowdPlacement.ts、StreetEntry.ts、LifeProtoScene.ts｜StreetCrowdPlacement、StreetEntry 與基準相同（StreetEntry 只有找人用名單，不影響泡泡）。LifeProtoScene 泡泡相關行未改。｜沒修

5446｜LifeShopGamePanel.ts、LifeShopGameLogic.ts、LifeShopScene.ts｜三檔與基準相同。｜沒修

5447｜clan-shrine-main.json、clan-shrine-main.portrait.json｜兩檔與基準相同。｜沒修

## 統計
- 部分：5431、5435（2 題；各附 diff 行）
- 沒修：5432、5433、5434、5436、5437、5438、5439、5440、5441、5445、5446、5447（12 題）
- 無法判定：5442、5443、5444（3 題）
- 可能已修：0 題
- 全部讀碼，未實機。
- 1230-a 副查：另有 LobbyScene 的 CityHub 覆蓋邏輯（_syncCoveredHosts）、GeneralList 字串包裝，r50 沒有；不改上面判定。
