---
doc_id: doc_task_5238
id: PROG-2-11775
title: 學府成就（純邏輯＋四語系文案，暫不接畫面）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-12T10:00:00+08:00
---

# PROG-2-11775 學府成就（純邏輯＋四語系文案，暫不接畫面）

## 目的
- 用成就增加學府的收集動機。

## 範圍
- `assets/resources/data/academy-achievements.json`：20 個成就定義（條件資料＋zh-TW／zh-CN／ja 文字）。
- `assets/scripts/core/systems/nurture/AcademyAchievements.ts`：純函式，輸入結業紀錄，回傳這次新解鎖的成就 id。
- `tests/AcademyAchievements.test.ts`：純邏輯測試。

## 不做
- 不接畫面、不改 Flow 三檔、不改 en.json、不改 i18n 主檔。

## 狀態與證據
- 實作：`academy-achievements.json` 20 筆（zh-TW／zh-CN／ja）；`findNewlyUnlockedAcademyAchievements(record, alreadyUnlocked)` 純函式。
- 測試：`tests/AcademyAchievements.test.ts` 12 案全綠（單獨執行）；tsc 測試設定 0 錯；compute-gate quick 5/5。
- 未做：未接畫面、未改 Flow 三檔與 en.json。全量 run-cli 因本機省 CPU 規則交給 CI。
