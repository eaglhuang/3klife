<!-- doc_id: doc_other_4292 -->
# 共用 UI 元件統一接口（v0.2）

- 狀態：接口已由 UIUX專家審過（2026-12-25），第一批已用現有材質墊底。**外觀還沒有直橫實拍，也還沒有展示頁**。任務卡 PROG-2-12785。
- 日期：2026-12-25。盤點基底：`b3552201bf`（`test/stack-1225-f` 加 `fix/result-e-1225` 的 `374cea592a`）。
- 標準依據：[ui-ux-standard.md](ui-ux-standard.md)。
- 另外兩個元件：[虎符卡](ui-tally-card-interface.md)、[可下滑據點](ui-scene-hub-interface.md)。

## 1. 原則

1. 輸入是純資料，輸出是事件。元件不讀 `services().session`、不改遊戲資料、不知道自己在哪個畫面。
2. 各組只傳「要什麼」（主鈕、危險、鎖定），不傳「長怎樣」（顏色、貼圖、圓角）。材質由畫面的 `setMaterialScope` 決定。
3. 先用現有元件墊底，之後換內部；接口不變，各組不用改碼。
4. 文字傳翻譯鍵，沿用現有 `PremiumText`（鍵、zhTW 備援、參數），不另訂格式。

## 2. 盤點

「引用」是 import 該檔的檔數。「自畫份數」是關鍵字掃描後的**上限**，含合理用法，不等於都要換。

| 元件 | 現有共用版 | 引用 | 自畫份數 | 建議留 |
|---|---|---|---|---|
| 按鈕 | PremiumButton（5）、MaterialPlate（11，替現有節點套皮）、BattleButtonStyle（6）、UxPage 內建按鈕 | 見左 | 76 檔（可點＋文字＋圓角底；母數 165） | PremiumButton 當本體，MaterialPlate 當材質層 |
| 彈窗外框 | DetailSubWindow（2）、UxPage（39，全螢幕頁）、MissionScreenBase（10，任務頁） | 見左 | 45 檔自掛 BlockInputEvents（含上列共用版） | 視窗留 DetailSubWindow 的量高與套材質；全螢幕頁留 UxPage |
| 二次確認框 | ConfirmModal（2 檔、4 個呼叫處） | 2 | 已讀到 3 份：SaveRecoveryNotice、GachaTenPortraitFx `openTenConfirm`、SaveRestartDialogs（開發用） | ConfirmModal |
| 提示條 | ToastMessage（大廳）、ToastMessageComposite（戰場）、ToastQueue（兩版共用） | 2／6／6 | 未發現另外自畫的 | 兩個畫面版都留，前面加同一個接口 |
| 空狀態 | 無畫面元件；AcademyEmptyGuardView、marketSellEmptyView 是資料模型 | 2／未確認 | 21 檔有空狀態字樣（未逐一核對） | 新做薄元件 |
| 載入中 | 無。MingjingLoadingPage 旗標關閉、0 呼叫 | 0 | 未確認 | 新做薄元件 |
| 領獎 | RewardScreen | 4 | 未確認 | RewardScreen（已定） |
| 頭像框（二） | AvatarFrame＋AvatarFrameModel | 5 | 已讀到 1 份：DailyReportAvatarView | AvatarFrame |
| 分頁（二） | 無畫面元件；BagModel、MentorCardTabs 是資料模型 | — | BagFlow 等，未全數確認 | PremiumButton 的 tab 樣式 |
| 列表列（二） | CocosScrollVirtualizer（7，只管捲動） | 7 | 未確認 | 捲動留它，列本身新做 |
| 數字跳動（二） | 只有純函式 `lightCountUp` | 2 | 已讀到 3 份：RewardScreen、AcademyFestivalLayout、AcademyMobileLessonScene | 函式留，外包薄元件 |
| 貨幣列（二） | WalletHud（生活圈）、GachaScreenExtras（抽卡） | 各約 1 | 2 份並存，大廳資源列另有一份 | WalletHud |

**先接 UxPage 最划算**：39 個檔的畫面已是「資料進、動作名出」，按鈕全由 `UxPainter._button` 一處畫。該處改走共用按鈕，這些頁面就一起換皮。它牽動面大，列為換正式版時的獨立一步，先拍前後對照。

現有版本要補的洞：

- ConfirmModal：純色底、不套材質；按鈕高 56 設計單位，直拿約 19 css px，不到 44；字用 SHRINK，長英文會縮得很小；傳的是字串不是翻譯鍵；轉向後不重排。
- PremiumButton：沒有鎖定、紅點、載入中；傳字串曾整顆沒字（專家提供）。
- DetailSubWindow：寬固定 560，沒有按鈕列，也沒有返回鍵位置。

## 3. 需求統計

母數：按鈕 165 檔、彈窗 45 檔。同為關鍵字上限，用來決定「接口要不要有這一欄」，不當精確次數。

