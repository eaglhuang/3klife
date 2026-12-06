---
id: PROG-2-10943
title: 欠薪徽章接上大廳府庫條；生活鈕註解改為無條件常駐
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T12:00:00+08:00
locked_files:
  - assets/scripts/core/economy/PayrollStatusView.ts
  - assets/scripts/ui/core/TreasuryStatusController.ts
  - assets/scripts/ui/scenes/LobbyScene.ts
  - tests/PayrollStatusView.test.ts
  - docs/tasks/PROG-2-10943_task.md
notes: 玩家視角驗收（PROG-2-10937 清單）指出 SalaryArrearsBadge 沒有呼叫點；本卡掛到 TreasuryStatusController（府庫條正下方，右上錨點）。生活鈕本來就無條件顯示，只修 LobbyScene 的過時註解。畫面未實機驗。
---

# PROG-2-10943 欠薪徽章接上大廳府庫條；生活鈕註解修正

## 依據
- 玩家視角驗收清單 artifacts/playtest-checklist/life-circle-playtest-checklist-1207.md（PR #3262）：SalaryArrearsBadge 無呼叫點，玩家看不到欠薪。
- 大廳左下「生活」鈕程式無條件放置（LifeProtoEntry.install），但 LobbyScene 註解寫「只有 ?lifeProto 才放」，與程式不符。

## 範圍
- `PayrollStatusView.ts`：新增 `rosterArrearsBadgeView`，名冊中挑最需注意的一位（快離職優先，其次欠薪季數多者），無人達門檻則隱藏。
- `TreasuryStatusController.ts`：mount 時建立 SalaryArrearsBadge，右上錨點、top 48（府庫條正下方）；refresh 時更新徽章。
- `LobbyScene.ts`：只改一行註解。
- `tests/PayrollStatusView.test.ts`：名冊徽章三個案例。

## 驗收
- npx tsc -p tsconfig.test.json --noEmit 錯誤 0。
- PayrollStatusView 套件 11 項全過（run-cli）。
- 畫面（812x375 不遮主要按鈕、欠薪字樣實機顯示）尚未驗。

## 狀態
- 進行中（分支 claude-haiku/life-badge-wire-1207，底為 claude-haiku/int-1207）。
