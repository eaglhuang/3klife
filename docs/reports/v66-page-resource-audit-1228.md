# v66 頁面資源審計（1228）

範圍：情報頁、糧倉、諸侯來訪清單頁、名冊篩選、結拜堂、俘虜頁、好感鎖鏈、盟友來書、年終典禮。
工作樹：`/tmp/claude-0/s/978218524137/scratchpad/VL`（HEAD `3afd2d32f3`）。未 commit、未 push、未讀 origin／mailbox、未使用 send_message。

## 結論摘要

- 確認一處真實違規：諸侯來訪面板的飄字（`LordInteractionPanel.showFloatLines`）每次都新建節點，沒有走共用的 `PageNodePool`。違反「飄字走共用物件池」硬規則。**本次未修改程式碼**，原因見「未完成項目」。
- 年終典禮的武將頭像借圖經 `AvatarBorrows`，節點銷毀時會歸還（`AvatarBorrows.ts:22-33` 的 `NODE_DESTROYED` 掛鉤），沒有洩漏。
- 其餘頁面在檢查到的檔案內，沒有發現圖片載入未釋放、或特效／飄字未池化的問題。
- 「情報頁」「糧倉」「名冊篩選」在本基底沒有對應的專屬頁面檔案（見頁面對照）。
- `npx tsc -p tsconfig.test.json --noEmit` rc=0（未改程式碼，僅驗證基底狀態）。

## 頁面對照（名稱為口語，以下為依檔名與字串找到的最接近檔案）

| 審計名稱 | 本基底對應 | 狀態 |
|---|---|---|
| 情報頁 | 無專屬 UI 檔。`core/systems/IntelService.ts` 等為資料服務，`情報` 只出現在標籤字串 | not in base（無專屬頁面） |
| 糧倉 | 無專屬 UI 檔。糧草相關為 `core/economy/*Grain*` 等資料與數值 | not in base（無專屬頁面） |
| 諸侯來訪清單頁 | `ui/components/LordInteractionHost.ts`、`ui/components/LordInteractionPanel.ts` | 有 |
| 名冊篩選 | 未找到篩選 chip 元件 | not in base（未做完整掃描，僅依檔名與字串判定） |
| 結拜堂 | `ui/life/cocos/BondCeremonyView.ts`（結拜儀式） | 有 |
| 俘虜頁 | `ui/core/PrisonCellPanel.ts`、`ui/core/PrisonerPopupController.ts`，大廳開窗見 `ui/scenes/LobbyScene.ts` | 有（字串「俘虜頁」只在註解中出現） |
| 好感鎖鏈 | `ui/core/SpiritTallyChain.ts`（資料綁定模型，非頁面） | 對應不確定 |
| 盟友來書 | `ui/coreux/AmiLetterBag.ts`（最接近）；字串「盟友來書」全基底無命中 | 對應不確定 |
| 年終典禮 | `ui/components/YearEndCeremonyPanel.ts`、`ui/coreux/YearEndPages.ts`、`ui/coreux/YearEndLayout.ts` | 有 |

`docs/patches` 目錄在本基底不存在，僅參照 `docs/agent-briefs/tasks/PROG/PROG-2-12475.md`。

## 各頁審計表

圖片載入與釋放、節點建立與池化、飄字與特效。Draw call 為粗估（方法：每個可見 Graphics、Label、Sprite 計 1，加上同時可見的頭像與彩帶數量，不含引擎合批）。

