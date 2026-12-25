# 大廳「自動跳出的窗」盤點

基準：分支 `test/stack-1226-a`，HEAD `3ea7ef942`。只讀碼與跑少量純邏輯模組，**沒有啟動 Cocos，沒有任何畫面現象被重現**。

路徑縮寫：`LS` = `assets/scripts/ui/scenes/LobbyScene.ts`；其他省略 `assets/scripts/` 前綴。

## 0. 結論先講

- 共列出 **37 種**不需玩家點按就會開的窗（含開場與登入畫面）。
- 「花 500 黃金學這招」開在俘虜頁後面：**讀碼可以解釋**，層序規則也用純邏輯模組跑過（第 5 節）。但讀碼看，它需要特定時機（背景面板還在掛載、或小卡開著時有其他東西被抬到最上層），實機是哪一個觸發點造成的，沒有確認。
- 換季／換年互相蓋住：主因有兩個。一是換季佇列只排了 4 種（任務回報、季報、小報、諸侯），其餘在結算當下或 `afterNews` 一口氣開出（`LS:8545-8563`）。二是「抬彈窗」名單不完整，名單內的窗會被抬到名單外的窗上面。

## 1. 共用的疊放規則

大廳的窗幾乎都是同一個節點的子節點。`assets/scenes/LobbyScene.scene` 裡 `LobbyScene` 元件掛在 `Canvas` 上，所以 `this.node` 與程式裡找的 Canvas 是同一個。順序只看 sibling index。

| 代號 | 機制 | 位置 |
|---|---|---|
| F | `_bringNodeToFront`：放到最上層（提示條再壓上去），接著呼叫抬彈窗 | `LS:10324-10338` |
| R | `_raisePopupsAboveHall`：名單內任一彈窗上面有「啟用中的名單外節點」，就把名單內啟用中的彈窗整批抬到最上層（彼此保持原順序） | `LS:6233-6241`、`ui/scenes/LobbyPopupLayer.ts:36-45`。每次掛新宿主也會呼叫（`LS:9033`） |
| L | 名單 `LOBBY_POPUP_HOST_ORDER`（13 個） | `ui/scenes/LobbyPopupLayer.ts:6-21` |
| G | `TopmostPopupGuard`：**每幀**把自己拉到最上層。只有三國季報、季報面板（名單另含舊節點名 `DailyReportHost`） | `ui/components/TopmostPopupGuard.ts:11`、`ui/core/TopmostPopupPolicy.ts:8-12` |
| P | 領獎畫面每 0.2 秒把自己拉到最上層（跟 G 同時在時，多數幀是 G 在上） | `ui/core/RewardScreen.ts:188-189` |
| T | 直接 `setSiblingIndex` 到最上層 | 各元件 |
| A | 只靠 `addChild` 順序（開啟時不抬） | — |

既有排隊／讓位：

| 代號 | 內容 | 位置 |
|---|---|---|
| Q1 | 換季佇列 `SeasonPopupQueue`。型別定義了 9 種，實際只 enqueue 4 種 | `core/systems/SeasonPopupQueue.ts:17-26,142-149`、`LS:8593-8627` |
| Q2 | `LobbyEventModals`：內政成果、領獎、季節事件一次一個 | `ui/scenes/lobby/LobbyEventModals.ts:57-98`、`core/systems/EventModalCoordinator.ts` |
| Q3 | UIManager dialog queue。**上表的窗都不走它**（季報是 PopUp 層，不排隊） | `core/managers/UIManager.ts:500-531`、`core/config/UIConfig.ts:213` |
| Y1 | 戰後靜默閘（日報、來信、紅顏展示、日常季報） | `core/systems/PostBattleQuietGate.ts`、`LS:1292-1302` |
| Y2 | `_marriageHeld`：換季中或俘虜頁開著時不開求親 | `LS:7797-7799,7523` |
| Y3 | 紅顏來信讓位 `_tickOverlayRules` | `LS:6731-6746` |
| Y4 | 日報遇到決定型彈窗改收信箱 | `ui/scenes/lobby/LobbyCoreUxWire.ts:43-49` |
| Y5 | 諸侯面板遇到特定彈窗先藏起來 | `ui/core/LordInteractionGate.ts:7-16` |
| Y6 | 孩子小事 `canOpen`：有面板就待開 | `LS:4620-4627` |

