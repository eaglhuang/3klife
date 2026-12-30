---
id: PROG-2-12376
title: 大地圖州色疊圖縮成一半（Sprite TRIMMED）與「關閉」保險
status: in-review
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T22:00:00+08:00
doc_id: pending
---

# PROG-2-12376 大地圖疊圖大小

## 依據
- 總 PM 12/16 急件：公開站（手機橫拿約 2.16:1）大地圖中央出現半透明方塊，約地圖寬一半。
- 實查第 7 版：`province_tint` 節點 640×480、地圖 1280×960。Sprite 預設 sizeMode＝TRIMMED，指定 spriteFrame 時節點被改成貼圖原尺寸；疊圖貼圖正好是地圖一半。

## 範圍
- `WorldMapSpriteFit.ts`（新）：`fitSpriteToSize` 設 CUSTOM 並設回節點大小；底圖與疊圖建立時與換圖後都呼叫。
- `WorldMapPanel.hide()`：前面步驟出錯也一定收起面板（「關閉」任何時候都關得掉）。
- `tests/WorldMapSpriteFit.test.ts` 4 條。

## 待裁定
- 右上三鈕「點不到」在 2.16:1 滑鼠實測沒重現（演出中按關閉也能關）；真觸控待驗。

## notes
- 2026-12-16 | in-review | 測試 4/4，PR 待開
