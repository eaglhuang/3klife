# 武將名冊／武將詳情／虎符列表：搜尋、篩選、排序、最愛缺口盤點（1228）

## 一、盤點結果（逐行讀碼確認，不以檔名判斷）

| 畫面 | 文字搜尋 | 篩選 | 排序 | 最愛標記 | 證據（檔案:行） |
|---|---|---|---|---|---|
| 武將名冊 `GeneralListComposite.ts` | 無 | 有，但只由呼叫端傳入 `filterMode`（all／player／enemy），畫面上沒有切換鈕 | 有，點欄頭切換升降冪，缺值排最後 | 無 | 篩選：`GeneralListComposite.ts:276`（`show` 參數）、`:1574-1584`（`_sortedList` 依 faction 過濾）；排序：`:642-672`（`_bindSortHandlers`）、`:1588`，排序函式在 `ui/core/GeneralListSort.ts` 的 `sortGenerals` |
| 武將詳情 `GeneralDetailComposite.ts`（581 行）＋ `character-ds3/`、`general-detail/` | 無 | 無 | 無 | 無 | 全目錄搜尋 search／filter／sort／EditBox／favourite／收藏／最愛，無 UI 相關結果。`.filter` / `.sort` 出現處（如 `CharacterDs3AptitudeChild.ts:357`）都是內部資料整理，不是畫面控制項 |
| 虎符總覽 `TigerTallyComposite.ts`（1274 行） | 無 | 無 | 無 | 無 | 全檔搜尋同上關鍵字，只有 `StarsLabel`、`filter` 作資料處理等無關結果。本檔依規定不可修改 |
| 虎符卡列表元件 `kit/UiTallyList.ts`（142 行） | 無 | 元件本身有「篩選籤」機制（`:55-72` 畫籤、`:90` 判斷是否顯示列），但實際呼叫端不傳 `filters` | 無 | 無 | 挑選虎符彈窗 `general-detail/TallySlotPanel.ts:192-202` 未傳 `filters`，所以畫面上沒有任何籤。`dev/UiKitShowcase.ts` 只有示範 |

補充說明：
- 「虎符圖鑑」除了上表的虎符列表，`scenes/lobby/LobbyCodexPanels.ts` 也有虎符相關面板，本次只看了它如何組資料，未逐行盤點其列表互動，列為未驗證。
- 名冊的「武將列表」只有排序是玩家可操作的；篩選需要改呼叫端，玩家端沒有入口。

## 二、選定的功能：挑選虎符清單加「全部／可裝上」篩選籤

理由：
- 成本最低。`UiTallyList` 已支援篩選籤（kit 按鈕，`mountUiButton`），只要在 `TallySlotPanel` 組 `filters` 並處理 `filter` 事件。不需要新的輸入框元件。
- 不需要持久化。篩選只存在本次開窗內，不新增存檔欄位，不改 `SAVE_VERSION`。
- 玩家可見價值：虎符多時，要在一堆「他人身上」的卡中找可裝的，目前得全部滑過。
- 排除的選項：
  - 名冊文字搜尋：需要輸入框，kit 內未找到可用的輸入元件（`grep EditBox` 無結果），成本高於本次。
  - 最愛標記：需要存檔欄位（例如武將 id 清單），違反本次限制，需裁示後再做。

### 改動檔案
- 新增 `assets/scripts/ui/general-detail/TallyPickFilter.ts`：純資料函式與 `TALLY_PICK_FILTER_ENABLED = false` 開關。
- 修改 `assets/scripts/ui/general-detail/TallySlotPanel.ts`：`_openPicker` 開關關閉時走原本程式；開啟時走新的 `_mountFilteredPicker`。唯一被改掉的既有行是 `import type { TallyCardView }`，改為同時匯入 `TallyCardListView`。
- 新增 `tests/TallyPickFilter.test.ts`（6 項）。
- 新增 `i18n-requests/1228-c-tally-pick-filter.json`（4 個鍵：`ui.tally.slot.pick_filter_all`、`pick_filter_free`、`pick_free_none`、`pick_free_how`，皆附繁中後備字）。

### 未改動
- 存檔、`SAVE_VERSION`、價格、戰鬥規則、`BattleButtonStyle`、`TigerTallyComposite`、`TallyPhoneFace`、`TallyCardStyle`、`Academy*`、主翻譯檔、`RuleVersion.ts`、任何 `.meta`。

## 三、驗證

- `timeout 280 bash ../run.sh TallyPickFilter.test`：6 項全過。
- `timeout 280 bash ../run.sh I18nMissingKeys.test UiSelfDrawGuard.test`：8 項全過。
- `npx tsc -p tsconfig.test.json --noEmit`：無輸出。
- `node tools_node/i18n-requests-check.js`：通過（OK，10229 筆），本次新檔沒有警告。
- 額外以暫時設定檔對 `TallySlotPanel.ts` 與 `TallyPickFilter.ts` 做型別檢查：無本次改動相關錯誤。唯一的 4 筆錯誤在 `CocosScrollVirtualizer.ts`，本次未改該檔，未與改動前基準比對。

## 四、未驗證事項

- 開關開啟後的實際畫面未在 Cocos 執行環境驗證：籤的排版、按鈕選中樣式、空狀態文字的換行與寬度都未看過。
- 「開關關閉時行為與舊版完全相同」只靠讀 diff 確認，沒有跑 UI 層測試（TallySlotPanel 依賴 cc，測試環境沒有覆蓋）。
- 挑選清單的選中卡、確認窗、裝卸流程沒有改動，但未實際點擊驗證。
- 英文、日文翻譯未提交；本次只提交繁中後備字。
- 最愛標記若要做，需要存檔欄位裁示，本次未做。

## 五、待裁示

- 若要做武將名冊的最愛標記，需要在存檔新增一個欄位（例如武將 id 清單，預設空陣列）。是否同意、欄位名稱與是否提升 `SAVE_VERSION`，請裁示。
- 若要做名冊文字搜尋，需先確認 kit 是否有可用的輸入框元件，否則要新增一個元件。