## 2. 清單

「await」欄寫的是：誰要等這個窗關掉才往下走。`—` 表示沒有。

### 2-1 開場（新局）

| # | 名稱 | 開啟處 | 觸發 | 疊放 | await | 排隊／讓位 |
|--|--|--|--|--|--|--|
|1|開場演出|`LS:5447-5453`|開場階段|F|開場狀態機|開場階段本身|
|2|開場信|`ui/core/LobbyOpeningPanels.ts:170-178`|信未讀|F|`_afterLetter` 下一步|開場階段|
|3|名將登場|`LS:5505-5506`|開場階段|F|開場狀態機|同上|
|4|宿命轉蛋（含「宿命降臨」幕）|`LobbyOpeningPanels.ts:270-285`、`LS:5294-5295`|開場階段|F|確定後續跑|同上|
|5|少年名將三選一|`LS:4101-4111`|宿命池確定後|F|`_pickStarterYouth` 的 Promise|`_keepOpeningOnTop` `LS:5228`|
|6|新手教學|`LobbyOpeningPanels.ts:134-143`|教學未完，大廳多處刷新|F|—|開場時保持在上層|

### 2-2 進大廳／登入

| # | 名稱 | 開啟處 | 觸發 | 疊放 | await | 排隊／讓位 |
|--|--|--|--|--|--|--|
|7|領獎畫面（登入、補給、靈玉、補簽、季末收入、晉升）|`LS:1550-1570`、`RewardScreen.ts:175-190`|入帳事件|P|Q1 開跑前等 Q2 清空（`LS:8625-8627`）|Q2|
|8|紅顏展示|`LS:5170-5183`|首勝後第一次回大廳|F，L|俘虜／女兒／求親等它關（`LS:1216`、`5187-5194`）|Y1|
|9|三國日報（`DailyDispatchPage`）|`LS:1297`、`3845-3855`|當天首登|A（UxPage，不在 L）|—|Y1、Y4、全頁時延後|
|10|紅顏來信|`LS:1302`、`ui/scenes/lobby/LobbyWishOfferPanels.ts:145-150`|有待發禮包；讀檔／戰後事件|F，L|—|Y1、Y3|
|11|俘虜處置|`LS:1218`、`7811-7821`|有待處置俘虜|F，L|季報佇列之外的換年等它（`LS:8473-8474`、`7803-7809`）|Y2、Y4|
|12|女兒擇路|`LS:1217`、`7461-7476`|進大廳；`DaughterComingOfAge`（換年結算中）|F，L|—|**無**（俘虜頁開著也照開）|
|13|名門求親|`LS:1219`、`7518-7532`|進大廳；`MarriageProposal`；`afterNews`|F，L|—|Y2|
|14|出巡盲盒補領|`LS:2455-2463`、`ui/outing/OutingFlow.ts:122`|上次沒領|A|—|無|
|15|樂趣小劇場|`LS:1224`、`ui/fun/FunStageView.ts:207-209`|招募／勝仗等，延遲播|T|導演自己|有面板就延後|
|16|存檔讀取逾時|`LS:1522-1531`|讀檔逾時|確認窗|`_loadPlayerSave` `LS:1545`|單獨出現|
|17|存檔救回／接回（登入畫面）|`ui/scenes/LoginScene.ts:145-146`|讀檔結果|T|—|不在大廳|

|37|學府補結業（風華祭補演→結業結算）|`LS:2319`、`ui/core/AcademyFlowController.ts:2055-2061,1977-1987`、`LS:2396-2413`|舊存檔已結業未結算；學府流程掛載好時（進大廳後背景掛載）|結算窗 F|`_settleAcademyGraduation`|無（少見情況；沒有追各頁的層序）|

### 2-3 換季／換年

