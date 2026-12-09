---
id: PROG-2-10969
title: 欠薪徽章新增彙總模式（人數＋最久季數），預設維持最需注意一位
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T08:00:00+08:00
locked_files:
  - assets/scripts/core/economy/PayrollStatusView.ts
  - assets/scripts/ui/components/SalaryArrearsBadge.ts
  - assets/resources/data/payroll-status-ui.provisional.json
  - assets/resources/i18n/zh-TW.json
  - assets/resources/i18n/zh-CN.json
  - assets/resources/i18n/en.json
  - assets/resources/i18n/ja.json
  - tests/PayrollStatusView.test.ts
  - docs/tasks/PROG-2-10969_task.md
notes: 承接 PR #3264（欠薪徽章）。使用者尚未決定顯示口徑，因此以 JSON displayMode 切換：worst（預設，維持原行為）／summary（「N 人欠薪（最久 M 季）」）。
---

# PROG-2-10969 欠薪徽章彙總模式

## 範圍
- `PayrollStatusView.ts`：`displayMode` 參數（worst｜summary，未填為 worst）；summary 模式回傳人數 `headcount`、欠薪最久季數、有人快離職即 danger；0 人隱藏。
- `SalaryArrearsBadge.ts`：有 headcount 時顯示彙總文案。
- `payroll-status-ui.provisional.json`：新增 `displayMode: "worst"`。
- 四語系：新增 `ui.payroll.badge.summary`。
- 單元測試：worst／summary 兩種模式、0 人、1 人、多人、門檻。

## 驗收
- `tests/PayrollStatusView.test.ts` 17 案全過。
- 針對性 tsc 0 錯；全量 tsc、run-cli、compute-gate 待 heavy.lock 釋放後補跑。
