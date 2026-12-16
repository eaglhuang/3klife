---
id: PROG-2-11941
title: 主將 HP 數字受傷閃紅 0.3 秒（GeneralHpFlash 純邏輯＋UnitRenderer 接線＋測試）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T13:00:00+08:00
doc_id: doc_task_11941
---

# PROG-2-11941 主將 HP 閃紅

## 做法
- 新增 `GeneralHpFlash.ts`（純邏輯：HP 下降才閃、持續 0.3 秒）。
- UnitRenderer 主將 HP 數字掉血時閃紅，連續受傷以最新一次 token 為準。
- 測試：tests/GeneralHpFlash.test.ts。

## notes
- tsc 0、測試通過、compute-gate quick 通過。