| # | 名稱 | 開啟處 | 觸發 | 疊放 | await | 排隊／讓位 |
|--|--|--|--|--|--|--|
|18|內政成果|`LS:7086`→`6546`、`ui/components/DomesticOutcomeView.ts:74`|`SeasonAdvanced`|T|Q1 開跑前等 Q2|Q2、Y5|
|19|任務回報疊|`LS:8597-8601`、`ui/components/HallMissionReportStack.ts:163`|換季有回報|T|**Q1**；快進 `LS:8288`|Q1|
|20|季報面板|`LS:8567-8591`|每季|UIManager PopUp＋**G**|**Q1**（等 `onRequestClose`）|Q1、全頁時延後|
|21|季末小報|`LS:8347`、`ui/components/SeasonNewsPopup.ts:118-139`|每季|T，L|**Q1**|Q1|
|22|諸侯來訪|`LS:8606`、`ui/components/LordInteractionHost.ts`|有世界季報|T，L|**Q1**（180 秒逾時，`ui/core/LordVisitPending.ts:10`）|Q1、Y5|
|23|三國季報／市井奇遇|`lobby/LobbySeasonPopups.ts:127-143`|換季（`LS:8553`、`8292`）、當天首登|F＋**G**，L|—|首兩季進信箱、Y1|
|24|季節性格事件|`lobby/LobbySeasonPopups.ts:82-85`|換季、讀檔|F|Q2 本身（沒答就一直不清空）|Q2|
|25|血統里程碑|`LS:1998-2001`|換季（`LS:8556`）、讀檔|F|—|**無**|
|26|因子回饋|`LS:2011-2016`|`SeasonAdvanced`，及冠|**A**|—|**無**|
|27|吃醋|`LS:4781-4820`|`afterNews`（`LS:8560`）|F|—|典禮開了就跳過|
|28|孩子成長小事|`LS:4642-4672`|換年、讀檔|F|—|Y6|
|29|年報|`LS:7987-7988`、`ui/core/YearReportController.ts:32-33`|`YearEnded`（結算中）|F|—|**無**|
|30|年終典禮|`LS:8558`、`8296`、`8477`、`lobby/LobbySeasonPanels.ts:232-283`|換年有待播年份|F|—|排在季報後；沒有跟 #13、#23～25 互斥|
|31|年終回顧／怪怪獎頁|`lobby/LobbySeasonPanels.ts:271`、`ui/coreux/YearEndPages.ts:23-43`|典禮播完|F|—|蓋在典禮上|

### 2-4 其他事件

| # | 名稱 | 開啟處 | 觸發 | 疊放 | await | 排隊／讓位 |
|--|--|--|--|--|--|--|
|32|**頓悟小卡**|`LS:7601-7605`、`ui/coreux/EpiphanyCardPage.ts:22-28`|放走俘虜且可頓悟|F（開啟**前**），不在 L|**`confirm()`**（`ui/core/PrisonerDisposalController.ts:138`、`ui/core/PrisonerEpiphanyAsk.ts:21`）|**無**|
|33|晉升定格|`LS:1697`、`10655-10658`|`OfficerPromoted`|A|#34 等它|—|
|34|官職解鎖彈窗|`LS:1703`、`5644-5659`|定格與提示播完|F|—|**無**|
|35|奧義覺醒／升星過場|`LS:3099-3111`、`10364-10369`|血脈階段事件|UIManager PopUp|—|**無**|
|36|轉向提示|`LS:6762`|直屏遇到僅橫屏畫面|L|—|—|

## 3. 可能互相蓋住而卡住流程的組合（依嚴重度）

### S1 頓悟小卡 × 俘虜處置頁（會卡流程，可能誤處置）

**以下為讀碼推論；實機沒有重現。** 前提：放走、名冊活著的非教官卡武將 ≥10、黃金 ≥500 才會出小卡。

