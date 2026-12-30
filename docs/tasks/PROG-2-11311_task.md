---
id: PROG-2-11311
title: 戰場棋盤材質釋放：洪水除錯向量材質快取、initMaterials 重複建立的孤兒材質
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T21:04:00+08:00
doc_id: pending
---

# PROG-2-11311 戰場棋盤材質釋放

## 依據
- 夜間記憶體稽核 `night-1208/memory-leaks.md`（唯讀，對照 origin/master）：
  - 第 1 項：洪水 debug 向量每次 renderState 都 `createFloodDebugVectorMaterial`，clear 只 destroy 節點，材質從未釋放。
  - 第 6 項：`initMaterials` 在 onLoad 與 board-jelly 載入後各跑一次，第一批 17 個材質成為孤兒。
  - 第 8 項：BoardRenderer onDestroy 未釋放 cell 材質。

## 範圍
- `assets/scripts/battle/views/BoardRenderer.ts`
  - 洪水除錯向量材質改為依顏色快取（Map），重用同色材質，onDestroy 統一 destroy。
  - `initMaterials` 重建前把舊的 cell 材質移入待釋放清單，於 `createBoard` 銷毀舊 boardRoot 之後 destroy。
  - onDestroy：先銷毀 boardRoot 與洪水向量根節點，再 destroy 材質。

## 不做
- 不碰格子命中閃光（`playCellImpact`／`finishImpactFx`／`failImpactFx`），該部分由草稿 PR #3540（PROG-2-11250）處理。
- 不改戰場核心規則、不改棋盤視覺參數與洪水向量的幾何。
- 不動 UnitRenderer 材質（另案）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `npm run test:unit` 通過。
- compute-gate standard 通過。
- 草稿 PR，不合併。

## notes
- 2026-12-08 保留卡號、上鎖（ClaudeCode_claude-opus-5-5），依 origin/master 開工作樹 fix/battle-board-material-leak。
- 2026-12-08 完成：tsc（tsconfig.test.json）0 錯；npm run test:unit ALL PASS 12402 passed／3 skipped；compute-gate standard 15/15 通過。PR 為草稿，不合併。
