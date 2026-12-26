# 第一年改造工單（底版 origin/cloud/stack-1227-b @ dcfba1b621；只讀程式，未實機、未跑測試）

縮寫：S=assets/scripts；GS=S/core/managers/GameSession.ts；L=S/ui/scenes/LobbyScene.ts；OP=S/ui/core/LobbyOpeningPanels.ts；D=assets/resources/data。
「讀碼推論」＝看程式推得、沒有跑過。工時＝代理實作加相關單元測試的分鐘數，屬粗估。
劇本：origin/planning/antigravity 的 第一年劇本_v1.md（commit 15185fac14 標為 v1.1，但檔頭仍寫 v1.0，以檔內內容為準）。

## 一、開關與「新存檔」判定

- 新設定檔 `D/first-year-flow.json`：`firstYearRework`（總開關，預設 false）、`minSortieAge15`（預設 false）、`academyTakesOneYear`（預設 false）。驗收用網址參數 `?firstYear=1` 強制開總開關。倉庫沒有現成的旗標機制可用（未找到）。
- 切換日：三個開關一起拿掉（程式只留新路），同一筆刪掉下表「切換日刪除」欄。
- 新存檔＝讀不到存檔（L:1181 `_isNewPlayer`），或有存檔但名冊是空的（開場中途；宿命確定前名冊是否確實為空：未查）。
- 中途讀檔要認得「這是新流程的檔」，**不加存檔欄位**的做法（讀碼推論）：名冊裡帶 youth 標記的少年 ≥2 位（舊開局最多 1 位），或 `clearedStageIds` 含黃巾關。少年結業後標記可能消失，所以打贏後靠黃巾關紀錄。
- 弱點：這是推得的判定，少年離隊或資料改版會失準。想穩就加一個選填欄位 `storyFlow`（**明講：這是新增欄位，要先給 Duet 看**）。建議加。
- 本工單確定要加的欄位只有一個：`pendingAcademyYearSeasons`（0～4，選填，舊檔缺值＝0），見工項 11。

## 二、工項表（依施工順序）

