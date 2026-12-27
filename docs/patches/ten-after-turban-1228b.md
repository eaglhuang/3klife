# 黃巾後阿米十封名帖（第一年改造，開關開＋改造存檔）

## 行為
- 開場不抽十連：LobbyOpeningPanels.openDestiny 直接走 DestinyOpeningController.startWithoutDraw（六少年開局、出身禮物、存檔、離開轉蛋幕）。不出「名將靠近」光字、宿命池畫面、少年三選一、「少年投靠」提示。
- GameSession.pendingAmiLetters()：黃巾打贏後第一次呼叫時決定十位（宿命池設定、rollDestinyPool，機率不變）、入冊、存檔；之後內容固定。
- GameSession.finishAmiLetters()：記看完，之後回 null；重呼叫無害。
- 一般流程、舊存檔：pendingAmiLetters 回 null，不改任何資料。

## 紀錄（沒有新存檔欄位、SAVE_VERSION 不變）
- 既有 rewardMeta.grants 一筆固定鍵 opening:ami-ten，result = { letters, seen }。
- 配套：RewardRules.trimGrants 讓這個鍵不被 200 筆上限擠掉；RewardCommands 寫回時接在當下帳本後面，避免執行中的指令蓋掉它。

## 抽到已在名冊的人（俘虜等）
- 照一般招募處理：自動轉生（rebirthOnDuplicate），isNew=false，不跳分流彈窗。

## 秋季黃巾（不抽十連的起始名冊）
- tests/FirstYearAutoBattleSim 實走：名冊只有六少年；趙雲帶 1～2 位全部 15 組、各 20 種子，教學保護開 300/300、關 300/300。沒改數值。
- 季節只用在戰鬥 HUD，模擬沒另設秋季時鐘。

## 台詞
- 只留鍵，見 i18n-requests/PROG-ten-after-turban-1228b.json；畫面由另一線接（GachaFlowCoordinator 未動）。

## 未處理
- 開場「名將逐一登場」仍是六位宿命名將，打贏前看得到他們；要不要改由企劃決定。
