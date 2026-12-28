# E14 出征編制：點名直選參謀官／副官（原型）

- 原型：`/tmp/claude-0/s/419026905173/scratchpad/out/e14-sortie-staff.html`（單檔，CSP `default-src 'none'`，不連網）
- 截圖：`/tmp/claude-0/s/419026905173/scratchpad/out/e14-shots/`（`p-` 390×844，`l-` 844×390，deviceScaleFactor 2）
- 依據：`wt-fs` @ `08d4fae62`（只讀）。以下路徑省略 `assets/scripts/`。

## 現有規則

名稱：遊戲裡沒有獨立的「副官」職位。兩格是「參謀官」（strategist）與「後勤官（副將）」（deputy），見 `assets/resources/i18n/zh-TW.json:2003`。原型把你說的「副官」對到後勤官，畫面寫「副官（後勤官）」。

現在怎麼指定：
- 點參謀官／後勤官欄位（`ui/scenes/lobby/LobbySortieSetup.ts:168`、`:423`）→ 底部一排可左右滑的頭像（`ui/components/SortieSheets.ts:109`），點頭像就指定，另有排序、清空、完成。**目前版本已經是點選，不是上一位／下一位切換**；這次原型改的是呈現方式（直式名單加原因）。
- 寫入：`ui/core/SortieSetupController.ts:419`（pick）→ `core/managers/GameSession.ts:9410`（setSortieSupport）。
- 兩格支援不進存檔（`GameSession.ts:9386` 註解）；每位主將可另存「編制預設」。

資格與限制：

| 規則 | 位置 |
|---|---|
| 主將不能兼任支援 | `ui/core/SortiePicker.ts:62`、`:83` |
| 選到另一格的人：兩人對調；本格原本是空的，就改調過來、另一格空出 | `ui/core/SortiePicker.ts:83` |
| 同一人不可兼兩職（ROLE_LOCK）、同名血統不可同場（SAME_BLOODLINE） | `core/systems/SortieDeploy.ts:437` |
| 未滿 15 歲不可出戰；已經出戰過的不收回；年齡不明的不擋 | `core/systems/BattleRoster.ts:155` |
| 學府未結業、精力低於 30、培育中、大廳任務中、被關押、退役教官、陣亡、占用（學府修業、教官指派、哺乳、待產） | `core/systems/BattleRoster.ts:178`、`GameSession.ts:11716` |
| 多個原因只顯示最容易解決的一項 | `core/systems/SortieBestLineup.ts:41` |
| 陣亡者不列在名單 | `core/systems/SortieBestLineup.ts:99` |
| 排序：現任第一、可選依推薦分、不可選最後 | `ui/core/SortiePicker.ts:62` |
| 劇情關特許可略過年齡與結業；兩格都空時自動補一位當後勤官 | `GameSession.ts:11643`、`:9430` |
| 參謀官：min(30, ⌊(智×0.7＋政×0.5)/10⌋) 計謀點上限 | `core/systems/SortieDeploy.ts:457` |
| 後勤官：軍糧 × min(0.18, 0.03＋統×0.001＋政×0.0006) | `core/systems/SortieDeploy.ts:471` |

## 原型做了什麼
- 點欄位 → 全頁名單，點一下名字列即指定並回到編制頁。
- 名單標出「目前擔任」「現任另一職（點了對調／改任）」「主將」；不可選的灰掉、寫原因與解法，點了只跳提示、不改編制。
- 返回（右上角固定，兩頁同一位置）、取消、Esc 都不改編制；清空在本格沒人時停用。
- 模擬介面 `SortieFormationActions.choose(role, uid)`：`role` 是 `'strategist'|'deputy'`，`uid=null` 為清空，回傳 `{ok, reason?}`。回傳格式與同步呼叫是我假設的，接正式版要對齊。
- 全部用佔位名（武將甲、乙…）與示範數值，軍糧以 1000 計。

## 測過什麼
兩種尺寸用 Playwright 觸控點過：兩頁的返回、取消、清空、兩個欄位、名單每一列（兩個職位各 17 列）、對調、改任、清空後再指定。沒有 console 錯誤、沒有對外請求、整頁沒有溢出。截圖看過。

## 沒測什麼
- 實機、Safari／iOS 安全區、超大字體、螢幕報讀器、開著名單時轉向。
- 沒接遊戲程式，也沒跑遊戲的測試；規則是照讀到的程式重寫的。
- 原型沒做：換主將、尚未選主將（現行版本會藏起兩格）、劇情關特許與自動補人、冬夜襲必戰名單、編制預設、一鍵最佳、頭像與招式提示、排序切換。
- 占用、大廳任務等狀態是直接寫在示範資料上，沒有模擬占用矩陣。

## 要裁決
1. **「副官」是不是就是「後勤官（副將）」？** 若是，畫面正式名稱用哪個；若是新職位，規則要另訂。
2. **另一職的現任者要不要灰掉？** 你的需求提到不能兼兩職；現行規則是可點、自動對調（不會兼職），原型照現行。
3. **同名武將**：原型直接灰掉並寫原因；現行名單可點，點了才在通知列拒絕（`SortieSetupController.ts:419`）。建議採灰掉。
4. **取代現有頭像列嗎？** 名單版沒有頭像、排序切換、長按看招式，要保留哪些？主將那格要不要也改成名單？
5. **劇情關清空**：兩格都清空時遊戲會自動補一位後勤官，畫面要不要說明？
