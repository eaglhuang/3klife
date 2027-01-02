---
id: PROG-2-12129
title: 傳承因子世代表進學府存檔並接上結業傳承（邏輯層）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-12T19:10:00+08:00
doc_id: pending
---
（已被 2026-12-30 定案取代：傳承看道場兩位師傅，不看父母）

# PROG-2-12129 傳承因子世代表進學府存檔並接上結業傳承

## 依據
- #4230（PROG-2-12058）世代累積純邏輯；缺口：世代表未存檔、applyFactorGeneration 無正式呼叫端。

## 範圍
- `AcademyStateSnapshot.factorGenerations`（缺值＝舊檔＝第 1 代），`normalizeAcademySnapshotP2` 讀回時丟壞項。
- `settleAcademyGraduation` 在父母因子傳承後呼叫 `applyFactorGeneration`，世代表寫進結算後快照；結果放 `factors.generation`。
- 傳承來源 `AcademyFactorInheritanceSource.generations`（選填）。
- 不碰 AcademyFlow 三檔與 LobbyScene、不接畫面。

## 驗收
- 連三代、存檔、讀檔後第 3 代加成仍觸發的測試通過；CI 全綠後合併。

## 追加（總 PM）
- 快照加 `surnameFromId`／`surnameOriginId`／`primaryOriginId`，舊檔缺值為 undefined；純函式 `resolveHeirOrigin`（承姓者出身 → 主傳承者出身 → undefined）在 `AcademyHeirOrigin.ts`。

## 交給 flowguard
- 結業時呼叫 `settleAcademyGraduation` 的 `inheritance` 要帶：各來源 `generations`（取自父母快照 `factorGenerations`）、`surnameFromId`、`surnameOriginId`、`primaryOriginId`；結算後的 `result.snapshot` 存回即可。
