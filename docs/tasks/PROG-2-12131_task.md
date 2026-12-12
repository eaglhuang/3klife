---
id: PROG-2-12131
title: 糧倉換糧改讀 grain-exchange 季節兌換表（只做邏輯，不改畫面）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T19:13:00+08:00
doc_id: pending
notes: 季末食材換糧草改讀 grain-exchange.provisional.json（依剛結束季取 grainBySeason），表缺或該成品無值沿用舊公式；只改邏輯；單元測試 tests/GrainExchangeTable.test.ts（GRAINEX）。
---

# PROG-2-12131 糧倉換糧改讀 grain-exchange 季節兌換表

## 依據
- 兌換表：`assets/resources/data/grain-exchange.provisional.json`（PROG-2-12119，schema `docs/grain-exchange-schema.md`）。
- 現行換糧：`assets/scripts/core/economy/LifeProductStock.ts` `resolveFoodDispositions`；季末結算於 `GameSession._settleFoodStockForSeason`。

## 範圍
- 新增純函式解析兌換表，依成品 goodId 與剛結束那一季取 `grainBySeason`。
- 季末換糧時，表內有該成品即用表值；表缺或格式不符時沿用舊公式（grainValue／fallback）。
- 只改邏輯，不改畫面。
- 補單元測試。

## 驗收
- 相關測試通過；CI 全綠後合併。
- 數值暫定，待 PM 裁決。