| # | 工項 | 做什麼（位置） | 分 | 依賴 | 開關／可否先進 | 切換日同筆刪除 | 需要誰決定或提供 |
|--|--|--|--|--|--|--|--|
|1|開關與判定函式|新增 first-year-flow.json 與 `isReworkSave()`、`isCivilianYear()`（新流程且第 1 年）；之後各項只呼叫這兩個|30|無|可；全部預設關|切換後移除開關讀取|要不要加 storyFlow（使用者、Duet）|
|2|新開局路徑（沒有十將）|GS:5276 `startNewGameWithStarters` 旁新增開局：六少年用 youth 版入冊、不送轉蛋名將與紅顏；GS:5286 只送 1 位要改 6 位；GS:5300 少主父親原為核心主將，要改；S/core/services/StarterRosterService.ts、StarterYouthService.ts:179、StarterSeedlingService.ts:170 附近|150|1、決定 A/B|可；`firstYearRework`|舊開局分支、`includeStarterYouth/Seedling` 選項、三選一（starter-youth-config candidates、youth-pick-main*.json）|A 玩家本人怎麼上場；B 少主父親與名字|
|3|開場幕序改接|新流程略過六將登場與轉蛋：S/core/systems/NewPlayerOpening.ts:36-41、L:5631-5667、OP:214 `mountDestiny`；信件與長卷沿用或換稿（劇本春-1 無信、無頭盔）|60|2|可；`firstYearRework`|InitialGeneralShowcase、開場信（若劇本定案不用）|劇本、翻譯鍵 ui.opening.intro.*|
|4|第一年畫面閘|`isCivilianYear` 時藏：首年目標牌（S/ui/core/Year1GoalsController.ts、scenes/lobby/LobbySeasonPanels.ts）、今天三件事（S/core/systems/TodayThreeTasks.ts）、開場商品（OpeningOffer.ts）、舊三段引導（OnboardingTutorial.ts「宿命之將」）、任務牆、轉蛋入口、日報與媒人（L:1321、GS:9508 一帶）|150|1|可|舊引導文字（改寫後）|第一年大廳看得到哪些鈕（使用者）；生活版目標牌（企劃）|
|5|黃巾關卡資料|D/encounters.json 加 `yellow-turban-outskirts`（抄 theme-night-ruxu 地形，改白天晴天、battleTactic normal、battleKind field、playerGeneralId 改玩家）；**不放進** stage-season-schedule.json 的 stageOrder；敵將暫用 zhang-liang-enemy（武84 統78 HP1520）下修或另做小頭目|60|決定 A|可；**必須加過濾**：見風險 1|無|敵將名、數值、立繪；翻譯鍵|
|6|黃巾戰觸發與出戰名單|新流程第 1 年秋：只出這一關（L:12595 `_currentEncounter` 要先判新流程）；戰前分工二選一（劇本秋-2）；出戰＝玩家＋少年 2～3（L:12629 `resolveLeadGeneralId` 沒主將會退回 zhang-fei，要堵住）；敗北可重打|120|2、5|可；`firstYearRework`|教學戰綁虎牢關的舊路（S/shared/BattleEntryParams.ts:148 預設 zhang-fei，改預設值）|劇本秋-2/3 台詞槽；秋-2 選項的地形、士氣數值|
|7|代打守得住驗收|固定種子跑 2 人、3 人各多場自動戰鬥（BattleController.ts:1023 委任代打；tools_node/battle-qa/play-full-battle.js），含最弱組合（蔡琰、黃月英這類）；不過就降敵或加民兵|90|6|不需開關（量測）|無|勝率門檻（建議代打 100 場全勝）|
|8|打贏後送十連與紅顏|打贏回大廳觸發「名聲傳開」；新增「加入現有名冊」方法，**不可走** startNewGame（GS:5086 會清整局）；沿用 S/core/systems/DestinyPool.ts:102 的抽法與 DestinyOpeningController.ts:173；紅顏用 OpeningBeauty.ts:26 排除 huang-yue-ying、cai-yan，剩大喬、小喬、甄姬（OP:225）；中途關遊戲靠「已贏黃巾且名冊沒有宿命名將」接回|130|6|可；`firstYearRework`|OP:235 `onStarted` 開新局那段、DestinyOpening.ts 的開場幕、開場時 pickYouth|C 抽到的宿命名將是否自動當主將；標題文案|
|9|第一年不打年終守城|新流程第 1 年第 4 季跳過（S/core/systems/YearEndDefense.ts:66；L:9127）；冬季四場改劇情；典禮同步跳過（讀碼推論：守將夏侯惇在宿命池內，會自打自）|45|1|可|無|D 確認第一年跳過（使用者）|
|10|15 歲＋結業才出戰|S/core/systems/BattleRoster.ts:145 `checkDeployable` 加年齡；已有 graduationRating 者照舊可出戰（舊檔不收回）；六少年只有黃巾劇情場豁免（傳入參數，不改全域）；舊檔的開局少年維持可出戰；GS:2509、GS:10315 一併看|90|1|可；`minSortieAge15`，但六少年豁免要跟工項 6 一起|無|翻譯鍵「未滿 15／未結業」|
|11|學府念完過一年|結業後 `pendingAcademyYearSeasons=4`，逐季呼叫 L:9056 那層（不能只叫 GS:9328 advanceSeason）；中斷續跑；排在期末加點之後（GS:2060 會蓋掉年齡）；修典禮學府分窗（GS:11196）；登記 S/core/services/PlayerSaveService.ts|125|欄位經 Duet|可；`academyTakesOneYear`|「外界時間靜止」文案（L:2411、AcademyFlowView.ts:239、語系）|欄位（Duet）；年度摘要一頁的版面|
|12|守城代守＋離開類保護|修業那一年的年終守城由城裡代守（摘要寫一句）；期間欠薪不下野（GS:10088、SeasonPayrollRule.ts:453）、傭兵試用日不扣、掛著的任務不過期|55|11|同上|無|E 代守的勝敗與獎勵（使用者）|
|13|15 歲以下不能培育|S/core/services/NurtureService.ts:292 `checkStart`：現在親生子女滿 5 歲（Unveiling.ts:22）即可，改 15；進行中的舊培育照跑；其他培育入口（自動培育券、大廳培育）是否都走這裡：未查|45|無|可；`minSortieAge15`|5 歲培育的提示文字|抓周（5 歲）演出是否保留（使用者）|
|14|7 歲少主走「滿 15 入學、念完上場」|少主現帶 mystery-phase，本來就不可出戰（StarterSeedlingService.ts:193）；要確認滿 15 能走到入學名單（AcademyFlowController.ts:920、AcademyEnrollRules.ts:62），並在結業時解除保密旗標（讀碼推論：可能沒有人解除）|60|10、13|可|無|少主覺醒演出（原註記後續卡接，內容未查）|
|15|第一年生活主畫面與過一季|春夏秋冬能在生活層過季、逛街、工作（L 換季流程；S/ui/life/）；帶逛改由路人或少年（D/life-street-open.json openAfterFirstBattle 要改，否則秋天前逛不了街）|180|4|可；`firstYearRework`|家臣帶逛首訪（StreetFirstVisit 舊分支）|劇本春夏 8 場做到哪一版（使用者）|
|16|第二年春銜接|大堂解鎖；保證 1 張入學令（D/item-config.json 的每季發放，缺才補）；**要有教官**才能入學（AcademyEnrollRules.ts:65，新開局教官來源未查）|60|8、15|可|無|關羽、諸葛亮當同學是否本輪做|
|17|引導、playtest、測試更新|tools_node/playtest-online.js:988 `openingSeq`（信、六將、轉蛋、三選一、教學）整段重排；portrait-shots.js、qa/fun-stage-qa.js 檢查；測試見第三節|150|2～16|切換前新舊各一套|舊 openingSeq 與舊流程測試|無|
|18|切換|三開關轉正、刪舊碼與舊檔、新檔真點擊走一遍到第二年春、直橫截圖、舊檔讀檔驗收|90|全部|切換|上表各「刪除」欄|使用者點頭|

