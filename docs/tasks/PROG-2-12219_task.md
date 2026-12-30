---
id: PROG-2-12219
title: 學府傳承提示（父母已學戰法轉孩子入學起手提示）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-13T11:00:00+08:00
doc_id: pending
---
（已被 2026-12-30 定案取代：傳承看道場兩位師傅，不看父母）

# PROG-2-12219 學府傳承提示

## 依據
- 規格 學府培育機制拆解_賽馬娘對照 §2「傳承提示：傳承師遺留」；先前完全沒有程式。

## 範圍
- 新增 `AcademyLegacyHint.ts`：`legacyHintTacticIds(父母戰法, seed)` 固定挑最多 2 個、排除奧義；`legacyHintCounts`。
- `AcademyAdmission.legacyHintTacticIds`（選填）：併入提示候選，起手提示級數 1（學費折扣沿用既有提示折扣）。
- 設定檔 `academy-legacy-hint.json`；不帶欄位時與舊版相同。無新增畫面文字。

## 交給 flowguard
- 入學呼叫 `createAcademySnapshot` 前，用父母（傳承者）已學戰法呼叫 `legacyHintTacticIds(parentTactics, childId)`，結果放進 admission.legacyHintTacticIds。
- 入學畫面若要顯示「師承提示」文案，走 i18n-requests。
