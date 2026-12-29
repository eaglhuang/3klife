# UiPopup 顯示中置頂 v2（r56，基底 535ec419d2，取代 v1）

工作樹：/home/user/3klife-pop（git worktree，detached 535ec419d2；node_modules 為 /home/user/3klife-g1/node_modules 的 symlink，未入補丁）。
未動 /home/user/3klife-g1、/home/user/3klife（master 有別人的暫存刪除，未碰）。

## 方向（v1 → v2）
- v1：非彈窗節點壓上來就提彈窗（會蓋住刻意開在彈窗之上的子畫面、確認框、升級、設定、出戰編組等）。
- v2：只有「底層節點」（HALL_BASE_LAYER_NODES）排到顯示中彈窗之上才提彈窗。其他節點一律不搶。
- 提的方式：不是整個提到最上面，而是只把彈窗放到「最上面那個底層節點」之上（底層之上的子畫面、確認框仍在最上）。多個彈窗保持彼此順序（由上往下處理）。
- 教學框、系統層、提示條（POPUP_UNDER_NODES）被提起時一併留在彈窗之上（沿用 v1）。
- 排隊放行（uiOverlayGate）仍是提到最上層（原行為）。同鍵再開：只在底層蓋住時才提（v1 是無條件提，已改）。

## 底層清單（HALL_BASE_LAYER_NODES，只寫在 kit/UiPopup.ts 一處，導出給測試用）
名稱為大廳宿主的直接子節點（實際掛點查證）：
| 節點名 | 掛載處（檔:行） | 說明 |
|---|---|---|
| LobbyHallHost | ui/scenes/LobbyScene.ts:7325（_mountPreviewScreenHost 'LobbyHallHost','lobby-hall-screen'） | 大廳主畫面的宿主。LobbyHallScreen 是它底下的子節點，不是 LobbyScene 的直接子節點，不列。換季／方向重建時 UIScreenPreviewHost 在同一個宿主內銷毀子節點再建（UIScreenPreviewHost.ts:345、723），宿主本身不換，名稱不變。戰後取回走 _retention（LobbyScene.ts:11104）。 |
| LobbyMainHost | LobbyScene.ts:10918（_mountCityLayer 占位節點） | 大廳常駐，HALL_IDLE_HOSTS 也列 |
| CityHubHost | LobbyScene.ts:3602 | 城池子選單，大廳底層（COVERED_BY_HALL_HOSTS） |
| Year1GoalsHost | ui/scenes/lobby/LobbySeasonPanels.ts:209；LobbyScene.ts:5781 _raiseYear1Host（setSiblingIndex 無事件） | 年一目標，派工單列為底層 |
| Background | LobbyScene.ts:1339、6781 getChildByName（場景底圖，不是程式新建的） | 大廳底圖 |
| BtnMindMailbox | ui/components/mind/MindRequestPanel.ts:98-99（new Node，parent.addChild）；LobbyScene.ts:7431-7432 planEntryAboveBase 移位 | 季報信箱常駐入口，在底層之上、彈窗之下 |
| StreetEntryButton | ui/life/cocos/LifeStreetEntry.ts:41（ENTRY_NODE）；:274 附近 setSiblingIndex 跟大廳 +1 | 街道入口鈕（常駐）。注意：「街道頁」本身不是此節點，不列 |
| HonorWallEntry | ui/components/LobbyEntryButtons.ts:11、23-30 | 名譽牆入口（常駐） |
| TreasuryStatusWidget | ui/components/TreasuryStatusWidget.ts:16（NODE_NAME） | 國庫狀態（常駐） |

每項有一案測試（tests/UiPopupStaysOnTop.test.ts，表格迴圈產生 9 案）。

## 刻意不列（有理由）
- TodayThreeHost（ui/scenes/lobby/LobbySeasonPanels.ts:120-122）：keepTodayThreeOnTop（:159-165）註解寫明要壓在後掛的面板（紅顏展示、開場面板、彈窗）之上，列入會把它蓋住。**待協調者決定**：派工單把「大廳常駐元件」列為底層，這個是常駐卻刻意在上，我判為刻意在上。
- LeadSelectHost、DeckSelectHost（LobbyScene.ts:9889、9913）：LobbyScene.ts:11116 註解稱為「大廳底層小卡」，但它們屬出戰編組一系，派工單點名「出戰編組」要保留在上面。不確定它們是否會刻意開在彈窗之上，故不列。**待協調者決定**。
- SortieSetupHost、ConfirmModal:*、子畫面（GeneralDetail、Shop、Gacha 等）：刻意開在上面，不列。
- LobbyRankingEntryButton：只出現在 ui/core/ScreenOrientationTier.ts 的 HALL_IDLE_HOSTS，全程式無建立點，疑似舊名，不列。
- Camera、SubLabel、__ui-backdrop：未查到與彈窗同層的建立點，不列（SubLabel 只見於 UnderlayOcclusion.ts 的保留名單）。
- AvatarTalkBubble（ui/core/AvatarTalkBubble.ts:253、234-247）：掛到最上層祖先，屬說話泡泡，未判定為底層，不列。
- NetworkStatusHost（LobbyScene.ts:4146）：未列入任一清單，不動。