時序：
1. 俘虜頁按「確定」放走 → `confirm()` 等 `resolvePrisoner` → `await askEpiphany`。此時 `_phase` 仍是 `choose`。
2. `LS:7603-7605`：建卡 → `_bringNodeToFront(card)`（卡片**還沒啟用**）→ `ask()` 才啟用。
3. 俘虜頁在名單 L，小卡不在。兩條路都會讓俘虜頁跑到小卡上面：
   - **C（較可能）**：小卡開著、玩家在看的時候，背景面板掛好（`LS:9033` 呼叫 R），小卡此時是「名單外啟用節點」→ 俘虜頁被抬上來。排程器本來就挑玩家閒置時掛（`ui/core/LobbyMountScheduler.ts:174-175`）。只在背景掛載還沒跑完時會發生；之後要靠其他呼叫 F 的動作。
   - **B（條件窄）**：第 2 步當下俘虜頁上方已有啟用中的名單外節點。例如信箱入口 `BtnMindMailbox`（`ui/components/mind/MindRequestPanel.ts:102-103`，`addChild` 掛上）有信、且在俘虜頁打開後才掛、之後還沒有任何 F／R。下一個面板一掛好就會把俘虜頁抬到信箱上面，這個空窗很短。
   - B、C 都沒發生時，小卡在最上層，流程正常。
- 誰在上面：俘虜頁（有 `BlockInputEvents`）。
- 卡住的 await：`confirm()`；按鈕後續的 `_refreshPrisonerPopup` 也不會跑。
- 玩家看到：俘虜頁沒反應，像卡死。小卡在後面。
- 更糟：`act()` 沒有忙碌防護（`LS:7611-7620`）。再按一次「確定」時 `_prisonerPopupUsable` 判定俘虜頁可用（小卡在下面）。只有 1 名俘虜時沒效果；**有 2 名時，第二名會直接照上一次的「放走」被處置**（`_resolve` 退回清單第一筆，`PrisonerDisposalController.ts:341-348`）。
- 第二名若也抽到頓悟機會，`ask()` 會先把上一張卡回成「先不要」（`EpiphanyCardPage.ts:23`）再開新的一張。
- 可能的脫身方式（讀碼推測）：按返回（`btnDispBack`）關掉俘虜頁，小卡就露出來；但若此時求親待開，它會接著蓋上小卡（`_afterPrisonerClosed`，`LS:7802-7808`）。

### S2 求親／三國季報 被抬到季節事件、血統、典禮之上（換年最容易）

時序：`afterNews`（`LS:8545-8563`）同一個 tick 依序呼叫：求親 → 三國季報 → 季節事件（只是排進 Q2，下一個 microtask 才開）→ 血統 → 典禮。血統、典禮經 F，F 裡的 R 發現名單內的求親／季報被名單外節點蓋住，就把它們抬回去。之後季節事件才開，也經 F，R 又把求親／季報抬到它上面。
- 最後順序（下→上）：血統 < 典禮 < 季節事件 < 求親 < 三國季報。
- 卡住的：季節事件占著 Q2，沒回答前 Q2 不清空，下一輪 Q1 要等 `whenIdle()`；典禮開著時 `TOAST_SUPPRESS` 打開（`LobbySeasonPanels.ts:281`），但典禮其實看不到。
- 玩家看到：季報、求親先出現，關掉後底下冒出事件、典禮、血統。多半能一路關完，不是死鎖，但順序亂、像沒完沒了。季報有未抉擇奇遇時關不掉，要先選。
- 備註：`mayRaiseAboveCeremony` 只擋信箱那一個呼叫點（`LS:1821`），擋不住這條路。

### S3 結算當下就開的窗，被後面的窗蓋住

年報（#29）、女兒擇路（#12）、因子回饋（#26）在 `advanceSeason()` 發事件時就開了（`core/managers/GameSession.ts:9214,9234,9237`），早於 Q1。之後領獎、任務回報、季報（G）、小報依序蓋上去。
- 「年度總結、三國季報、聯姻、事件窗疊在一起」就是 S2 加 S3。
- 沒有 await 依賴它們，不會卡流程；但佇列走完後它們才一個個露出來。
- 例外：女兒擇路在名單 L，佇列進行中只要有任何 F／掛宿主，R 就會把它抬回任務回報／季末小報之上。
- 因子回饋只靠掛載順序，回大廳時大堂被抬到最上層後，它可能整個藏在大堂後面卻仍是啟用狀態，使 `isLobbyPanelOpen` 一直為真、孩子小事與首年目標條不出現。這點只是推測。