工時合計：**約 1,690 分（約 28 小時代理工時）**。不含劇本台詞、立繪與 Q 版圖、生活層六人作息與交情、B-intel 盤點裡的六選一畫面（約 90 分，本次定案沒提）。

## 三、誰依賴「開局就有十位武將」

| 依賴處 | 情形 | 處理 |
|--|--|--|
|首戰主將|encounters.json 各關 playerGeneralId 寫死名將；沒有主將時退回該 id（GS:8703）|工項 6|
|宿命／三段引導|OnboardingTutorial.ts、DestinyOpeningController.ts:34 的名將台詞|工項 4、8|
|首年目標牌|D/master/year1-goals.json 六項：首勝、招募、內政、結親、親子談話、榜前三；第一年結親與招募做不到|工項 4|
|今天三件事|首勝後出現：推進一季、派一位武將、看名冊（少年能否派任務未查）|工項 4|
|大廳任務|需要幾位武將、少年能否接：未查|工項 4 先藏|
|劇本第一年三事／生活層|生活層是否讀名冊十將：未查|工項 15 開工先查|
|開場商品、結緣、紅顏 toast|選主將或首戰後出；OP flushPendingBeauty|工項 4、8|
|年終守城|第 1 年第 4 季，出戰名單只剩少年|工項 9|
|playtest 腳本|playtest-online.js:988 起整套開場；另兩支含 destiny 字樣|工項 17|
|測試|直接呼叫 startNewGame 系列的約 30 支檔（startNewGame 任一寫法 159 支，多數只拿來清局，不受影響）；開局／轉蛋／少年相關字樣 77 支；目標牌 10、三件事 6、引導 11。預估真的要改 20～40 支（讀碼推論，沒跑）|切換前舊測試保持綠，新流程另寫|

## 四、資料現況