| 按鈕需求 | 檔數 | 進接口 | | 彈窗需求 | 檔數 | 進接口 |
|---|---|---|---|---|---|---|
| 縮字／長字 | 82 | 內建 | | 標題 | 34 | 是 |
| 圖示 | 55 | 是 | | 關閉 | 31 | 是 |
| 按下視覺 | 55 | 內建 | | 轉向重排 | 27 | 內建 |
| 紅點／角標 | 37 | 是 | | 進場動畫 | 13 | 內建 |
| 停用 | 21 | 是 | | 返回 | 10 | 是 |
| 價格 | 19 | 是 | | 取消 | 9 | 是 |
| 選中 | 18 | 是 | | 捲動 | 7 | 是 |
| 鎖定 | 13 | 是 | | 安全區 | 7 | 內建 |
| 冷卻倒數 | 8 | 否，呼叫端更新文字 | | 確定 | 6 | 是 |
| 長按 | 7 | 是 | | 分頁 | 4 | 否，放進內容區 |
| 停用原因 | 5 | 是 | | | | |

提示條：`SHOW_TOAST` 有 28 檔在發。常用內文與秒數，少數用等級、鍵、顏色、不丟棄。顏色不進接口，改用語氣。
確認框 4 處都只用標題、內文、1～2 顆鈕、主鈕標記；沒有一處需要點遮罩關閉。

## 4. 接口與用法（第一批）

型別以 [UiKitTypes.ts](../../assets/scripts/ui/kit/UiKitTypes.ts) 為準，本文不重抄。元件都在 `assets/scripts/ui/kit/`。

| 要做的事 | 呼叫 | 回傳 |
|---|---|---|
| 按鈕 | `mountUiButton(parent, view, onEvent)`，再 `place(x, y, 寬, 高)` | 把手 |
| 彈窗 | `mountUiPopup(parent, view, onEvent)`，內容掛在 `content` | 把手 |
| 二次確認 | `await uiConfirm(parent, view)` | `confirm`／`cancel`／`dismissed` |
| 提示條 | `showUiToast(view)`、`hideUiToast(key)` | 無 |
| 空狀態 | `mountUiEmpty(parent, view, onEvent)` | 把手 |
| 載入中 | `mountUiLoading(parent, view, onEvent)` | 把手 |
| 領獎 | `uiRewardPort(rewardScreen).show(notice)` | 收完才結束 |

把手都有 `update(整份新資料)` 與 `destroy()`；父節點被銷毀時會自己收乾淨。

```ts
const button = mountUiButton(panel, {
    id: 'lobby.sortie',
    role: 'primary',
    text: { key: 'ui.lobby.sortie', zhTW: '出征' },
    state: unlocked ? { kind: 'normal' } : { kind: 'locked', reason: { key: 'ui.lobby.sortie_locked', zhTW: '主城三級開放' } },
}, (event) => {
    if (event.type === 'blocked' && event.reason) showUiToast({ text: event.reason });
    if (event.type === 'press') openSortie();
});
button.place(0, -200, 480);
```

### 規則

1. **按鈕代號**是全遊戲穩定代號「畫面.鈕名」，小寫開頭英數，可多層（`lobby.more.prison`）。引導紅框靠它找鈕，定了就不改名。節點名是 `UiButton:代號`。
2. **三級按鈕**：主＝材質主鈕；次＝材質次鈕；第三級＝細金框加淡釉面（材質 `plate`）。都跟著材質範圍走，不用無底裸字。
3. **按到不能按的鈕**會發 `blocked`，`why` 是 `disabled`／`locked`／`unaffordable`。畫面必須提示原因，買不起時由畫面決定提示或帶去取得。等待中（`busy`）不發事件。
4. **危險色**深棗紅只有確認框的危險確認鈕能用，`UiButtonView` 沒有這一欄。危險時確認在左、取消在右且是主鈕。
5. **排隊與互斥**：同時只開一層確認框，其餘排隊；確認框開著時，新彈窗等它關；領獎排最後，等所有彈窗與確認框都關。同鍵的彈窗或確認框只開一個。只管走這套接口開的視窗，舊視窗不在排隊內。
6. **彈窗關閉**只發 `close` 事件，要不要關由畫面呼叫 `destroy()`。轉向後會發 `relayout`，內容照新大小重排。
7. **載入中**超過 1 秒才出現；失敗立刻出現，帶原因與重試鈕，按了發該鈕的事件。
8. **文字**的 `zhTW` 是備援原文，保留；翻譯鍵照送 `i18n-requests/`。

元件自己保證、各組不必處理：可按範圍 44 css px 以上、字級下限、長英文處理、按下與停用外觀、安全區、角花內距、轉向與換語系重排。

與 v0.1 不同：按鈕拿掉 `tone`（危險色收進確認框）；彈窗拿掉 `scroll`（內容自己捲）；`price` 改帶名稱與圖示代號；圖示代號先用任務圖示那 17 個。

