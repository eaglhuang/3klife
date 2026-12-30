---
id: PROG-2-10996
title: 新手缺口小修四項（首年招募前往、生活鈕上鎖提示、欠薪白話、試玩流程文件更新）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:40:00+08:00
doc_id: pending
---

# PROG-2-10996 新手缺口小修四項

## 依據
- 新手缺口報告（12/07）第 (1) 點前四項與附註：首年目標②「前往」指向上鎖招賢館；生活鈕開局亮著但大街未開；欠薪徽章無白話說明；試玩流程文件「待實測」段過期。

## 範圍
- 首年目標②的 nextAction 改為 gacha（資料檔）。
- 生活鈕在大街未開放時點擊顯示白話提示（四語系）。
- 欠薪徽章點擊顯示白話說明（四語系）。
- docs/web-playtest-flow.md 更新過期的「待實測」段。

## 驗收
- tsc 測試型別錯誤 0；run-cli 通過；compute-gate quick 通過。
- 不實際建置 Cocos。

## 狀態與證據
- 1 首年目標②：year1-goals.json nextAction 改 gacha（轉蛋 tier 1，官職 1 可點）；Year1Goals.test 與 NewbieQuickfix1207.test 鎖住。
- 2 生活鈕：LifeProtoEntry 點擊先查 currentStreetEntryState（與出去逛逛共用），大街未開放時 toast 沿用 life.street_entry.locked_hint（四語系既有），不開空生活層。`?lifeProto=open` 等開發旗標不受影響。
- 3 欠薪徽章：SalaryArrearsBadge 點擊（放開）顯示 ui.payroll.badge.help，數字取欠薪季數與 season-payroll 的 unpaidLoyaltyPenalty（2）；四語系新增。
- 4 docs/web-playtest-flow.md 過期段更新。
- 未做：換季彈窗最多 8 段（M 級，只建議）。

## 待裁定
- 無。
- 「生活」鈕原報告寫會通往大街，實際上生活鈕開的是生活層本身；大街閘門在「出去逛逛」鈕（已有提示）。本卡以生活鈕點擊加同一閘門判斷處理。
