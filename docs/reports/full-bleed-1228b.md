# 橫拿改「背景鋪滿、只有按鈕與文字避開」：方案與影響清單（1228b）

底：`cloud/stack-1228-b` 68ae334a6。只有盤點與方案，**沒改任何程式**。沒在瀏覽器或實機看過。

## 一、建議方案

只改**左右**；上下（含直拿）完全照舊。

1. `style.css`：`#GameDiv` 的 `left: 0; width: 100%`（top、height 不變）。
2. `style.css`：`--safe-left: var(--sai-left)`、`--safe-right: var(--sai-right)`（`--safe-top/bottom` 維持 0，避免扣兩次）。引擎用 `--safe-*` 組 `sys.getSafeAreaRect()`。
3. `responsive-frame.js`：給引擎的寬不再扣 `insets.left/right`。`readSafeInsets`、`--sai-*` 不動（C 正在加 `--sai-left/right`，本案要排在 C 之後）。
4. 要跟著改的測試：`tests/WebSafeArea.test.ts`（現在鎖住 `--safe-* = 0`、GameDiv 左右內縮、寬要扣掉）、`tests/web-shell.test.cjs`。

**共用的統一內縮層＝引擎安全區**。已經讀它的畫面自動避開，不用逐頁改：
- `UxPage` → `uxFrame`／`uxPhoneFrame` 的 `safe` 框（coreux 版面）
- `UiKitNodes` 的安全區
- 直接呼叫 `computeSafeInsets` 的：大事記年報、血脈樹、武將列表、今日三事、存檔提示、戰場手機框、大招演出、直式彈窗、結算卡、出巡、大地圖頂列（只讀右與上，左側要補）

**上線順序**：`--safe-*` 目前是 0，先修各頁的避開不會改變現在的畫面。所以：①逐批修下面的頁 → ②最後一次翻外框（3 個檔的小補丁，出問題可單獨退掉）。

**要先驗證的一點**：引擎在 iOS 橫拿回報的安全區是否等於 `--safe-left/right`。翻外框前要在實機或模擬器印一次 `sys.getSafeAreaRect()`。

## 二、影響清單

### A. 版面函式頁（有量）
方法：跑全套測試時，把版面函式用橫拿 844×390、左右各 47px 安全區重排一次，找超出安全框的字與鈕（超出量換成 CSS px）。量到 59 個版面檔，**9 個超出，全部是學府**：

| 版面 | 超出的例子 | 最多約 px |
|---|---|---|
| AcademyEnrollWideLayout | 返回、學院、模式、確認鈕 | 39 |
| AcademyGradLayout／AcademyGradWideLayout | 返回、關閉、翻頁鈕 | 39 |
| AcademyEventPageLayout | 選項 B、確認鈕、提示字 | 34 |
| AcademySessionLayout | 選單列、關閉鈕 | 34 |
| AcademyProgressReviewLayout | 確認鈕、說明字 | 34 |
| AcademyFinalAllocLayout | 說明字、確定分配鈕 | 26 |
| AcademyFestivalLayout | 好感字樣 | 22 |
| AcademyReplaceLayout | 上一頁、下一頁鈕 | 21 |

其餘 50 個版面檔（背包、倉庫、商店、設定、信箱、戰役等）沒有超出。限制：只涵蓋測試有呼叫到的資料與狀態；沒被測試呼叫的版面函式沒量到。

### B. JSON 版面面板（`CompositePanel`）
204 份版面中 146 份有 `safeAreaConstrained`。注意它**不是**讀安全區，而是把畫面放進置中的 1920×1080 框；寬手機橫拿時框外左右各約 90px 以上，按鈕自然避開瀏海。但**這些頁的背景如果也在框內，左右會露出底色**（現在就有窄條，鋪滿後變寬），要逐頁實拍、把背景節點移到框外鋪滿。
另外 58 份沒有設（大廳、抽卡、虎符、戰場 HUD、血脈、武將詳情、Toast、戰報、部署等），貼邊元件可能進瀏海，需逐頁實拍。

### C. 手刻面板（只看原始碼，**未實拍確認**）
確定是貼畫面邊擺按鈕、又沒讀安全區的：
- 大街按鈕：`StreetQHeadProto`（返回、左移等，距邊 14 設計單位≈5px）、`LifeStreetEntry`（右側 0.02）
- 戰場跳過鈕 `DuelSkipButton`
- 道場頁 `LineagePagesView`（離開、返回、下一頁貼右緣 12）

靠邊或滿版、要實拍判斷的：大廳（`LobbyScene`、`LobbyHallScreenBinder`，C 在改版，請併進 C 的新版面）、`BattleResourceBar`、戰場 HUD 其他元件、`TigerTallyComposite`、`MissionScreenBase`、`ToastMessage`（滿版條）、`DeployComposite`、`BattleLogComposite`。

### D. 網頁覆蓋層（HTML）
- `SceneLoadProgress` 縮小版寫死 `left:8px` → 改 `calc(8px + var(--sai-left))`。
- 啟動進度、60 秒面板、20 秒詢問條：置中或滿版，不受影響。

## 三、直拿與狀態列模糊帶
直拿的左右安全區是 0，本案不影響直拿任何畫面。iOS 26 模糊帶那 50px 是**上方**內縮，維持現狀。若之後也想讓背景鋪到狀態列下面，建議另開一件：上方不能用引擎安全區一次解決（模糊帶上的內容會糊），要各頁頂列一起改。

橫拿底部的橫條（約 21px）目前建議照舊保留黑邊；要一起鋪滿可以比照左右辦理，但底部按鈕多，影響面會大很多。

## 四、大廳樣本
這次沒做：大廳版面 C 正在大改，先做樣本會撞。建議拿「背包」或「設定」當樣本（版面函式頁、量過沒超出），翻外框後直接實拍看背景與按鈕。

## 五、工作量（粗估）
外框與兩支測試很小；主要成本在實拍 B、C 兩類與學府 8 組版面。學府版面屬別人的範圍（含不可改的幾支），要指派給學府組。

## 要你裁的
1. 同意「只鋪左右、用引擎安全區當共用內縮層、外框最後翻」嗎？
2. 底部黑邊要不要一起鋪？
3. 樣本改用背包或設定可以嗎？
