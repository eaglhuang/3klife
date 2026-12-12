---
id: PROG-2-11936
title: 圖鑑缺口新增 6 個可收集成就（資料＋判定測試，不接畫面）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-12T12:40:00+08:00
doc_id: pending
---

# PROG-2-11936 圖鑑缺口新增 6 個可收集成就

## 依據
- 圖鑑缺口（#4063，PROG-2-11826 `AcademyCollectionProgress`）的收集類別含「成就」。本卡新增 6 個可收集成就。

## 範圍
- `assets/resources/data/academy-achievements.json`：新增 6 筆成就（既有條件型別，四語系含真英文與日文）：
  three_graduations、five_graduations、three_graduated_schools、four_s_schools、first_ring、mentor_bond_quarter。
- `tests/AcademyAchievements.test.ts`：總數 30→36；新增判定測試（達標解鎖、差 1 不解鎖）。

## 驗收
- 定向測試 AcademyAchievements、AcademyAchievementSettle 通過。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。

## 待裁定
- 無。畫面接線另案。

## notes
- 2026-12-12 | in-progress | 保留卡號並上鎖，開始實作 | 無
