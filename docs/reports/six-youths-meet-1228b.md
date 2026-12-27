# 春-3「街上認識六少年」實作

- 補丁：`docs/patches/six-youths-meet-1228b.patch`，底 `384c857287`（cloud/stack-1228-b）。
- 只在第一年新流程（預覽 `?firstYear=1`）生效。**只跑過單元測試與型別檢查，沒在遊戲裡看過畫面。**

## 行為
- 每次進大街，跳一位還沒認識的少年的相遇對話（照趙雲、黃月英、郭嘉、蔡琰、魯肅、孫尚香順序），交情 +10，每人一次。
- 對話沿用店內劇情版面：大街底圖、半身像或立繪大頭、名字、初見台詞。缺大街全身圖的四位不站在街上，只在對話裡出現。
- 不加存檔欄位：在 `firstMeetGeneralIds` 記 `street:<id>`，同時記一般的 `<id>`（第二年起不會再講一次初見句）。
- 第一年一般的「初見提示」（大廳、大街）跳過六少年，免得同一句出現兩次（改在 `GameSession.firstMeetGeneralIds` 的讀取端）。

## 春天結束前一定遇得到
進街次數不限定：玩家按「推進一季」或「快進事件」離開第 1 年春時，還沒認識的少年會在大廳一位接一位出對話（標題「春末相遇」），看完才推進。一次都沒進街的玩家會連看六段。

## 掛接
- `LifeStreetEntry.ts` +2 行；`LifeProtoScene.ts` 沒動。
- `LobbyScene.ts` +4 行；`GameSession.ts` 改 1 行。
- 新檔：`core/systems/FirstYearMeet.ts`、`ui/coreux/FirstYearMeetPage.ts`、`tests/FirstYearMeet.test.ts`、`i18n-requests/six-youths-meet-1228b.json`。

## 要注意
- 交情在對話跳出時就記下，不是按掉才記。
- 郭嘉的初見句「可以陪你聊到天亮」是既有台詞，沒改；六少年 15 歲，建議總PM 看過。
- 大街首次帶路與相遇對話同時出現時誰蓋誰，沒在遊戲裡看過。
- 全新 meta 檔沒產生（本機 Cocos 打包時會生）。
