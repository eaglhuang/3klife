---
id: PROG-2-11000
title: 換季彈窗統一佇列（純邏輯）＋換季前收起出征子選單
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:30:00+08:00
locked_files:
  - assets/scripts/core/systems/SeasonPopupQueue.ts
  - tests/SeasonPopupQueue.test.ts
  - assets/scripts/ui/scenes/LobbyScene.ts
  - docs/tasks/PROG-2-11000_task.md
notes: 新手缺口報告 2026-12-07 第 (1) 點第 2 項。純佇列（一次一則、固定順序、同種不重複、略過全部只清純資訊類）＋LobbyScene 換季前收起出征子選單。未接線：佇列尚未取代 LobbyScene 既有 callback 鏈；「略過全部」與彈窗關閉鈕 UI 未做。
---

# PROG-2-11000 換季彈窗統一佇列

## 範圍
- `SeasonPopupQueue.ts`：純邏輯佇列，固定出場順序（任務回報 → 季報 → 三國小報 → 決策事件 → 血統 → 典禮 → 吃醋 → 孩子成長），一次只顯示一個，同種不重複，`skipAll()` 只清純資訊類（需要選擇的保留）。
- `LobbyScene.ts`：換季流程出場前呼叫 `_collapseCityHubSubMenu()` 收起出征子選單（季報前、季末小報後）。
- 單元測試：`tests/SeasonPopupQueue.test.ts`（7 案）。

## 未做（需後續卡）
- 把既有 callback 鏈（季報→小報→事件→典禮）改接到佇列。
- 「略過全部」按鈕與季末小報（SeasonNewsPopup，目前點任意處收起）的明確關閉鈕，需要畫面與四語系文字。

## 驗收
- 針對性測試 `tests/SeasonPopupQueue.test.ts` 7 案全過。
- 全量 tsc、run-cli、compute-gate 待 heavy.lock 釋放後補跑。
