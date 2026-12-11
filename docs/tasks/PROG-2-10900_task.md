---
id: PROG-2-10900
title: 市井市民對話氣泡補 UI_2D 層（同府庫小條問題）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T17:36:00+08:00
doc_id: pending
---

# PROG-2-10900 市井市民對話氣泡補 UI_2D 層

## 依據
- 整合分支 88d7bd265 修了府庫小條節點沒設 UI_2D 層、畫面看不到的問題（掛載時遞迴設 layer）。
- LifeStreetCivilianLayer.ensureBubble 延後建立的 CivilianBubble 節點（含 Text 子節點）同樣沒設層。

## 範圍
- `assets/scripts/ui/life/cocos/LifeStreetCivilianLayer.ts`：mount 後遞迴設 UI_2D；ensureBubble 建立的泡泡節點設 UI_2D。
- `tests/LifeStreetCivilian.test.ts`：純函式測試，鎖住遞迴設層。

## 驗收
- tsc -p tsconfig.test.json 錯誤 0；compute-gate quick 通過。
- 畫面未驗（需真機或截圖）。

## notes
- 狀態：完成純程式部分；tsc 0 錯、compute-gate quick 4/4、LifeStreetCivilian 測試 9/9。
- 變更：mount 後遞迴設 UI_2D；ensureBubble 建的泡泡（含 Text）設 UI_2D；新增 export setLayerRecursive 與單元測試。
- 排查：build 時建的市民、Q 頭、框、頭像節點都在 mount 遞迴範圍內，已覆蓋；只有延後建的泡泡需另設。

## 接線
- 本卡不接 LifeProtoScene（該檔被 PROG-2-10727 鎖住）。
