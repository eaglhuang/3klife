---
id: PROG-2-10998
title: 欠薪送禮安撫（府庫生活成品送禮回復忠誠，含說明面板入口）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T12:00:00+08:00
doc_id: doc_task_3902
---

# PROG-2-10998 欠薪送禮安撫

## 依據
- PM 設計裁定（12/07）：禮物＝府庫庫房裡的生活成品（沿用 life product 表，不新增物品）；忠誠回復 ＝ 成品單價 ÷ 50 取整，夾在 1～5；每位欠薪武將每季最多收一次；送出的成品從庫房扣除，先驗庫存；不產生金（守恆）。
- 基底：PR #3302（claude-haiku/newbie-quickfix-1207）的欠薪徽章白話說明 ui.payroll.badge.help。

## 範圍
- 純邏輯：`core/economy/PayrollGiftRule.ts`（忠誠計算、驗證順序、每季一次、守恆、存檔正規化）。
- 參數：`resources/data/payroll-gift.provisional.json`（divisor 50、min 1、max 5）。
- 存檔：`payrollGiftLog`（武將 id → 最後收禮季）進 PlayerSaveService 快照型別、正規化，並加入 server sync06 白名單 SYNC_PATCH_ROOT_KEYS。
- GameSession：`giftPayrollRelief(generalId, goodId)` 先讀庫存、驗證，再經 item.consume 扣貨，成功後才加忠誠與寫送禮紀錄；不動府庫黃金。
- 畫面：SalaryArrearsBadge 點擊改開 `ui/components/PayrollGiftPanel.ts`（頂部白話說明＋送禮入口：先選成品、再點欠薪武將）。
- 四語系 `ui.payroll.gift.*`（12 鍵）。

## 驗收
- `tests/PayrollGiftRule.test.ts`：忠誠公式、參數檢查、正常送禮、驗證順序、同季重送拒絕、下一季可送、守恆、舊檔缺欄位、四語系鍵與佔位符一致。
- tsc 測試型別錯誤 0；run-cli 通過；compute-gate quick 通過。
- 未做：Cocos 編輯器實機畫面驗收（依規定不建置）。

## 狀態與證據
- 純邏輯與測試：定向測試通過（PayrollGiftRule 10 項、NewbieQuickfix1207 3 項）。
- 全量：tsc 測試設定 0 錯誤；run-cli PayrollGiftRule 全過（整體 17 項既有失敗，與本卡無關）；compute-gate quick 4/4。draft PR #3325。

## 待裁定
- 無。
