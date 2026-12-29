# 彈窗／面板「已開著就直接返回」總表（卡關 #5470 同角度）

- 底：cloud/v66-r57，commit 17e50a1d1b69837603b3484789927bc5703b5293
- 方法：全 assets/scripts 逐檔 grep 守衛模式（isOpen、already、同名 getChildByName、早退），再對候選深讀。
- 級別：A＝會卡死流程；B＝看不到但不擋；C＝安全。**全部為讀碼判斷，未實機。**
- 覆蓋：r57 v2 修法（ConfirmModal 按鈕改掛 Panel 底下）只改結構與 import（v3 補丁對 :95–97 的同名節點檢查無改動），**不涵蓋**下列任何一條。

## A 級（會卡死流程）

本輪核對後：**讀碼未發現 A 級**。
- 季報佇列 pump 實際在 core/systems/SeasonPopupQueue.ts:178–215（AutoPopupRun）；step 定義在 ui/scenes/LobbyScene.ts:10600–10626。各 step 的 isOpen 與關閉路徑逐一核對（lordAttack、yearEnd、daughter／marriage／lineage／jealousy、childGrowth）皆能回到 false；yearEnd 的年報書關閉路徑走 onClose 清旗標（YearWrapBook.ts:22–26）。
- 唯一需加固處：childGrowth 的 isOpen 讀 node.active，無 isValid 防護（ChildGrowthPopupController.ts:128–129）。最小修法：`this._childGrowthPopup?.host?.node?.isValid === true && …isOpen`。目前無紅測試需求。
- 讀碼判斷，未實機。

## B 級（看不到但不擋；或需要特定順序才會發生）

| 名稱 | 檔:行 | 開啟條件 | 重複開處理 | 問題 | 最小修法 |
|---|---|---|---|---|---|
| mountUiPopup（同 key） | ui/kit/UiPopup.ts:96–103 | openPopups 同 key 已存在（含排隊中隱藏的） | 回傳舊 handle，不接新 onEvent、不更新 view | 先 mount K（被 confirm 排隊）、後 mount K：後者的回呼收不到 | 同 key 時替換 onEvent／view |
| uiConfirm（同 key） | ui/kit/UiPopup.ts:199–200 | confirms 同 key 有 pending | 回同一 Promise，第二方 view 被丟棄 | 兩處同 key、不同文案時第二方看不到自己的內容 | key 納入內容，或比對 view |
| showConfirmModal（同 key） | ui/components/ConfirmModal.ts:95–97 | 同名節點 isValid | 回既有節點不重建 | 同幀內 destroy 後的節點仍 isValid，可能回傳將銷毀的節點，按鈕失效一幀 | existing 也檢查銷毀旗標，否則重建 |
| SavePausedHint | ui/components/SavePausedHint.ts:78 | 固定 STALE_KEY 重用 | 沿用舊窗 | 只會看到舊內容 | 無需 |
| ChildGrowthPopup.open | ui/core/ChildGrowthPopupController.ts:145 | host 為空；`isOpen`（node.active）為真就 return | 直接返回，不重排佇列 | 內容可能過舊 | 開前重排 _queue |
| 招募頁 _openRecruitPage | ui/scenes（LobbyScene.ts:8425）| `_recruitPage?.isOpen` | 直接返回 | isOpen 實作未讀 | 同上（待確認） |
| 季報虎符總覽 openSortieTallyOverview | ui/scenes（LobbySortieSetup.ts:344） | 模組變數 tallyOverviewView?.isOpen | 直接返回 | isOpen 陳舊則開不回 | 關窗時把變數置 null（待確認） |
| 大街 openStreet | ui/life/cocos/LifeStreetEntry.ts:348 | opened 或同名 LAYER 節點存在 | 直接返回 | 見下方核對 | 見下方核對 |
| 找人鈕 _mountFindPersonButton | LobbyScene.ts:8814 | host 下已有 LifeFindButton | 回 null（不建） | 殘留鈕時新彈窗無找人鈕，不擋推進 | 先移除舊鈕 |
| battleResumePending 旗標殘留 | LobbyScene.ts:1633 設、:8095 清；_askBattleResume 的 _unfinishedGate() 丟例外時旗標留真 | _openWindowIds（約 :7840–7866）永久塞 'battleResume'，使 daughter／marriage／lineage／jealousy 的 isWaiting 永真，這些彈窗排隊不出 | 旗標在 gate 例外路徑復位 | B（待實機確認是否真的卡） |
| _unificationOpen 旗標 | LobbyScene.ts:7828–7830 | 只在 openUnification 的 onClose 清；其他關閉路徑未查 | 所有關閉路徑都清 | B（未查完） |
| LifeProtoScene tell（同 key） | ui/life/cocos/LifeProtoScene.ts:3345 | 固定 key 'life-sworn-note'，每次文案不同、無閘門 | 同畫面第二次 tell 拿到第一次結果，第二份文案不顯示 | B（只說明框，不擋推進；不是「按了別件」，故不升級） |
| BattleResumePrompt（ask／abandon／rejected／failed） | ui/core/BattleResumePrompt.ts:18–52 | 各用 uiConfirm，key 各不相同；waiting 用 mountUiPopup 回傳的 destroy | 關閉後可再開 | C（安全） |

