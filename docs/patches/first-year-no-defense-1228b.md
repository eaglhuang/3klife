# first-year-no-defense-1228b（底版 origin/cloud/stack-1228-b c4fdc4985a；wt-nd 本地兩個 commit，未 push）

只在「第一年改造開關開＋新流程存檔」的第 1 年生效（`GameSession.isCivilianYear()`）；開關關、舊存檔、第 2 年起照舊。不加存檔欄位、沒改翻譯檔、沒有新的顯示文字（所以沒開 i18n-requests 檔）。

## 做了什麼
- `GameSession.isYearEndDefenseDue()`（新）：首年一律 false。大廳換季、快進與 `forfeitUndefendedYearEnd()` 都走它，因此守城準備（`_yearEndPrep`、編制頁）、「城裡沒人留守」彈窗、扣民心、年報守城行都不出現。
- `FirstYearFlow.FIRST_YEAR_ENTRUST_STORY`：歲末託付劇情鍵位（第 1 年第 4 季；`firstYear.entrust.title`／`.body`），只留鍵位。
- `FirstYearSixYouths` 一條原本在首年斷言「算輸」，改到第 2 年。

## 換季到換年逐條
- 春→夏→秋→冬→次年春：真 `advanceSeason` 走完，`yearEndDefenseYear` 仍 0、快照沒有守城結果。
- 第 4 季的兩個大廳入口（結束本季、快進）都放行到結算（結算本身在測試裡攔下，另用真 `advanceSeason` 驗）。
- 換年後自動續跑（`isYearEndRolloverPending`）首年不會成立，不需要它；換年走一般季末路徑。
- 第 2 年冬：兩個入口照舊跳無人留守／進守城準備，`forfeit` 可扣民心。
- 首年目標第 3 步「守住城外」只認 `yellow-turban-outskirts` 勝利（FirstYearGoals.ts），不受影響。
- `YearEndDefenseNotice`（季報預告信、倒數條）目前沒有任何呼叫端，畫面本來就不出；日後接線要改用 `session.isYearEndDefenseDue()`。
- 年終典禮沒有動（本任務只管守城）。

## 託付劇情
現況：遊戲裡沒有。程式、資料、開場信都找不到「守城夜託付少主」；新流程開局只送六少年、沒有少主。只存在企劃：B-intel 工單工項 11／12（未做）、planning/antigravity（83b7622f3d）的第一年劇本秋-2.5／秋-4 與冬季大綱。所以它不依賴年終守城觸發，拿掉守城沒有東西消失。企劃裡的「守城夜」指秋季黃巾戰當晚。
定案（12/27）：改為歲末結算、年底最後一夜某位武將臨行前敲門託付 7 歲孩子，不演守城。

提案（未實作）：
1. 掛點：第 1 年第 4 季按「結束本季」、結算之前，出一張旁白卡（敲門、交過孩子與舊木牌、離開），不寫武將台詞；看完才換年。快進也要在這一季停下。
2. 要劇本：卡片文字（四語）、哪位武將（企劃三選一：嚴顏／祖茂／文聘；玩家選或固定）、孩子名字。planning 的秋-2.5／秋-4、冬季第 4～5 日仍寫舊時間點，要改。
3. 要程式（工單估 90＋100 分）：孩子入冊（StarterSeedlingService 加生父模板、FamilyService 義子登記）、生父不在名冊時的共用查法。
4. 存檔：預期不用新欄位。看過紀錄可用既有 `storyMeta.seen`，孩子是否已到可看名冊 `child_starter_seedling`。若要保留「沒有消息」的生父下落或後續尋訪進度，才需要新欄位（建議 `firstYearEntrust.{guardianId, clueStage}`，先給 Duet 看）。
5. 不建議沿用 season-story-events.json：它的總開關會連其他事件一起開，也不分新舊存檔。

## 年紀盤點（定案：7 歲進門、每年 +1、第 9 年 15 入學、第 10 年 16 領兵）
本支程式沒有寫年紀，不用改。相關處：
| 位置 | 寫法 | 對照 |
|--|--|--|
|data/starter-seedling-config.json、StarterSeedlingService／StarterRosterService／FamilyService|7 歲、第 9 年 15|一致（新流程目前不送）|
|data/academy-enroll-rules.json、AcademyFlowView、PROG-age15-text-1228.json|15 入學；「滿 15 歲、念完學府後可出戰」|入學一致；出戰門檻是 15＋結業，沒有「16 領兵」這條，實際 16 靠學府耗時，未另擋|
|core/systems/EnrollmentRites.ts 典禮句|「少主十二開蒙之期」|與 15 入學對不上（既有句子，非本支，未改）|
|BloodlineY3Y5Events|幼苗第 3～5 年＝9～11 歲|一致|
|企劃 first-two-years-flow.md|「少年 15 歲」講的是六少年，非少主|不衝突|
|企劃第一年劇本|少主 9／12／15 歲片段、第 9 年入學|一致|

## 驗證
FirstYearNoDefense（新，3 條：開／關／開關開的舊檔）、FirstYearSixYouths、FirstYearSpringStreet、Year1Goals、FirstYearYellowTurban、YearEndDefense、YearEndDefeatRollover、I18nRequests 在新底版全過；rebase 前另跑過 FirstYearStageProtection、YearEndDefenseNotice、SeasonStoryEvents、LobbySeasonFlowPending、EpiphanyOverlap、LobbyYearEndCeremonyOnce、YearEndSession 全過。突變（拿掉首年條件）新測試變紅。tsc（tsconfig.test.json）0 錯。沒跑全套、沒實機。沒載翻譯表，所以沒有快取要清。
