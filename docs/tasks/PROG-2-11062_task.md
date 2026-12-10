---
id: PROG-2-11062
title: 換季「略過全部」鈕被彈窗遮罩蓋住點不到＋實跑腳本補診斷與隨機事件處理
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-07T11:15:00+08:00
locked_files:
  - assets/scripts/ui/components/SeasonPopupSkipButton.ts
  - assets/scripts/core/systems/SeasonPopupQueue.ts
  - assets/scripts/ui/scenes/LobbyScene.ts
  - tests/SeasonPopupQueue.test.ts
  - tests/cc.mock.ts
  - tools_node/playtest-flow.js
  - docs/tasks/PROG-2-11062_task.md
notes: 狀態：完成（程式與腳本）。驗證：tsc tests 0 錯、SeasonPopupQueue 13 案全過、compute-gate quick 4/4。阻塞：修正後未重建實跑，需整合子代理依建置鎖重建後重跑 C5。
---

# PROG-2-11062 略過全部鈕被蓋住

## 根因
- 「略過全部」鈕掛在 Canvas，露出時拉到最上層；但接著才開的季報（UIManager 掛 SeasonReportComposite 與 __ui-backdrop）、季末小報（SeasonNewsPopup.show 自己拉到最前）都在按鈕之後排到更上面，其全螢幕遮罩（OverlayMask Button）吃掉按鈕座標的點擊。實跑節點診斷：按鈕同層序 50，後面接 __ui-backdrop、SeasonReportComposite、TodayThreeHost、ToastContainer。
- 812 的第二次出征失敗（步驟 10、11）是腳本問題：換季後跳出要選擇的隨機事件（軍中索酒，SeasonEventHost 全螢幕擋輸入），步驟 10 只關換季彈窗不關事件，底欄「出征」點不到；步驟 11 又空等 7 分鐘才報錯。

## 修法
- SeasonPopupSkipButton：新增 raise()（判斷用的純函式 skipButtonNeedsRaise 放 SeasonPopupQueue.ts）；監聽宿主 CHILD_ADDED，彈窗後掛上時自動拉回最上層。
- LobbyScene：佇列每則彈窗開啟後、季報 UIManager.open 完成後各再 raise 一次。
- playtest-flow.js：C5 點不到時輸出阻擋者與按鈕節點狀態；步驟 10 先處理隨機事件；步驟 11 第二次出征沒進戰場就立即報原因。

## 未驗
- 修正後尚未重建實跑（需整合子代理依建置鎖重建）。
