# 打開 firstYearRework 的 124 個紅：分類與處理

底：v2 在 cloud/stack-1228-b a7d55c6ccf。分類數字是在 43dab2596 上量的（規則版號 42）。
補丁：docs/patches/first-year-switch-tests-1228b.patch（v2）；打開開關那次另套 docs/patches/first-year-flip-1228b.patch（套在 v2 之上）。

## 結論
- 直接把 `data/first-year-flow.json` 改 true 跑全測（43dab2596）：124 紅，其中 2 個是當時底版本來就有的。
- 補丁改 `tests/register-cc-test-stub.js`：讀到這個 JSON 一律當作關；要測新流程的套件照舊自己打開。正式程式沒動。
- 「隨包設定預設關」守門依隊長決定保留：改成直接讀檔案原文斷言關，不經啟動檔覆蓋。其他斷言沒改。
- v2 在 a7d55c6ccf：現況（關）與套翻開關補丁（開）全測都是 23612 過、5 敗、4 略過。5 敗兩態相同：缺圖 3（hall-bleed、阿米頭像、虎符框）、武將圖清單過期 1、翻譯分片政策檢查 1。沒有另外跑不套補丁的底版對照；D 線驗收報告在同一頭記到同樣這幾類。
- 翻開關補丁兩行：設定改 true、守門期望值改 true。
- 注意：舊測試不再跟著出貨預設走，新流程的覆蓋只靠自己打開開關的套件。
- `npm run test:ucuf` 不走這個啟動檔，沒跑。

## 紅的原因（都是舊測試假設舊流程）
| 類型 | 主要套件 | 新流程的行為 |
|--|--|--|
|換季被劇情關擋（「劇情關還沒打贏」）|BloodlineGrowthSettlement、SeasonStoryEvents、YearEndDefeatRollover、ChildGrowthPopup、YouthStarter 等|第一年秋、冬要先打贏|
|開局只有六少年：沒有十將、紅顏、少主、宿命確定鈕|LobbyOpeningPanels、LetterStuck1227c、DestinyPool、MvpLoopE2E、NextGenerationE2E、StarterRoster|刻意不抽宿命池|
|名冊缺特定武將、當家未成年|SpouseDeploy／Sources／War、AdultGate、FamilyCommands、SilverWallet、MatchmakerFlow|第一年是平民、成年才談婚事|
|首年目標換成另一套|Year1Goals|新目標表|
|畫面文字裡的「阿米」變成「幫手」|MissionDetailI18n（2 條）|空名冊被當新流程、阿米未登場（`AmiPresence.hideUnmetAmi`）；英文那條出現中文是測試另傳翻譯器造成|
|初見名單多了六位|RecruitLineSpeech|第一年刻意把六少年當作已初見（`GameSession.ts:7107`），大街目標另用 `street:` 紀錄，不受影響|

分類是依失敗訊息與抽樣讀碼，沒有 124 筆逐筆追到底。

## 指定要看的五項
| 項目 | 判斷 |
|--|--|
|舊存檔被誤當新流程|沒找到。判定要名冊有兩位以上帶 `needs-academy` 的六少年；舊開局最多送一位。名冊全空才會直接算新流程，有進度的舊檔不會是空的|
|舊檔對帳缺 familyState|紅的那條是因為測試用新局造舊檔，六少年本來就刻意不登記義子。真舊檔照舊補登|
|宿命確定相關|新流程走 `startWithoutDraw`（`DestinyOpeningController.ts:257`），存檔卡住有逾時保護。見下面第 2 點|
|黃巾關可見性|舊存檔看不到（`visibleStages` 看存檔不看開關）。只有 QA 捷徑看開關（`QaBattleEntry.ts:147`）|
|年終守城|紅的是被換季關擋住。第一年不守城、第二年冬照常守，有測試（`FirstYearNoDefense.test.ts:73`、`FirstYearWalk.test.ts:153`）。用新流程名冊實際打完第二年守城戰，沒看到測試|

## 要拿給總PM 看的（不是測試問題）
1. **新流程沒有 7 歲孩子**：`_startNewGameWithSixYouths` 不給幼苗，取代它的「歲末託付」只留了鍵位（`FirstYearFlow.ts:24`，沒有任何地方觸發）。打開開關後，第一年沒有孩子可談；血脈成長事件與親子談話要等成家生子後才走得到（讀碼推得，沒實測）。修法：接上歲末託付入冊（要劇情文字與觸發點，估我做約 2 小時），或在測試包說明先標「未接」。
2. **開局失敗沒有重試鈕**（低機率）：`startWithoutDraw` 回 false 時只跳提示（`LobbyOpeningPanels.ts:306`），畫面上沒有東西可按，要重開遊戲。存檔失敗不走這條（只提示、照進）。修法：回 false 時顯示重試。讀碼推得，沒實測。
3. **很久以後可能退回舊流程**（推論）：新流程靠「六少年還有兩位以上在名冊」辨認，五位以上離隊或離世後就認不出來。要根治得加存檔欄位（例如 `firstYearRework: true`），現在不建議動。
