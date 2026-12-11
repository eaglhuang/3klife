---
id: PROG-2-11442
title: 女神祈禱壓縮係數放寬（專精玩法不再爆發偏小）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-09T22:00:00+08:00
doc_id: pending
---

# PROG-2-11442 女神祈禱壓縮係數放寬

## 依據
- 12/09 使用者裁定放寬女神祈禱壓縮；PR #3669 的 64 組模擬顯示爆發合計對彩圈次數相關 -0.54。

## 範圍
- `assets/resources/data/academy-goddess-prayer.json`（compression）
- `tests/AcademyGoddessPrayer.test.ts`
- 69 號女神祈禱規則建議與相關規格書壓縮段

## 不做
- 不改介面；不做畫面。

## notes
- 狀態: done | PR: #3716 已合併（eb84f9f00）| 待接線: 無
- 追加裁定（同 PR）：每年都演含結業年；先祈禱再評級；快照加整年累計欄位與 AcademyYearTally.ts 純函式。
- 規格：69 號女神祈禱規則建議檔不在 repo 內，壓縮段寫入培育36回合學府育成規格書 §五。
