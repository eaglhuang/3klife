# 5483 共用確認視窗（ConfirmModal）使用者清單

改動範圍：`ConfirmModal.ts`、`ConfirmModalLogic.ts`。所有呼叫端不用改。
直屏改動：面板寬約 90%；內文 17（放不下縮 15）；鈕高 ≥ 88 設計單位；主鈕、次鈕材質不變。
橫屏：寬、高、字級、鈕位置都不變（測試釘住）。

| 畫面／觸發 | 檔:行 | 直屏要看什麼 |
|---|---|---|
| 學府修業中按「推進一季」→「還在學府修業中」（本 issue） | LobbyScene.ts:2796 | 寬約九成；說明字清楚；兩鈕高 ≥ 88 設計單位、材質不變、字不超出 |
| 大廳多個確認框（推進／確認類） | LobbyScene.ts:1942, 1971, 1988, 2010, 2027, 2046, 2060 | 同上；鈕材質不變 |
| 酒席結盟確認 | LobbyScene.ts:5246 | 按鈕不被擠；內文換行正常 |
| 大廳其他確認框 | LobbyScene.ts:9148, 9158, 10316, 10339, 10386, 13991, 14005 | 同上 |
| 存檔未寫入提示（大廳） | components/VolatileSaveNotice.ts:8 → LobbyScene.ts:1376 | 單鈕；長內文不出框 |
| 存檔失敗（季末） | components/SaveFailedNotice.ts:10 → LobbyScene.ts:10281, 10841 | 單鈕；字級 ≥ 15 |
| 戰鬥結算卡住提示 | components/BattleStuckNotice.ts:11 → LobbyScene.ts:2604；battle/views/BattleUIBridge.ts:3136 | 戰鬥結束後跳出，不遮住結果鈕 |
| 戰鬥內確認（兩處） | battle/views/BattleUIBridge.ts:2995, 3011 | 戰鬥中跳出；雙鈕並排或上下排都在框內 |
| 新版本更新提示 | components/BuildUpdatePrompt.ts:39 | 長內文（版本說明）不出框 |
| 存檔暫停／過期重載 | components/SavePausedHint.ts:78（touch: true） | 單鈕「重新載入」；字不被擠 |
| 招募（教官抽卡）確認 | core/InstructorGachaWidgets.ts:28, 42 | 雙鈕；內文換行 |
| 生活送禮季末確認 | life/cocos/LifeGiftSeasonConfirm.ts:17 | 雙鈕；文字不超出 |

檢查方法：390×844 與 360×800 直屏各開一次，看框寬約為螢幕九成、字不被切、鈕不重疊、按下後正常關閉。
橫屏 1280×720 與 844×390 各開一次，外觀應與改動前相同。
