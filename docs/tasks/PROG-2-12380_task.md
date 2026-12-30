---
id: PROG-2-12380
title: 大地圖 Q 頭載入中不出現彩色方塊
status: in-review
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T23:50:00+08:00
doc_id: pending
---

# PROG-2-12380 Q 頭載入中方塊

## 依據
- 總 PM 12/16：7c 季末演出中出現紅色方塊頭。原因：frameFor 載入中回 null，播放器與演出層退成彩色方塊且之後不換。
- 要求：載好立刻換真臉；演出開始前先等臉最多 1 秒；等不到用旗色圓＋姓氏；永遠不出現方塊；連播測試。

## 範圍
- QHeadView.setBadge；WorldMapAnimPlayback（待換清單）；SeasonShowLayer（預載、最多等 1 秒、待換）；WorldMapQFaces（surnameFor、settled）。
- 測試 tests/WorldMapFaceFallback.test.ts。

## notes
- 2026-12-16 | in-review | 單元測試通過；未做實機／瀏覽器畫面驗證
