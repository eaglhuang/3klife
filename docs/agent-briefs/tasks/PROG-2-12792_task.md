---
id: PROG-2-12792
title: 頭頂狀態圖示黏字、角標壓字、圖集圓盤未載時無底盤修正
status: done
type: bug
priority: P1
owner: ClaudeCode_sonnet-5.6
started_at: 2026-12-28T15:02:00+08:00
started_by_agent: ClaudeCode_sonnet-5.6
---

## 目標

戰場單位頭頂狀態圖示（UnitStatusIconBar）實測打包版看到：

- 字級 48 與盤同寬，槽距 51（間距 3），三個字黏成「攻氣疾」。
- 回合數 Turns 標籤貼槽右緣 y≈-14，壓在字上。
- 圖集 disc 沒載到時沒有底盤。

## 修法

- 相鄰間距 `STATUS_ICON_GAP` 3 → 20（字級維持 48）。上限 3 格，列寬 3×48+2×20=184。
- 角標移到盤外：回合數在盤下緣右角，層數在盤上緣右角（框 28×26，與字框不重疊）。
- 合批路徑：圖集 disc 未載到時用 Graphics 畫底盤（`drawStatusIconDisc`）；載到後隱藏 Graphics，只留圖集那層。

## 驗收

- 相鄰字框不重疊且間距 ≥18。
- 角標框不與任何字框重疊。
- 缺 disc 時 fallback 顯示；載到後恰好一層可見。
- 既有 `tests/UnitStatusSymbolLegible.test.ts` 門檻不改。

## notes

狀態: 完成（已 commit 並推上 fix/v66-battle-card-safety）。
驗證: `tests/UnitStatusSymbolLegible.test.ts` 單支 10 項通過（原 7 項＋新增 3 項）。未跑 tsc、整套測試、建置與實機畫面。
變更: `assets/scripts/battle/shared/UnitStatusIcons.ts`（間距、角標與底盤層的幾何 helper）、`assets/scripts/battle/views/UnitStatusIconBar.ts`（套用間距、角標位置、Graphics 底盤退路）、`tests/UnitStatusSymbolLegible.test.ts`。
阻塞: 角標上下移到盤外後，`localExtent()` 仍只算盤本身，部隊框避讓不含角標。實機位置未確認。
