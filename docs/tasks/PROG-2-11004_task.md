---
id: PROG-2-11004
title: 打贏首戰回大廳後「出去逛逛」仍上鎖（戰後舊檔洗掉首戰旗標）與鎖定提示區分
status: in-progress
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
