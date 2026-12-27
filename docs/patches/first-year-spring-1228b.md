# first-year-spring-1228b（底版 origin/cloud/stack-1228-b d852f7e2c1；wt-spring 本地 commit，未 push）

只在「第一年改造開關開＋新流程存檔」生效；開關關、舊存檔不變。不加存檔欄位、不改 SAVE_VERSION、價格與戰鬥規則。

## 做了什麼
1. 大街「出去逛逛」（與「生活」鈕同一判斷）：新流程存檔一開始就開放（LifeStreetEntry.streetOpenFacts）。打贏首戰前後都開，不分年份，避免之後又鎖回去。
2. 首年目標（新檔 core/systems/FirstYearGoals.ts）。沿用原六項 id／銀兩／bundle（合計 650 不變），換順序、條件、文字：

| 步 | 目標 | 完成條件（實際路徑） | 沿用 id／銀兩 |
|--|--|--|--|
|1|出去逛逛學一次手藝（春）|applyLifeSkillPractice 成功|y1_first_talk／50（親子好感 +3 拿掉）|
|2|換季後到店裡打一次工幫街坊（夏）|commitLifeWork（打工結算台）|y1_first_affairs／100|
|3|守住城外（秋）|只認打贏黃巾關 yellow-turban-outskirts（一般戰鬥不算）|y1_first_battle／150|
|4|招募|原條件|y1_first_recruit／100|
|5|迎娶配偶|原條件|y1_first_spouse／150|
|6|年終榜前三|原條件|y1_top3_sprint／100|

   理由：練習第一天就做得到；打工在第一次發薪前會回「closed」（付不出工錢），所以排第二。親子互動讓位：新流程目前沒有孩子。內政讓位：春夏是街坊生活。
   第 3 步秋前沒有「前往」鈕、文字是「秋天黃巾會來…」；秋起「前往」開戰場。任何一步都不寫「出征」。第 1、2 步「前往」直接進大街。
   代價：第一步的銀兩由 150 變 50（總額不變，只是先後不同）。
3. 開場引導卡改指「出去逛逛」（新檔 ui/core/FirstYearOnboardingCard.ts）。春季出征脈動原本就因沒人能出戰而不亮（測試鎖住）。
4. 翻譯申請 i18n-requests/PROG-first-year-spring-1228b.json（13 鍵）；主翻譯檔未動。

驗收注意：沿用原 id，所以用舊檔驗收（開關預設關時玩出的紀錄）時，舊的親子互動／內政／首戰三項完成會直接算新 1～3 步完成。

秋季前的出征提示：LobbyScene `_reworkSortieBarredNow` 開頭加獨立判斷（第一年新流程秋前一律視為不提示），沒動提示本身那幾行。

## 與 C 可能撞行
- LobbyScene.ts `_focusTutorialTarget`：我在「// 教學只出一張卡」註解上方插 8 行；另在 onboardingCardStep 的 import 下加一行 import。C 若改那段註解或 actionId 行會鄰接衝突，保留兩邊即可（我的分支在前、提早 return）。
- LobbyOpeningPanels.ts `refreshOnboarding`：applyFlowView 那一行改成三行。
- OnboardingFlowController.ts 完全沒改（onboardingCardStep(true) 仍回「武將」段，但新流程畫面文字與框都被我蓋掉）。

## 春季 14 日指引（planning/antigravity 7781ef43bc）對照
接了：第 3／11 日「打工」→ 第 2 步（用現有店家打工，不是行會差事卡）；第 5／10 日「打鐵」→ 第 1 步（任何手藝練一次都算）。
沒接（不需欄位但沒有目標格或沒有內容）：第 2／9 日市集買賣（六格已滿；要接得拿掉配偶那格）、第 12 日回家睡覺、第 4 日茶館閒聊。
要存檔的沒加，建議如下（都未查現有系統能否代存，動工前先查）：

| 欄位名（建議） | 放哪 | 舊檔讀不到時預設 |
|--|--|--|
|firstYearSpring.day|PlayerSaveSnapshot 新可缺省物件 firstYearSpring|0（不啟動逐日教學）|
|firstYearSpring.beats（收 spring_cb_chenbo／linsao／heguanshi／wuzhanggui／zhoutiejiang／sunyuweng 等）|同上|[]|
|firstYearSpring.npcAffinity（陳伯、林嫂等街坊交情）|同上|{}|
|firstYearSpring.clues（CL-04／61／62／64）|同上|[]|
|firstYearSpring.title（街坊熟臉孔）|同上|空字串|
|功能解鎖（買賣、打工面板、天氣、作息、傳聞頁）|不另存，由 beats 推導|全部照舊開放|

## 驗證
- tests/FirstYearSpringStreet.test.ts 6 過：真 GameSession＋大廳的掛載／開放判斷、練習與打工結算台。突變（拿掉開放條件／練習回報／第一年表）各自變紅。
- Year1Goals、Year1ProgressHint、Year1I18nFallback、Year1GuidanceScreens、FirstYearSixYouths、FirstYearYellowTurban、FirstYearDuplicateRoutes、OnboardingFlow、StreetUnlockAfterFirstBattle、StreetEntry、StreetFirstVisit、LifeWork、LifePracticeHint、LifePracticeSessionSave、LobbyOpeningPanels、OnboardingCardLogic、LifeWorkPlayerScene、I18nRequests 全過；tsc 0 錯。沒跑全套。

## 沒驗到
- 沒實機／沒截圖：引導卡框是否框準逛逛鈕、直式目標兩行是否放得下、新文字寬度。
- 大街內首訪帶逛、實際點練習熱點與打工鈕的整段操作（測試從結算入口起，不是從點畫面起）。
- 領獎用本機 API＋隨包 reward-config 驗，不是大廳的 services().api。
- 大街內的首訪提示仍由阿米講（工項 10，未做）；「今天三件事」等其他提示沒查。
- 新流程還沒有跳過年終守城／典禮（工項 15），第 6 步照舊。

> 挑錯後補：「守住城外」只認黃巾關勝利；秋季前不亮出征提示。套件結束時清掉載進的字串表。全測數字見 female-fallback-1228b.md。