### 大街 openStreet 核對（主 agent 親自讀碼）
- 關閉路徑（LifeStreetEntry.ts 約 :394–398 的 onClose 回呼）會 destroy 大街層並把 `opened = false`，正常路徑安全。
- catch 區（約 :428）會把 `opened = false` 並拆掉半成品層，安全。
- **唯一缺口**：:371 一帶 `if (!this.canvas.isValid) return;` 在 try 內直接 return，此時 `opened` 仍為 true 且 `node.active` 已在 :351 設為 false。但 canvas 失效代表大廳已銷毀，影響待確認；若入口元件仍存活，入口會隱藏且不再開。**讀碼判斷，未實機，列為 B 待確認**（原子代理把它列為「最高風險」，核對後降為 B）。

## C 級（安全）

| 名稱 | 檔:行 | 行為 |
|---|---|---|
| SeasonChronicle.open | ui/core/SeasonChroniclePopupController.ts:188–200 | isOpen 且同季直接 true，canOpen 假則 host 退場 |
| 季報包 _open | ui/scenes（LobbySeasonWrap.ts:117） | _page 非空直接返回；關窗 destroy 並置 null（112–113） |
| 原產地選擇 pick | LobbyScene.ts:6571 | _originPick?.isOpen；關閉 destroy 並置 null |
| 武將關係頁 openGeneralRelationPage | ui/life/cocos/LifeRelationPage.ts:28 | host 下已有即返回；關閉 destroy |
| 大街各頁（同名守衛） | ui/life/cocos/LifeProtoScene.ts 多處（2362…6499） | 同名節點直接返回；多數關閉會 destroy（6133、6293、6499 的關閉路徑未讀） |
| 大街入口同名層 | ui/life/cocos/LifeProtoEntry.ts:85,109,132 | 入口鈕，無擋推進 |
| 十歲歷練預覽 | LobbyScene.ts:5633 | 只影響預覽 |
| LobbyMoreButton.mount | ui/scenes/LobbyMoreButton.ts:35 | 先摘舊鈕再掛，安全 |
| 地點偶遇 openEncounter | ui/life/cocos/LifeProtoScene.ts:6508 | 重用 LifeEncounter；onClose 只 active=false，重開是否重新 show 未讀 |
| SeasonChronicle／QuickSortie／Kaimeng／Marriage／DaughterRoute／Prisoner open | ui/core/*.ts | 重建、重置或疊加，無卡死 |
| 同名 Body／頁節點略過 | ui/coreux/KeepsakeShelf.ts 等 | 不重建，無擋推進 |
| 元件節點重用 | PremiumKit、GeneralNameTag、SalaryArrearsBadge、Ds3SideActions 等 | 重用建造物，非彈窗 |
| UIScreenPreviewHost.mountSection | ui/components/UIScreenPreviewHost.ts:157 | 同名 root 回既有，內容不更新（只看到舊內容） |
| UiOverlayGate（附註） | ui/kit/UiKitLogic.ts:126–175 | 無去重，依 kind 排隊；若某 confirm 永不關，後續 popup 全部等待。**觀察，未推出具體步驟** |

## 未覆蓋／未完成
- 同 key 比對：uiConfirm 17 處已看（安全）；mountUiPopup 約 30 處只抽查；MountCards.ts:77 的 key 組成未確認（若同 key 不同內容即為升級候選）。
- ui/battle 彈窗細讀、OutingPanel、WorldReportOverlay、IdleProposalHost、EventModalCoordinator、OpeningOfferPopupController、LobbyOpeningPanels、FirstDefeatReinforcementOverlay、FactorInheritFeedbackPopupController 的 open 後段未細讀。
- LobbyScene 掛載層未確認。
- 讀碼判斷，未實機；不改程式，只交表與最小修法。