- 紅顏池：D/gacha-config.json `support-pool`，候選大喬、小喬、甄姬、黃月英、蔡文姬，抽 1（OpeningBeauty.ts 有 id 對照）。同一池也是平常的結緣轉蛋，**只在開局贈送時排除兩位**，不改池本身。
- 宿命池：`destiny-pool` 十抽，恰 1 位宿命名將（張飛、魏延、夏侯惇、張郃、孫策、甘寧），其餘 common/rare 男性。六少年都是 epic/legendary，不會重複抽到。
- 六位少年：名單在 origin/cloud/stack-1228-a 的 D/life-weeks/index.json `youths`（趙雲、黃月英、郭嘉、蔡琰 cai-yan、魯肅、孫尚香）。**遊戲底 stack-1227-b 沒有這個目錄**。現行開局少年是另一份 D/starter-youth-config.json（趙雲、關羽、諸葛亮三選一，15 歲、能力 0.8 倍）。
- generals.json：六位原年齡多為 30（趙雲 25）；蔡琰 faction=enemy。少年版沿用成人圖（引自 B-intel 盤點，本次未重查）。
- 現行送人與十連路徑：OP:214 掛宿命池 → DestinyOpeningController.ts:173 `_startGame`（抽紅顏、挑少年）→ DestinyPool.ts:102 `startNewGameFromDestiny` → GS:5276 `startNewGameWithStarters` → GS:5086 `startNewGame`（整局清空）→ OP:234 出身禮物、OP:235 存檔與提示。
- 現行首戰：清單第一個未通關且本季開放的關（L:12595）＝encounter-001 虎牢關對呂布（playerGeneralId zhang-fei）。12 關裡沒有黃巾關。stage-season-schedule.json：六關、各季 [2,2,1,1]。

## 五、關鍵風險

1. **新關卡會漏給舊玩家**：`_currentEncounter` 會挑清單裡第一個未通關、且不受季節限制的關。黃巾關排前面，所有舊存檔都會看到；排後面，新玩家會打到虎牢關。必須按新流程過濾（讀碼推論）。
2. **玩家本人沒有武將資料**：目前沒找到代表玩家的出戰單位（讀碼推論）。「玩家＋少年」需要新做一位（數值、立繪、死亡與離隊保護），或改由一位少年當主將。先決定，工項 2、5、6 都卡它。
3. **出戰人數**：戰鬥紀錄檢查名單最多 3（S/shared/battle/BattleInputLog.ts:58）。若這就是出戰上限，「玩家＋3 位少年」會超過（未查實）。建議定「玩家＋2」。
4. **戰後送人不能重開新局**，重用舊函式會洗掉第一年全部進度（含戰績）。
5. **少主沒有父親**：現在名字是「{核心主將}之少主」、能力與因子抄父親；開局沒有主將時會拿名冊裡第一位男性（StarterSeedlingService.ts:170），可能變成少年趙雲的兒子。
6. **15 歲規則牽到舊培育**：舊系統 5 歲可培育、結業即可出戰；改門檻要保住已結業與進行中的孩子。
7. **劇本與範圍**：劇本冬-3 提到第二年學府篇、六選一，B-intel 也列了多項第一年要藏的系統；本工單只含使用者定案，其餘要另外點頭。
8. 六少年名單在 1228-a、遊戲底在 1227-b，開工前要先決定合併順序。

## 六、要先問清楚的事

- A 玩家本人上場方式（新做單位／少年代打頭陣）。建議：新做一位。
- B 少主父親是誰、叫什麼。建議：父親＝玩家本人。
- C 十連抽到的宿命名將要不要自動當主將（少年未結業，之後守城總要有人）。建議：是。
- D 第一年是否跳過年終守城與典禮。建議：跳過。
- E 修業年代守的勝敗與獎勵。建議：固定守住、不給獎勵。
- F 是否加 `storyFlow`、`pendingAcademyYearSeasons` 兩個選填欄位（先給 Duet）。

## 七、最先做的三件

1. 定 A、B（10 分鐘的決定，卡住最多工項），同時做工項 1（開關與判定）。
2. 工項 2 新開局路徑（含少主父親），用 `?firstYear=1` 能開出「玩家＋六少年＋少主、沒有十將」。
3. 工項 5＋6＋7 黃巾小仗與代打驗收（整條新流程最大的不確定：守不守得住）。

參考：origin/cloud/B-intel 的 docs/reports/first-two-years-flow.md；學府過一年的細節引自同倉庫盤點筆記 docs/reports/academy-one-year-impact.md（基準較舊 794fd5192d，行號開工時要再對）。