9. **三種材質分開**（使用者 2026-12-26 選定「淡雅白」）：
   - **按鈕**：`MaterialPlate` 的 `main`（藍釉主鈕）、`sub`、`square`。可以按的才用。
   - **資訊板** `info`：只給看的，半透明淡底加細金線，不像按鈕。
   - **對話氣泡** `bubble`：約 83% 不透明，`tail` 給左側尖角。人物說話直接用 `mountUiSpeech`（頭像、名字、氣泡一組；不給 `name` 就是公告，改畫傳令圖示、不顯示名字）。
   - 一整排共用一塊底：`PlateRow.attach(列節點, { kind })`，排在上面的按鈕用 `bare`（平時沒有底，按下才變色）。大廳底列和資源列就是這樣做。
   - 金鈦寶藍畫面用同一組名字，會自動換成深藍底金線。顏色只在 `MaterialPlateLogic.materialBoardSkin` 一處改。共用提示條的底板還沒換。

10. **展示頁**：網址帶 `?uiKit=頁名` 進大廳就會打開，頁名有 `button`、`popup`、`confirm`、`status`、`tally`、`slot`、`list`、`few`（只有一顆籤）、`hub`；加 `&uiKitMaterial=titan` 看金鈦寶藍。

### 共用常數（已定）

| 名稱 | 值 | 依據 |
|---|---|---|
| 可按範圍下限 | 44 css px | 標準 4 |
| 內文／按鈕字／小標籤下限 | 16／14／12 css px | 標準 5 |
| 直拿安全區上／下 | 47／34 css px，裝置回報較大時取較大 | 標準 6 |
| 橫拿安全區左右／下 | 47／21 css px，同上；只套手機 | 專家 2026-12-25 |
| 彈窗角花避讓 | 20 css px | DetailSubWindow 現值：角花伸入 19 css px |
| 返回鍵 | 左下角，安全區內 | 標準 3 |

## 5. 底下先墊什麼

| 接口 | 現在墊的 | 還沒做 |
|---|---|---|
| 按鈕 | MaterialPlate 套材質，鎖頭、等待點、紅點用畫筆畫 | 正式鎖頭與紅點圖 |
| 彈窗外框 | MaterialPlate `panel` 加自己的排版函式 | 進場動畫 |
| 確認框 | 上面兩個組成 | 舊 `showConfirmModal` 的 4 處改接 |
| 提示條 | 現有 `SHOW_TOAST` 事件，語氣對應顏色 | 無 |
| 空狀態、載入中 | 文字加共用按鈕 | 專用圖示 |
| 領獎 | RewardScreen 外面加排隊 | 現有呼叫處改接 |

按鈕沒有照 v0.1 墊 PremiumButton：它傳字串曾整顆沒字，又缺鎖定與紅點，直接用材質層較少繞路。

UxPage 內部改走共用按鈕前，要先交直橫前後對照圖給專家看過再換。

## 6. 「自己畫底／自己建按鈕」偵測規則

範圍：`assets/scripts/ui/`、`assets/scripts/battle/views/`，不含 `ui/dev/`。先去掉註解再比對。基準是 2026-12-25 的 1150 檔。

| 代號 | 算違規的寫法 | 現有檔數 |
|---|---|---|
| B1 | 同檔有 `.roundRect(` 與 `.fill()` | 104 |
| B2 | 同檔有 `.rect(` 與 `.fill()` | 65 |
| B3 | `addComponent(SolidBackground)` 或 `addComponent(RoundedRectBackground)` | 19 |
| K1 | `addComponent(Button)` | 40 |
| K2 | 自己 `.on(` `TOUCH_END` 或 `CLICK` | 169 |
| P1 | `addComponent(BlockInputEvents)` | 42 |
| C1 | `.string =` 直接接中文字串 | 6 |

- 自畫底（B1～B3 聯集）153 檔，自建按鈕（K1、K2 聯集）172 檔，**兩者都有的 96 檔優先換**。
- 允許名單：共用元件本身，以及血條、進度條、地圖、拖曳、特效這類不是按鈕底的用法；每筆要寫理由。
- 執行方式：每檔每代號記現況基準，只擋**新增**，數字只能變少。做法同 `check-api-bypass`。
- 已知漏網：用變數包住事件名、由輔助函式代畫、prefab 內建的按鈕抓不到；B2 誤判最多，**先只警告不擋**。
- 規則已由專家採用。腳本是 `tools_node/check-ui-selfdraw.js`，基準在 `ui-selfdraw-baseline.json`；**還沒掛進提交閘門**，要等各組正在改的分支併回後再掛，免得誤擋。

## 7. 專家裁定（2026-12-25）

| 問題 | 裁定 |
|---|---|
| 第三級按鈕外觀 | 細金框加淡釉面，跟著材質範圍 |
| 停用鈕被按 | 要提示原因 |
| 危險色 | 深棗紅，只用在確認框的危險確認鈕，預設鈕仍是取消 |
| `zhTW` 備援 | 保留，照送翻譯 |
| 共用常數 | 照提案，補橫拿安全區 |

## 8. 核對範圍

- 查了最近 60 條遠端分支，12/24 以後沒有別組改到第 5 節要用的元件檔；尚未推送的改動看不到。
- 戰場組、模擬市民、技能玩法組、大地圖組正在改的檔案只讀不動。
- 標「未確認」的是還沒逐檔讀過，第二批開工前補齊。
