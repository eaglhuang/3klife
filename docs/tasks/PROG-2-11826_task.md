---
id: PROG-2-11826
title: 學府圖鑑進度與缺口提示（純函式，不接畫面）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-11T23:05:00+08:00
doc_id: pending
---

# PROG-2-11826 學府圖鑑進度與缺口提示（純函式，不接畫面）

## 依據
- `academy-fun-proposals-1212.md` 第 6 題「圖鑑進度與缺口提示」（P1）。

## 範圍
- `assets/scripts/core/systems/nurture/AcademyCollectionProgress.ts`：純函式（不依賴 cc、不讀存檔、不接畫面）。
  輸入：已觸發的事件、連鎖、成就、稱號，加上各類別的總目錄。
  輸出：各類別 `{owned,total,percent}`，以及最接近完成的 3 個缺口提示鍵。
- `assets/resources/data/academy-collection-hints.json`：每類缺口提示文案，四語系（zh-TW／zh-CN／ja／en），en 為真正英文。
- `tests/AcademyCollectionProgress.test.ts`：完成百分比、交集計數、排序、提示鍵、四語系齊全與 en 不含 CJK。

## 驗收
- 單元測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；compute-gate quick 通過。

## 待裁定
- 無。畫面接線另案。

## notes
- 2026-12-11 | in-progress | 上鎖 PROG-2-11826，開始實作 | 無
- 2026-12-11 | done | 純函式＋四語系提示 JSON＋7 項測試全過；tsc 錯誤 0；compute-gate quick 5/5 通過；未接畫面 | 無
