---
id: PROG-2-12379
title: 大地圖手機比例按鈕與城市名放大
status: in-review
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T23:30:00+08:00
doc_id: pending
---

# PROG-2-12379 手機按鈕與城市名

## 依據
- 總 PM 12/16：手機比例下四顆鈕畫出來只有約 16 點高、字太小；放大到約 32～36 點高、字約 14 點，城市名一併檢查；電腦維持原樣。

## 範圍
- `WorldMapTopBar.ts`：`buttonMetrics`、`cityLabelBoost`（每點設計單位換算；電腦回原尺寸）。
- `WorldMapPanel.ts`：換版時重畫四顆鈕並調字級；依倍數放大城市名。
- `WorldMapCityLayer.ts`：`setLabelBoost`，名字避讓照舊（變大後低優先的名字自然隱藏）。
- 測試 2 條。

## notes
- 2026-12-16 | in-review | 測試待跑／PR 待開
