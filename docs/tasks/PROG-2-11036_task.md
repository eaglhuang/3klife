---
doc_id: doc_task_3918
id: PROG-2-11036
title: 欠薪送禮真實背包路徑整合測試（不啟動 Cocos，GameSession＋item.count／item.consume）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T16:00:00+08:00
---

# PROG-2-11036 欠薪送禮真實背包路徑整合測試

## 依據
- PR #3325（PROG-2-10998，分支 claude-haiku/payroll-gift-ui-1207）自述「item.count／item.consume 真實背包路徑未驗」。

## 範圍
- 新增純 Node 整合測試 `tests/PayrollGiftE2E.test.ts`：GameSession＋createLocalApi＋PlayerSaveService(MemoryStorageAdapter) 真實接線，不啟動 Cocos。
- 驗證 `giftPayrollRelief`：(1) 扣一件、忠誠增量符合 PayrollGiftRule；(2) 同季重送被拒且庫存不變；(3) 庫存不足被拒且忠誠不變；(4) 存讀檔後 payrollGiftLog 仍在、同季仍被拒；(5) 舊存檔缺 payrollGiftLog 可讀、可送禮。
- 欠薪狀態以私有欄位 `_salaryLedger` 注入（欠薪帳只能由季末發薪寫入，整合測試不跑完整季結）。

## 驗收
- `tests/PayrollGiftE2E.test.ts` 5 項＋前置 1 項全過（ts-node 跑 scratch runner）。
- 新檔目標式 tsc 0 錯誤；全量 tsc 因 heavy.lock 被他人占用，待排隊補跑。

## 狀態與證據
- 審查 giftPayrollRelief：item.consume 失敗會回 no-stock 並不動忠誠與紀錄，未發現「扣貨失敗仍加忠誠」之類 bug。
- draft PR #3333（base claude-haiku/payroll-gift-ui-1207）；全量 tsc 0、compute-gate quick 4/4、run-cli 17 項既有失敗（與本卡無關）。

## 待裁定
- 無。
