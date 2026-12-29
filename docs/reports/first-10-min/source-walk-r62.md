# 新玩家前十分鐘：原始碼走查（v66 底 cloud/v66-r62，4863f12e）

範圍：從標題畫面到第一次「推進一季」。只讀程式碼與 zh-TW 語言檔，**沒有實機驗證**。
「v66 是否已修」以 v66-r62 的程式碼為準；沒有對照 v65 的實際畫面，所以標「已修（讀碼）」的項目都還沒實機確認。
issue 編號只列在 cloud/E-proto `docs/reports/ui-audit-flow/issue-status.md` 裡找得到的。

## 最該先修的 5 點

1. **目標列「這一季的正事　第 n／9 步」計的是全年 9 項，不是本季。**
   字串 zh-TW.json:15923、`ui/core/Year1GoalsController.ts:137`；總數取 `table.goals.length`（全年 9 項，含次年入學），`core/systems/Year1ProgressHint.ts:32`。玩家會以為「這一季」有 9 步。仍在（讀碼）。未對應 issue。

2. **學手藝目標文案與完成條件不一致。**
   文案「到公會打工，或到鐵匠鋪按「免費練習」練一次」（`core/systems/FirstYearGoals.ts:92`，後備字）；完成條件是任何 `learn-skill`（`FirstYearGoals.ts:47`、`core/systems/Year1Goals.ts:324`），**客棧練習也算**。玩家照字做會去錯地方，或不知道在客棧練也算。與基準清單 6 相同，仍在。

3. **首戰戰前引導：勝利條件兩句互相矛盾，術語沒解釋。**
   「首戰教學戰：我軍佔盡優勢，放手去打」（zh-TW.json:2035）與「守住 10 回合就算贏！」（:447）同時出現，`LobbySortieSetup.ts:301`。戰前提示「綠格」「兵卡」（`core/systems/FirstBattleOperationGuide.ts:6–9`）；後面的「SP」「奧義」「格子倍數（÷ ×）」（`FirstBattleOperationGuide.ts:11、14`）都沒解釋。撤退要「退出→設定→撤退」兩層，⑤ 的編號重複（`FirstBattleOperationGuide.ts:10–15`）。
   相關 issue：5450（教學戰「一鍵最佳」只跳提示，**未修**）；5471（紅字「兵力約 2.0 倍」沒說該不該補兵，**未修**，見下方更正）。

4. **找人頁不指路。**
   「找人」「點一位，地圖上會指給你看」（`ui/life/LifeFindPage.ts:89–90`），但按「過去找人」「去這區看看」（`LifeFindPage.ts:209–210`）會直接關閉並換場，沒有任何指路。玩家在大街上找不到人。仍在（讀碼）。未對應 issue。

5. **開場地區／身分步沒寫要點哪裡，且名詞未解釋。**
   地區步只寫「第 1 步，共 2 步．選你的根據地」（`ui/coreux/OriginPickLayout.ts:92`），沒說點地圖州名（預設豫州）。身分步的「露餡風險 ●○○○○」「本地多」（`OriginPickLayout.ts:200、220`）沒有解釋。「重選」只在左上角。v66 是否已修：未查。

## 更正（A/B 報告的 issue 對照）
- **5471 不是「紅字兵力」**。issue-status 記的是「新玩家第一年直屏：換季框、偵查空白、軍勢 3000 vs 5000」，狀態「未修」（`issue-status.md:77`）。
- **5462 狀態是「部分修」**，不是「還沒人做」。第一點「開場五塊黑框」在 issue-status 裡寫著「草案不成立，先查 first-battle-guide 事件與 DefenseDeployGuide 橫幅的疊層來源」（`issue-status.md:152`）。
- **5451 狀態是「進行中」**，不是「疑似」。

## 逐步表

### 段落 A：標題 → 地區（豫州）→ 身分（士族子弟）→ 六位少年

| 步驟 | 玩家看到的字（zh-TW） | 要點哪裡 | 可能卡住或看不懂 | 檔:行（v66-r62） | v66 是否已修 |
|---|---|---|---|---|---|
| A1 標題 | 「開始遊戲」（ui.start_game），或點畫面任意處 | 按鈕或全畫面 | 無 | LoginScene.ts:189–194；TitleScreenBinder.ts:61–67；zh-TW.json:98 | 未查 |
| A2 序章信 | 「醒來」信，內文「頭好痛……這是哪裡？」起；按鈕「推開大門」 | 按鈕 | 內文超過 3 句 | LobbyScene.ts:4961（後備字）；zh-TW.json:1131 | 未查 |
| A3 故事四段 | 「天下大勢，分久必合…」等 p1–p4；右上「略過」 | 「略過」或等打字完 | 無 | zh-TW.json:745–749；LobbyScene.ts:6634–6660 | 未查 |
| A4 地區 | 「你是在哪裡醒來的？」「第 1 步，共 2 步．選你的根據地」 | 地圖點州名（預設豫州）；底部「就在豫州落腳」 | 沒說點地圖哪裡；「本地多」未解釋 | OriginPickLayout.ts:88–146、92；OriginRegionOpening.ts；OriginRegionPick.ts:34；zh-TW.json:13407–13412 | 未查 |
| A5 身分 | 「醒來時，你說你是誰？」「第 2 步，共 2 步．選一個身分」；預設士族子弟；「露餡風險 ●○○○○」；按鈕「就說是士族子弟」 | 12 格身分卡；下方大鈕 | 「露餡風險」「本地多」未解釋；「重選」在左上 | OriginPickLayout.ts:155–226、200、220；OriginPickPage.ts:60–62；zh-TW.json:13409–13419 | 未查 |
| A6 六位少年 | 「六位少年，今年跟著你」；按鈕「開始第一年」 | 大鈕，逐頁按 | 無 | LobbyScene.ts:6677–6700；zh-TW.json:721–722 | 未查 |

