# v66 畫面開→關→再開 漏失掃描（底 cloud/v66-r43 = 1a919dde5f）

## 已確認並修（一錯一補丁）
- **監獄處置窗（大廳 PrisonerPopupHost）**：`_refreshPrisonerPopup` 只看 binder，窗關後的 finally／頓悟回答回呼仍會借 `gov_prison` 底圖，直到下次關窗才還。
  - 重現：開俘虜窗 → 按「稍後」或處置完最後一位 → 窗關著時底圖仍被借住。
  - 修法：窗節點停用時直接不畫（`LobbyScene.ts` `_refreshPrisonerPopup`）。開窗路徑先 active=true 再刷新，不受影響。
  - 測試：`PrisonerPopupHiddenRefresh`，修前紅（關窗後的刷新又借一張）、修後綠。
  - 補丁：`docs/patches/ui-prisoner-hidden-refresh-r43.patch`（71 行，git apply --check 通過）。

## 疑似，尚未修（需要再驗或要設計決定）
- **生命書信「回憶」鈕**（`life/cocos/LifeLettersPage.ts:247-250`、`life/LifeProtoScene.ts:2578-2600`）：回應回來時 `this.close()` 會再呼叫 host.onClose，把 `this.letters` 清成 null，可能誤清掉回應前又重開的新頁。把握：中。未寫測試。
- **裝備圖 tag 借用**（`components/character-ds3/Ds3NodeLookup.ts:52`）：每換一個不同路徑就以 tag `CharacterDs3` 借一次，全專案沒有 `releaseByTag('CharacterDs3')`。影響有限（次數以裝備圖種類數為上限），但確實只借不還。修法會動到圖的引用計數，需要設計決定。把握：中。
- **城池收益總表**（`city-tribute/CityTributePage.ts:79-93、276-279`）：同鍵再開時拿到舊 handle，但仍另建 body，可能疊兩層；升級確認框同鍵重開時第二次的 settle 不被註冊。把握：低-中，觸發路徑未確認。
- **統兵評價**（`components/CommandRatingPanel.ts:137-189`）：彈窗開著時再 open，新舊 parts 不互相銷毀。全屏遮罩下不易觸發。把握：低。

## 已讀、未見明確錯誤
- 外交：DiplomacyPage、DiplomacyModel、RivalDiplomacyController。
- 監獄：PrisonCellController、PrisonActionButtons、PrisonerDisposalController。
- 提親與婚配：MarriageProposalPopupController、MarriageProposalLayout、MarriageProposalReflow、LifeMarriagePage（換背景舊節點影響低）。
- 書信：OpeningLetterPage（有防重）、Year2LetterDesk、AmiLetterBag／Model／Gate／Deferred（GeneralArtView 有 onDestroy 歸還）、LifeLettersPage 的圖快取（destroyPage 有 decRef）。
- 裝備倉庫：WarehousePage／Layout／Flow／PanelController、GearSlotPickController、GearPickPopupView。
- 城池升級卡的計算部分：CityTributeTableModel（純函式）。

## 沒查到
- **神匠鋪**：目錄與程式字樣都找不到獨立畫面，只有「打鐵」活動（life/cocos/LifeVenueFigureLayer.ts:351、life/LifeShopScene.ts:47），未讀。
- 未讀：kit/UxPage、UxConfirm、WarehouseModel、EventModalView 全檔、GeneralArt.ts 全檔、IntelShopPopups（`_askAround` 的 busy 旗標）、LobbyScene 的 `_mountPreviewScreenHost`、`_windows.hold`。
- PrisonerEpiphanyAsk 的 promise 若不回應，會卡住 PrisonerDisposalController 的 `_asking`，未驗證。
- 共用圖集相關：只記錄，未下結論。學府四類依規定跳過。

## 子代理
- lite-reader 4 次（2 次派工、2 次追問要求交回；第一輪兩位都碰 25 輪上限，沒有交回報告，之後追問才交出。結論已逐條打開程式核實）。
- lite-writer 0 次。其他 0 次。