## 提下（POPUP_UNDER_NODES，沿用 v1）
OnboardingTutorialHost（ui/core/LobbyOpeningPanels.ts:132）、RotationCover（ui/kit/UiRotationCover.ts:8,15）、SaveReloadFailOverlay（ui/dev/SaveReloadFailOverlay.ts:29）、ToastContainer（LobbyScene.ts:1537）、SeasonPopupSkipButton（ui/components/SeasonPopupSkipButton.ts）。

## 每幀檢查：保留，只看底層清單
- 去不掉的理由（查 LobbyScene，提前不發事件）：
  - LobbyScene.ts:5781-5789 _raiseYear1Host：Year1GoalsHost 用 setSiblingIndex 提前，不發 CHILD_ADDED。
  - LobbyScene.ts:12381 _bringNodeToFront：LobbyHallHost 等 setSiblingIndex，不發事件。
  - LobbyScene.ts:11122-11124：取回的宿主 setSiblingIndex。
  - 另有 active 切換（大廳隱藏／顯示）也不發事件。
- 所以：CHILD_ADDED 負責掛上當下；每幀 EVENT_BEFORE_UPDATE 負責提前與顯示切換。每幀只掃一次同父層（O(子節點數)，節點少），不呼叫其他檢查。
- 關閉時解除 CHILD_ADDED 與每幀監聽（uiLifetime cleanup，沿用 v1）。

## 與 LobbyScene 既有機制的互動（未改，只記錄）
- LobbyScene 有 _raisePopupsAboveHall（LobbyScene.ts:7429）與 LobbyPopupLayer.planPopupsAboveHall（LobbyPopupLayer.ts:48），以名單（LOBBY_POPUP_HOST_ORDER）抬起它自己的彈窗宿主。
- 它把 kit 的 UiPopup:* 節點當成「非彈窗的底層節點」，可能把自己的彈窗抬到 UiPopup 之上。兩邊只抬彈窗，不互相遞迴，但順序可能被 LobbyScene 那邊改寫。沒有實機驗證。

## 驗證
- tests/UiPopupStaysOnTop.test.ts：15 案全綠（9 案底層逐項 + 無事件提前 + 子畫面／確認框不搶 + 底層之上子畫面 + 後開在上 + 教學框／系統層 + 同鍵再開）。
- 紅測：暫時停用 raiseAboveHall，14 案紅、只有「不搶」案綠（符合預期）。
- 相關套件 20 個檔全綠：UiPopupStaysOnTop、UiKit、AmiLetterBag、AmiLetterDeferred、AmiTenLettersFlow、LobbyPopupLayer、PopupBodyBounds、PopupReopenTwice、PopupDismiss、BeheadConfirmSingle、IterableSpreadGuard、I18nMissingKeys、UiSelfDrawGuard、LobbyPopupArtRelease、TopmostPopupPolicy、SeasonPopupQueue、SavePausedHint、ResultPopup、FirstYearPopupQueue、CcclassDecoratorGuard。
- npx tsc -p tsconfig.test.json --noEmit：exit 0。
- diag2.js：UiPopup.ts 與新測試各 0 錯。
- 補丁 out/ui-popup-ontop-v2-r56.patch：在乾淨 535ec419d2 上 git apply --check 通過並實際套用後比對一致。

## 沒驗到／限制
- 未在 Cocos 編輯器或實機跑，引擎的 setSiblingIndex 與 CHILD_ADDED 時機只用替身驗。
- 未跑全套測試、未跑 compute-gate。
- 未改 LobbyScene.ts、shared、RuleVersion、core/nurture、主翻譯檔、守門基準；未產 .meta；未推送。
- 派工單說的「原兩案（先紅後綠）」：以 v1 的兩個情境（後掛底層蓋住、無事件提前）改為底層名單重寫為測試，紅測見上。
- 「排隊順序」：沿用既有 SeasonPopupQueue、FirstYearPopupQueue、TopmostPopupPolicy 等測試，全綠；新增測試未另測排隊放行。
- 出戰編組（LeadSelect／DeckSelect）與今日三事是否應列入底層，需協調者確認（見「刻意不列」）。