### S4 當天首登的三國季報蓋住俘虜頁／求親／女兒擇路

非戰後進大廳：季報在 `LS:1214` 補開，俘虜等在 `LS:1217-1219` 後開，但季報有 G，下一幀又回到最上層。關掉季報即可，不卡流程。

### S5 諸侯來訪讓 Q1 等很久

面板顯示後若被 Y5 名單內的窗擋住（例如季節事件），Q1 停在 `showPending()`，最多 180 秒。Y5 名單沒有求親、女兒、俘虜、年報，反向也可能蓋住它們。

### S6 「略過全部」鈕可能被季報蓋住（順帶發現）

鈕只在開窗後拉一次（`LS:8583`），季報的 G 之後每幀搶回最上層（`ui/components/SeasonReportComposite.ts:74`）。未驗證。

### 對照隊長的觀察

| 觀察 | 讀碼能否解釋 |
|---|---|
| 換季約 6 個窗 | 能。常見為 #7、#18、#19、#20、#21、#23、#24，依條件增減 |
| 換年至少 13 個 | 能。再加 #12、#13、#25、#26、#29、#30、#31（多頁）、#22、#27、#28。實際個數要看存檔條件 |
| 頓悟小卡在俘虜頁後面（2/2） | 能（S1）。B 或 C 哪一個、是否每次必中，讀碼無法斷定。兩條都不發生時，小卡會正常在上層 |
| 求親、年度總結、季報、事件窗疊一起 | 能（S2、S3） |

## 4. 建議做法（只建議，未實作）

### 第 0 步：止血（約 20～30 行）

| 檔案 | 改什麼 |
|---|---|
|`ui/scenes/LobbyPopupLayer.ts:6-21`|名單加入 `EpiphanyCardPage`、`SeasonEventHost`、`LineageMilestoneHost`、`YearEndCeremonyHost`、`YearEndPages`、`YearReportHost`、`JealousyPopupHost`、`ChildGrowthPopupHost`、`FactorFeedbackHost`、`RankUnlockPopupHost`|
|`LS:7601-7605`|先 `const p = card.ask(offer)`，**再** `_bringNodeToFront`，回傳 `p`。只加名單不夠：R 保持的是目前順序，不是名單順序|
|`LS:2011-2016`|開啟成功後呼叫 `_bringNodeToFront`|
|`ui/core/PrisonerDisposalController.ts:130`|`confirm()` 加忙碌旗標，`finally` 解除，擋重複按|

- 風險低。現有 `tests/LobbyPopupLayer.test.ts` 可能要跟著更新。
- 解決 S1 的層序。S2 只是讓層序回到開啟順序（季節事件仍在典禮上面，三國季報因 G 仍在最上），要真正排好得靠第 1 步。不會減少同時開的數量。

### 第 1 步：換季窗全部進 `SeasonPopupQueue`（約 120～180 行）

沿用現有佇列與讓位，不另造系統。

1. `SeasonPopupQueue.ts`：新增 `year-report`、`daughter`、`factor-feedback`、`marriage`、`chronicle`；順序建議：任務回報 → 年報 → 季報 → 小報 → 諸侯 → 俘虜後的決定類（女兒、求親）→ 三國季報 → 事件 → 血統 → 因子 → 典禮 → 吃醋 → 孩子。這些都設成不可略過。
2. `LS` 加一個小工具：`_whenHostClosed(node)`，節點 inactive 或銷毀時 resolve（寫法參考 `UIManager._watchEntryNode`，`core/managers/UIManager.ts:635-646`）。
3. 呼叫點：

| 呼叫點 | 改法 |
|---|---|
|`LS:7988` 年報、`LS:7461-7464` 女兒、`LS:2011-2016` 因子、`LS:7518` 求親|`_advancingSeason` 為真時只記待開，不直接開（事件在佇列建立前就發出，`LS:8524` 與 `8593`）|
|`LS:8545-8563` `afterNews`|改成 enqueue＋`runStep`，一步 await 一個；`open()` 回 false 就直接過|
|季節事件步驟|`syncSeasonEventPopup` 後 `await _eventModals.whenIdle()`|
|典禮步驟|要等典禮**和**回顧頁都收掉（回顧頁是 destroy）|
|`LS:8289-8296` 快進|走同一條|
|俘虜頁開著|`drain` 開頭先等它關（沿用 `_prisonerShowing`）|

