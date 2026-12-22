---
id: PROG-2-12643
title: 教官池新抽卡畫面接線（測試旗標、記憶體版、確認／天井／餘額不足／結果）
status: done
owner: claude-code-sonnet-5-5
created_by_agent: claude-code-sonnet-5-5
started_by_agent: claude-code-sonnet-5-5
started_at: 2026-12-22T13:30:00+08:00
completed_at: 2026-12-22T15:00:00+08:00
doc_id: pending
---

# PROG-2-12643 教官池新抽卡畫面接線

## 依據
PROG-2-12619（#5245 抽卡服務）、PROG-2-12618（#5251 機率說明頁）、docs/academy-instructor-card-spec.md §7 §10。

## 變更
- 新增 core/gacha/InstructorGachaScreen.ts、InstructorGachaPort.ts（純邏輯）；ui/core/InstructorGachaWidgets.ts、InstructorGachaController.ts（畫面）。
- GachaFlowCoordinator：rewardPull 型別放寬、取消靜默。LobbyScene：旗標下接線，其餘不動。
- 旗標 ?instructorGachaTest=1（預設關，關閉時線上教官池行為不變）。不加存檔欄位、不動 SAVE_VERSION、不寫玩家存檔。
- 靈玉讀玩家 gems、教官券讀 mentorTickets，集中在 readInstructorWallet。

## notes
- 狀態: 完成。測試：InstructorGachaScreen、InstructorGachaService、InstructorRatePage 全過；tsc -p tsconfig.test.json 0 錯。未驗證：Cocos 實機畫面（直式/橫式、進度條擺位）。