注意：A5 的確認彈窗「就說是X？／選了就不能改。」（zh-TW.json:13420–13424）**現碼不會出現**；出身步按「就說是…」直接定案（`OriginPickPage.ts:60–62`）。

### 段落 B：首戰（含戰前引導）

| 步驟 | 玩家看到的字（zh-TW） | 要點哪裡 | 可能卡住或看不懂 | 檔:行 | v66 是否已修 |
|---|---|---|---|---|---|
| B1 出征引導卡 | 「點下方「出征」，去敲響第一聲戰鼓。」；指示「▲ 下方「出征」」；按「知道了」 | 底部「出征」 | growth.text 的 zh-TW 值未查 | OnboardingFlowController.ts:46–51、:98；zh-TW.json:5498–5499、15968 | 未查 |
| B2 首戰編成 | 「首戰教學戰：我軍佔盡優勢，放手去打」；「守住 10 回合就算贏！」 | 編成視窗確認 | **兩句勝利條件不一致** | zh-TW.json:2035、447；LobbySortieSetup.ts:301 | 未查（5450 未修） |
| B3 戰前引導 | 直屏「① 從下方選張兵卡，拖上綠格！」；橫屏「① 從左側選張兵卡，拖上中路綠格！」 | 兵種卡→中路綠格 | 「綠格」「兵卡」未解釋 | FirstBattleOperationGuide.ts:6–9；zh-TW.json:10390、10394 | 未查（5448 部分修） |
| B4 其後步驟 | ②「按「結束回合」…」③「打倒敵人會集 SP…」④「勝負…」⑤「點上方「退出」…」⑥「格子倍數…」 | 「結束回合」「奧義」鈕；上方「退出」 | SP、奧義、格子倍數未解釋；撤退兩層；⑤ 編號重複 | FirstBattleOperationGuide.ts:10–15；zh-TW.json:600–605 | 未查 |
| B5 首戰結束 | 戰後結算 | 無 | 未查 | 未查 | 未查 |

### 段落 C：大廳引導（第一輪 → 第一次推進一季）

| 步驟 | 玩家看到的字（zh-TW） | 要點哪裡 | 可能卡住或看不懂 | 檔:行 | v66 是否已修 |
|---|---|---|---|---|---|
| C1 教學卡 | 「春夏先在街坊住下來。」＋「點「出去逛逛」進大街…」 | 大廳「出去逛逛」鈕 | 舊鍵寫「右下」，現碼已改無方位的字 | ui/core/FirstYearOnboardingCard.ts:16–18；舊鍵 zh-TW.json:12323 | **已修（讀碼）** |
| C2 每日補給 | 「收下」，提示「點畫面任何地方也能收下」 | 任意處 | 與教學卡連跳（上限 2 個彈窗） | zh-TW.json:5511–5514；ui/scenes/LobbyScene.ts:2162、_flushPendingSubsidy；core/systems/LobbyAutoPopupBudget.ts:11 | 已記錄（基準步驟 7），仍在 |
| C3 目標列 | 「這一季的正事　第 n／9 步」 | 大廳上方 | **計全年 9 項**（見最該先修第 1 點） | zh-TW.json:15923；ui/core/Year1GoalsController.ts:137；core/systems/Year1ProgressHint.ts:32 | 仍在（讀碼） |
| C4 學手藝目標 | 「到公會打工，或到鐵匠鋪按「免費練習」練一次」 | 公會／鐵匠鋪 | **文案與條件不一致**（客棧也算） | core/systems/FirstYearGoals.ts:92、:47；core/systems/Year1Goals.ts:324 | 已記錄（基準清單 6），仍在 |
| C5 前往同行 | 「一起上街去」「走，一起逛逛」；備註「交情 +10」 | 「前往」後的 meet 彈窗 | 後備字（runtime 無此鍵）；前往後接一組 meet 彈窗（連續彈窗），實機順序未查 | ui/coreux/FirstYearMeetPage.ts:38、55 | 未查 |
| C6 推進語 | 「推進季節」（zh-TW.json:12572）與程式「推進一季」（FirstYearGoals.ts:117）用語不一致 | 大廳「推進一季」 | 玩家看到的字與目標文字不一致 | zh-TW.json:12572；FirstYearGoals.ts:117 | 未查 |