- 風險：某個窗的關閉路徑沒有把節點設 inactive，佇列就停住；要逐窗確認。需要玩家選擇的窗不要加逾時。`_seasonFlowPending`、`_marriageHeld` 依賴佇列是否為 null，佇列變長後求親會被自己擋住，`marriage` 步驟要繞過 `_marriageHeld`。
- 可測：`tests/SeasonPopupQueue.test.ts` 加順序案例；把「哪些步驟要排」抽成純函式（擴充 `planSeasonFrontPopups`）單測；用第 5 節方式模擬層序。實機要跑：一般季、換年、換年含求親與女兒、俘虜頁開著時換年、快進。

### 第 2 步（之後再做）

進大廳的 #7～#15 用同一個佇列類別排，保留 `PostBattleQuietGate` 的過濾結果。

## 5. 讀碼判斷與實際驗證

**實際跑過的**（Node 22.24，`--experimental-transform-types`，腳本放在 repo 外，未改任何程式）：

| 跑了什麼 | 結果 |
|---|---|
|匯入 `LobbyPopupLayer.ts`、`NodeBringToFront.ts`，用假節點照 `LS:6233-6241`、`10324-10338` 的步驟模擬（模擬步驟是手抄的，不是執行 `LobbyScene`）|只有小卡：小卡在上。俘虜頁上方有名單外節點：俘虜頁在上。小卡開著時又掛新宿主：俘虜頁在上|
|同上，名單加小卡且啟用後再 F|上述兩種情況合併時，小卡仍在最上|
|覆核時改跑：`LobbyPopupLayer`＋`EventModalCoordinator`，依序呼叫求親、三國季報、排季節事件、血統、典禮（假節點、手抄 F）|血統 < 典禮 < 季節事件 < 求親 < 三國季報（沒模擬 G）。原先把季節事件當同步開啟，順序有誤，已改正|
|同上，名單補上後三個|順序等於開啟順序|
|匯入 `PrisonerDisposalController.ts`，假 session，`askEpiphany` 永不回應，連呼叫兩次 `confirm()`|1 名俘虜：只處置 1 次。2 名：`p0:release, p1:release`|
|`SeasonPopupQueue`＋`planSeasonFrontPopups`|只排 `mission-stack > season-report > season-news > lord-visit`|

**其餘全部是讀碼判斷**：觸發條件、各窗實際是否出現、G／P 的逐幀行為、`addChild` 造成的初始層序、玩家看到的畫面。沒有跑 repo 的測試。

## 6. 掃描方法與可能漏掉的範圍

方法：
- `LS` 全檔搜 `active = true`、`.open(`／`.show(`／`.ask(`、`addChild`／`setSiblingIndex`、`event.on(`、`schedule`、`*IfPending`、`tryOpen`。
- 讀 `ui/scenes/lobby/` 的季節窗、事件窗、季末面板相關段落，及第 2 節列出的控制器與元件。
- 以 `FullscreenPageGate.ts` 的 `LOBBY_PANEL_NODE_NAMES` 名單當線索（沒有逐一追完）。

可能漏掉：
- 由資料或字串動態決定的開啟（`uiId`、`host` 變數、`_runCityHubAction`、`_openDigestNote`）。
- `ui/life/`、`ui/coreux/`、`ui/outing/`、`ui/fun/` 內部自己排程開的子窗只抽查。
- `LobbyScene` 拆出的其他 `lobby/*.ts`、學府流程內的中斷事件窗沒有逐行讀。
- 刻意不列：大廳常駐小卡（首年目標條、今天三件事，不擋操作）、提示條（含重要提示的暗幕，它不擋點擊）、武將頭上的導流泡泡（`LobbyGuideQueue`，要點才開）、玩家按了才開的窗（重複抽卡分流、出戰模式、偵查、升星頁等）、戰場場景的窗、QA 參數才會開的畫面。
