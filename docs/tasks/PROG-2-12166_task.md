---
id: PROG-2-12166
title: 學府存檔效能（peek 免深拷貝、裁切原地、淺拷貝）與適性旗標舊局相容
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-12T20:10:00+08:00
doc_id: pending
---

# PROG-2-12166 學府存檔效能與適性旗標舊局相容

## 依據
- perfnew H1／H2／M2／M4／M5；codereview27 L5（舊檔不因適性旗標後開而變動）。

## 範圍
- `GameAcademySaveStore.peek()`、`AcademyRecordCache.peek()`；AntiSL 內部讀取改走 peek（`IAcademySaveStore.peek?` 選填）。
- 上限裁切：保護類別 Set 提到模組常數、chronicles 原地一趟剔除。
- `attachLegacySupport`／`attachAncestralStars` 淺拷貝。
- `AcademyStateSnapshot.aptitudeEnabled`：入學時記旗標；舊檔缺值讀入補 false，旗標之後開啟不影響進行中的舊局。
- 未做：M6 SaveSerializer 整棵重建（風險較大，另案）、M3 引擎結構共享。

## 交給 flowguard
- `AcademyFlowController` 的 `_snapshot()` 等只讀處把 `this._store.read()` 改 `this._store.peek()`（唯讀，不可改寫或往外傳）。
