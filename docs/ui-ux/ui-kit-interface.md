<!-- doc_id: doc_other_4292 -->
# 共用 UI 元件統一接口（草稿 v0.1，待 UIUX專家審）

- 狀態：**草稿，未通過前任何組不可接用**。任務卡 PROG-2-12785。
- 日期：2026-12-25。盤點基底：`b3552201bf`（`test/stack-1225-f` 加 `fix/result-e-1225` 的 `374cea592a`）。
- 標準依據：[ui-ux-standard.md](ui-ux-standard.md)。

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

## 4. 接口草案（第一批）

純型別檔，不 import `cc`，可單元測試。預定位置 `assets/scripts/ui/kit/UiKitTypes.ts`。

```ts
/** 沿用 PremiumText；literal 只給玩家取的名字這類不翻譯的字 */
export type UiText = { key: string; zhTW: string; args?: string[] } | { literal: string };

/** 每個元件掛上後都拿到同一種把手；轉向與換語系由元件自己重排 */
export interface UiHandle<V> {
    update(view: V): void;      // 整份換掉，不做局部修改
    destroy(): void;            // 可重複呼叫；銷毀後不再發事件
}

// ── 按鈕 ──
export type UiButtonRole = 'primary' | 'secondary' | 'tertiary';
export type UiButtonState =
    | { kind: 'normal' }
    | { kind: 'disabled'; reason?: UiText }
    | { kind: 'locked'; reason: UiText }     // 鎖定一定要說怎麼解鎖
    | { kind: 'busy' };                      // 等待中，擋連點
export interface UiButtonView {
    id: string;                              // 事件帶回來的名字
    role: UiButtonRole;
    text?: UiText;
    icon?: string;                           // 圖的代號，不是路徑
    state?: UiButtonState;                   // 不給＝normal
    tone?: 'normal' | 'danger';
    badge?: { kind: 'dot' } | { kind: 'count'; value: number };
    price?: { currency: string; amount: number; affordable: boolean };
    selected?: boolean;
    longPress?: boolean;
    a11yText?: UiText;                       // 只有圖示時必填
}
export type UiButtonEvent =
    | { type: 'press'; id: string }
    | { type: 'longPress'; id: string }
    | { type: 'blocked'; id: string; state: 'disabled' | 'locked' };  // 按到停用鈕，給畫面提示原因

// ── 彈窗外框 ──
export interface UiPopupView {
    key: string;                             // 同鍵只開一個
    size: 'small' | 'medium' | 'full';
    title: UiText;
    buttons?: UiButtonView[];                // 最多 3 顆；primary 最多 1 顆
    close: { corner: boolean; mask: boolean }; // 角落關閉鈕、點遮罩關閉
    back?: boolean;                          // 左下返回，full 預設有
    scroll?: boolean;
    help?: UiText;                           // 有值才出現問號
}
export interface UiPopupHandle extends UiHandle<UiPopupView> {
    /** 畫面把自己的內容掛在這裡；大小已扣角花與內距 */
    readonly content: unknown;               // cc 版收窄為 Node
    contentSize(): { width: number; height: number };
}
export type UiPopupEvent =
    | { type: 'close'; by: 'corner' | 'mask' | 'back' }
    | { type: 'relayout'; width: number; height: number }  // 轉向後，內容請重排
    | UiButtonEvent;

// ── 二次確認框 ──
export interface UiConfirmView {
    key: string;
    title: UiText;
    body: UiText;
    confirm: UiText;
    cancel?: UiText;                         // 不給＝只有一顆知道了
    tone?: 'normal' | 'danger';              // danger 時預設鈕是取消
}
export type UiConfirmResult = 'confirm' | 'cancel' | 'dismissed'; // dismissed＝畫面被關掉
// 用法：const r = await confirm(parent, view)；只會回一次

// ── 提示條 ──
export interface UiToastView {
    key?: string;                            // 可用 hide(key) 提早收
    text: UiText;
    tone?: 'info' | 'success' | 'warning';
    level?: 'normal' | 'important';
    seconds?: number;                        // 不給＝依字數算
    keepIfCovered?: boolean;                 // 被橫幅壓下仍補播
}

// ── 空狀態、載入中 ──
export interface UiEmptyView {
    icon?: string;
    text: UiText;
    howTo: UiText;                           // 標準 19：必須說怎麼取得
    go?: UiButtonView;                       // 前往鈕；真的沒有去處才省略
}
export interface UiLoadingView {
    scope: 'inline' | 'screen';
    text?: UiText;
    progress?: number;                       // 0～1；不給＝轉圈
    delayMs?: number;                        // 預設 1000，標準 20
}

// ── 領獎（包 RewardScreen，現有資料型別原樣傳入）──
export interface UiRewardPort<Notice> {
    show(notice: Notice): Promise<void>;     // 收完才結束，可排隊
    readonly busy: boolean;
}
```

元件自己保證、各組不必處理：可按範圍 44 css px 以上、字級下限、長英文先換行再縮字、按下與停用外觀、安全區、角花內距、轉向後重綁事件、連點只算一次。

### 共用常數（提案值，待專家定）

| 名稱 | 值 | 依據 |
|---|---|---|
| 可按範圍下限 | 44 css px | 標準 4 |
| 內文／按鈕字／小標籤下限 | 16／14／12 css px | 標準 5 |
| 安全區上／下 | 47／34 css px，裝置回報較大時取較大 | 標準 6 |
| 彈窗角花避讓 | 20 css px | DetailSubWindow 現值：角花伸入 19 css px |
| 返回鍵 | 左下角，安全區內 | 標準 3 |

## 5. 底下先墊什麼

| 接口 | 先墊 | 缺的先怎麼補 |
|---|---|---|
| 按鈕 | PremiumButton | 鎖定＝停用外觀加原因；紅點疊一個小節點 |
| 彈窗外框 | DetailSubWindow 的版面函式＋MaterialPlate `panel` | 按鈕列用共用按鈕 |
| 確認框 | 新彈窗外框＋ConfirmOnce | 舊 `showConfirmModal` 保留，4 處改接後再移除 |
| 提示條 | 現有的 `SHOW_TOAST` 事件 | 語氣先對應到現有顏色 |
| 空狀態、載入中 | 新做，只用文字與共用按鈕 | 圖示等專家給 |
| 領獎 | RewardScreen | 無 |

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
- 已知漏網：用變數包住事件名、由輔助函式代畫、prefab 內建的按鈕抓不到；B2 誤判最多，建議先只警告。

## 7. 要請專家決定

1. 第三級按鈕外觀：建議用無底、有細框的文字鈕。目前材質裡沒有對應圖。
2. 停用鈕被按時要不要提示原因：建議要，所以接口有 `blocked`。
3. 危險動作（刪除、放棄）主鈕用什麼色：標準裡還沒寫。
4. `zhTW` 備援要不要保留：建議保留，翻譯入庫前玩家才不會看到鍵名。它是備援原文，仍須送 `i18n-requests/`。
5. 第 4 節常數是否照提案值。

## 8. 核對範圍

- 查了最近 60 條遠端分支，12/24 以後沒有別組改到第 5 節要用的元件檔；尚未推送的改動看不到。
- 戰場組、模擬市民、技能玩法組、大地圖組正在改的檔案只讀不動。
- 標「未確認」的是還沒逐檔讀過，第二批開工前補齊。