### 段落 D：大街找人（→ 第一次回大廳）

| 步驟 | 玩家看到的字（zh-TW） | 要點哪裡 | 可能卡住或看不懂 | 檔:行 | v66 是否已修 |
|---|---|---|---|---|---|
| D1 找人 | 「找人」「點一位，地圖上會指給你看」；按鈕「過去找人」「去這區看看」 | 列表 | **點後直接關閉＋換場，沒有指路** | ui/life/LifeFindPage.ts:89–90、209–210 | 仍在（讀碼） |
| D2 首訪進度 | 「已找到 {0}/{1}」；「要找：{0}」；目標數 3 | 狀態列 | 計數只看點到本人，街上或店內皆可 | zh-TW.json:4469、4477；assets/resources/data/life-street-first-visit.json；ui/life/cocos/LifeProtoScene.ts:3143–3160；StreetFirstVisit.ts:147–155 | **已修（r61 起，讀碼）** |
| D3 布莊 | 進店；無說明字 | 布莊 | 桌面原為深棕（空白感）；進店仍無說明字 | ui/life/cocos/LifeVenueFigureLayer.ts:46（桌面改木色）；ui/life/LifeVenueCardLayout.ts:188–191、LifeProtoScene.ts:5193（信封避讓返回鈕） | 桌面色：**已修（讀碼）**；信封避讓：已修（讀碼，實機未驗）；進店說明：未查 |
| D4 陳伯餅攤 | 「陳伯餅攤」「吃胡麻餅」「回小院歇歇」 | 餅攤 | **吃完後同一彈窗立刻再開（連續彈窗，新發現）** | assets/scripts/core/life/FirstYearPancake.ts:9–15；ui/life/FirstYearPancakeEntry.ts（advance→show） | 連續彈窗：仍在（讀碼，新）；餅攤招牌避讓：已修（LifeProtoScene.ts:6985–6987，讀碼） |
| D5 客棧綠格 | 綠格加「已安頓」；狀態列「客人要「{0}」的房（{1}／{2}）」 | 配房小遊戲 | 綠格意思 | ui/life/cocos/LifeShopGamePanel.ts:602；zh-TW.json:6048 | **已修（讀碼）** |

## 分岔（各一次）

- **跳過教學**：段落 A 沒有跳過（`OriginRegionOpening.ts`、`OriginPickPage.ts:4` 註明「沒有跳過」）。故事段有「略過」（zh-TW.json:745）。戰鬥引導有「跳過」，會關掉全部提示（`FirstBattleOperationGuide.ts:24`、`FirstBattleEarlyTips.ts:48`、zh-TW.json:597）。
- **六位少年選誰**：A6 只讀到「開始第一年」。三位少年的 youth_pick 頁（zh-TW.json:723–729）是否同流程：**未查**。
- **首戰輸了**：
  - 首敗援兵只在第 1 年觸發（`FirstDefeatReinforcement.ts:30、77–85`），排除教學戰（:83）。
  - 教學戰的定義是「尚未通關任何關卡」（`BattleEntryParams.ts:299–301`）。若首戰算教學戰，就不會出援兵演出，**需實機確認**。
  - 援兵文案「危急時刻」「援軍及時趕到，戰局為之一變！」（zh-TW.json:4673–4675）。
  - 自動戰保證勝：首勝前的敗與和改判玩家勝（`AutoResolve.ts:83–84`）。
  - 手動首戰輸後的結算文案：**未查**。

## issue 對照（只列 issue-status.md 裡有的）

| issue | issue-status 狀態 | 與本走查的關係 |
|---|---|---|
| 5448 | 部分修 | 第一場教學戰鐵戟死士灰掉（B3 附近） |
| 5450 | 未修 | 教學戰「一鍵最佳」只跳提示（B2） |
| 5451 | 進行中 | 大廳英文混中文（A/C，主鈕與子選單） |
| 5462 | 部分修 | 開場五塊黑框；守城段，非首戰（B 段附近） |
| 5470 | 部分修 | 第 1 年秋「前往」「推進一季」點不動；不在前十分鐘範圍，僅列出 |
| 5471 | 未修 | 換季框、偵查空白、軍勢 3000 vs 5000（見更正） |
| 5472 | 部分修 | 新訪客前十分鐘直屏：木工、勝利章、諫言頭像、吵架 |
| 5473 | 已修 | 學府期中三選一確認鈕超出畫面（不在前十分鐘範圍） |
| 5474 | 未修 | 季報信箱蓋住出征子選單（B1 附近） |

## 未查／不確定

- v66 是否已修：僅讀現碼，沒有對照 v65 實機。
- A 段的「v66 是否已修」全部未查（A 段沒有讀到對應的修正提交）。
- B5 首戰結算文案、B1 growth.text 的 zh-TW 值、三位少年 youth_pick 頁、地區 intro／famous 的 zh-TW 值：未讀。
- 時段（夜／午）、大街「!」標記、前往鈕位置、實機截圖：未查。
- 布莊進店說明字、陳伯餅攤的實機順序：未查。
- README 17 步沒有涵蓋段落 B（學府與首戰未走到）。
