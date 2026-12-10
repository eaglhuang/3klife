---
doc_id: doc_task_4732
id: PROG-2-11539
title: 轉蛋機率一致性檢查工具（防止畫面機率與實際抽取對不上）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-10T21:50:00+08:00
notes: 工具與測試完成；對 master 執行結果見 PR 描述。
---

# PROG-2-11539 轉蛋機率一致性檢查工具

## 目的
限定池曾出現「畫面顯示的機率」與「實際抽到的機率」對不起來。本卡只新增一支唯讀檢查工具，讓這類問題在檢查時就被發現，不改任何轉蛋程式或資料。

## 範圍
- `tools_node/check-gacha-rates.js`（新增）：逐池比對標示機率與名冊人數；檢查畫面機率來源是否為獎池 JSON。
- `tests/CheckGachaRates.test.ts`（新增）：假資料驗證各規則，另跑一次真實專案資料確認工具可執行。
- 不接入 compute-gate，不改 gacha 程式與資料。

## 規則
- `TIER_EMPTY_BUCKET`：等階標示機率 > 0，名冊沒有該等階候選 → 錯誤。
- `GROUP_EMPTY_BUCKET`：群組佔比 > 0，群組沒有候選 → 錯誤。
- `SLOT_SHORT`：固定名額不夠抽 → 錯誤。
- `POOL_DROPPED`：獎池 JSON 有寫、載入時被略過 → 錯誤。
- `DISPLAY_NO_REWARD_POOL`：主畫面池對不到獎池定義，畫面機率會退回寫死常數 → 錯誤。
- `DISPLAY_NOT_REWARD_VIEW`：機率視圖沒走 `reward.pools` → 錯誤。
- `RATE_SUM`、`TIER_ZERO_RATE`、`DISPLAY_HARDCODED`：警告。

## 驗證
- `tests/CheckGachaRates.test.ts`：10 項通過。
- 針對工作樹執行 `tsc`：本工作樹沒有 node_modules，僅 6 個 TS2307（找不到 yaml／ajv／typescript 模組）；新增檔案無型別錯誤。

## 備註
- 工具只讀；對 master 執行結果見 PR 描述。
