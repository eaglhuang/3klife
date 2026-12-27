# household-followup-1228b（基底 origin/cloud/stack-1228-b e1c1d638c2）

## 改動
1. 沒有帶隊主將（以及百姓年由成年人帶隊）時顯示「現在還不能談婚事。」，新鍵 ui.marriage.household_unset
   （i18n-requests/PROG-household-followup-1228b.json）。涵蓋提示條、求親彈窗、大街角色牌、媒人說親、結緣面板。
2. GameSession.marryLifeConfidants：功能開啟且當家未成年回 'underage'。
3. 當家未成年：
   - 大街擁抱鈕不出（雙方都要成年；和自己孩子的擁抱照舊）。
   - 喜宴敬酒鈕不出；出巡涼州 e06「敬酒笑著邀共舞」不出（出巡者未成年也不出）。
   - 結義堂名酒宴飲鈕、換酒鈕與酒的說明不出。
   - 大廳／好感裡對當家開口的邀酒、請酒句不講。
4. 挑主將與接任：成年人優先，沒有成年人才是少年（玩家指定的現任主將照舊保留）。

## 保留未改的家人安撫／非互動場景
- 大街對自己孩子的擁抱。
- wedding-lines 與 events-1217-6 的「抱抱」嬰兒台詞、child-pool 孩子討抱。
- life-skill 角力「抱住」（比賽動作）。

## 未涵蓋
- 沒有主將時的酒類提示仍是「當家未滿 18 歲，不能碰酒。」。
- 送琴回禮（gift/tag_music「今晚我請你喝酒」）、battle-aftermath「來去喝一杯」、心聲句「請你喝酒」不走同一過濾器。

## 範圍
未改 assets/scripts/shared、core/systems/nurture、localserver、存檔欄位、SAVE_VERSION、主翻譯檔、RuleVersion.ts、學府檔。
改了舊測試期望：StreetTalkApi R02、AdultPaths（未成年當家原本保留擁抱）。

## 驗證
tsc -p tsconfig.test.json --noEmit 0 錯；相關 Suite 通過（未跑全套，未做畫面實機確認）。

更新（底 a59528aaec）：知己結親的當家檢查移到守喪等原因之後（守喪中回 mourning）；兩個測試補成年當家／成立條件。全套 23263 過／1 紅（既有框圖缺檔）。
