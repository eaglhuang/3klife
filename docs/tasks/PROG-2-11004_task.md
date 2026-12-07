---
id: PROG-2-11004
title: 打贏首戰回大廳後「出去逛逛」仍上鎖（戰後舊檔洗掉首戰旗標）與鎖定提示區分
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-07T11:20:00+08:00
doc_id: pending
---

# PROG-2-11004 打贏首戰回大廳後入口仍上鎖

## 依據
- 整合版實跑（int-1207 round 7）：第一場戰鬥大勝回大廳，「出去逛逛」仍有鎖頭。
- 規格：Q版社會總規格書 9.5（第一場戰鬥打完即開放，之後由家臣帶逛一次）；life-street-open.json openSeasonMin = 1，季數不會擋住新局。

## 範圍
- GameSession.load()：本次遊玩已設的首戰旗標不被較舊存檔洗回 false。
- StreetEntry.streetEntryState：上鎖原因分「先打第一場仗」與「季數未到」，提示字各一條（四語系）。
- 「出去逛逛」鈕、「生活」鈕共用同一個狀態與提示參數。

## 驗收
- tests/StreetUnlockAfterFirstBattle.test.ts 先紅後綠；tsc 測試型別 0；run-cli；compute-gate quick。
- 不建置 Cocos、不改戰場檔。

## 狀態與證據
- 根因（程式推定，實機未驗）：大廳每次載入都 session.load()；戰後存檔（recordBattle 尾端才寫）還沒落地就回大廳時，讀到戰前舊檔，把記憶體裡已設的 firstBattleCleared 洗回 false，入口仍上鎖。測試「戰後存檔還沒寫完就回大廳讀到舊檔」先紅後綠重現。
- 修法：GameSession.load 的首戰旗標改為「記憶體已 true 就保持」；新局 startNewGame 仍重置。
- 入口鈕本身的邏輯（旗標 true 時 open、0.4 秒輪詢刷新、回大廳重建）檢查無誤；季數條件 openSeasonMin=1，新局不會擋。
- 提示分流：streetEntryState 新增 lockedReason／lockedHintArgs；新增 life.street_entry.locked_season（四語系）。
- 已知與本卡無關的失敗：run-cli 17 項（稀疏工作樹缺圖檔 15 項、IterableSpreadGuard cutinSupport.ts:99、LifeProtoEntryWiring 與 #3302 的 onEntryTap 不一致）。
- 未驗：實機流程（新局→首戰→回大廳看鎖頭）。