| 頁面 | 開啟／關閉時載入的圖（file:line） | 關閉是否釋放 | 節點／特效是否池化 | ASTC／meta | Draw call 粗估 |
|---|---|---|---|---|---|
| 諸侯來訪清單 | 面板本體無 `load`；頭像走 `AvatarFrame` 元件（未逐行追蹤） | 宿主 `onDestroy` 會 `_unsubscribe`、`_visits.settle()`、`_lines.releaseAll()`（`LordInteractionHost.ts:167-173`） | **違規**：飄字每行 `uiNode(this.node, 'float_N')` 新建，`LordInteractionPanel.ts:133-144`，動畫結束才 destroy；未走 `PageNodePool` | 未檢查（未找到本頁圖片資產路徑） | 約 10–20 |
| 結拜堂 | `BondCeremonyView.ts:149` `res.load(focus.path,'sprite')`，範圍 `scope('BondCeremony')` 於 `:55` | 是：`onDestroy` 呼叫 `res.dispose()`（`:96-98`）；載入晚回來時範圍已關會回 null | 儀式用 `newUiNode` 建 Graphics（`:153,184,193`），屬頁面層節點，不在重複飄字路徑上；未確認是否每次重播重建 | 未檢查 | 約 10–15 |
| 俘虜頁 | 未找到圖片載入呼叫 | 不適用 | 未找到特效或飄字；`PrisonCellPanel.ts` 以按鈕與列表組成 | 未檢查 | 約 10 |
| 盟友來書 | 未找到 `load`／`loadAny`；`AmiLetterBag.ts:116` 有 `Face` 節點，圖來源未追蹤 | `page.node` 的 `NODE_DESTROYED` 回呼（`:164`） | 頁面層節點，未見重複建立 | 未檢查 | 約 5–10 |
| 好感鎖鏈 | 未找到圖片載入與節點建立 | 不適用 | 不適用 | 不適用 | 約 0–5 |
| 年終典禮（面板） | 大頭像 `borrowGeneralAvatar` 經 `borrowInto`，`YearEndCeremonyPanel.ts:504`；頭像 slot 以 `ensureCrowdSlot` 快取（`:517-523`） | 節點銷毀時經 `AvatarBorrows` 歸還（`AvatarBorrows.ts:22-33`）；面板隱藏但未銷毀時仍持有（限於典禮期間） | 彩帶已用 `CeremonyRibbonPool`（上限 `CEREMONY_RIBBON_COUNT = 20`，`core/systems/CeremonyHype.ts:50`） | 未檢查 | 約 40–60（20 彩帶加頭像與文字） |
| 年終典禮（三頁） | 未找到圖片載入呼叫（`YearEndPages.ts` 與 `YearEndLayout.ts`） | 關閉時 `page.hide()` 後 `page.node.destroy()`（`YearEndPages.ts:39-40`） | 頁面層節點，播一次即丟，不屬池化範圍 | 未檢查 | 約 10–20 |

## 違規與修復狀態

1. **諸侯來訪飄字未池化**（`ui/components/LordInteractionPanel.ts:133-144`）。
   - 影響：每次選項後每行飄字都新建節點與 Graphics、Label。
   - 修復方向：在面板加 `PageNodePool`（factory 建 UITransform 節點）；`showFloatLines` 改為 `acquire`，動畫結束呼叫 `release`，`onDestroy` 呼叫 `clear()`；重用時先 `getComponent`／`getChildByName` 取回既有 Graphics 與 Label，避免重複 addComponent。
   - **狀態：未修改**。原因：超出 30 分鐘時限；且測試用的 cc stub（`tests/register-cc-test-stub.js`，`DummyNode`）不會把 `node.parent = x` 登記到 `children`，開關 20 次的節點數測試必須在測試內大量 patch，無法忠實驗證。建議下一輪以獨立 patch 處理。

2. **年終典禮頭像借圖**：經檢查為無洩漏（`AvatarBorrows` 的 `WeakMap` 加 `NODE_DESTROYED` 掛鉤）。不修改。

3. 其餘頁面：未發現圖片洩漏或非池化特效。

## 硬規則檢查

- 全部圖片 ASTC／meta：未檢查。本次找不到各頁面的圖片資產路徑，無法對應 `.meta`。未建立或修改任何 `.meta`。
- 無必要透明：未檢查（同上）。
- 特效與飄字走共用池：諸侯來訪飄字違規（見上）；年終彩帶已池化。
- 資源管理器監控與釋放：結拜堂走 `services().resource.scope`，已在 `onDestroy` dispose；年終頭像經 `AvatarBorrows`。
- draw call 不超過 200：各頁粗估皆低於 200（最高約 60，年終典禮）。這是估計值，未實際量測。

## 未驗證事項

- 沒有實機引擎，所有節點數、draw call 與載入行為皆為靜態讀碼推論。
- 「諸侯來訪」「俘虜頁」「盟友來書」「好感鎖鏈」與頁面的對應為依檔名與字串推斷，請產品確認。
- 未逐一追蹤 `AvatarFrame`、`AmiLetterBag` 圖來源與 `newUiNode` 的重播路徑。
- 未建立任何測試；本次只跑了 tsc。沒有跑 `timeout 280 bash ../run.sh <Name>.test`，因為沒有程式碼變更。
- 未做全套測試。


## 後續處理

諸侯來訪飄字已改走 `PageNodePool`（補丁 `lord-float-pool-1231x.patch`，含飄 20 次測試）。上文「未修改程式碼」以此為準更新。
