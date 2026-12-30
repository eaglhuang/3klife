---
id: PROG-2-11723
title: 兵種戰場特效接線：水軍橫掃命中加水花（mep_impact_splat，既有貼圖）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T09:00:00+08:00
doc_id: doc_task_5036
---

# PROG-2-11723 水軍橫掃加水花

## 依據
- 盤點檔 side-session-notes/.../troop-anim-vfx-gaps-1211.md §三第 5 件（只需程式接線，用既有資源，不改數值與規則）。

## 範圍
- `battle/shared/AttackVfxMapping.ts`：水軍（TroopType.Navy）命中在既有刀光閃光之外，多疊一道 `mep_impact_splat` 水花閃光（貼圖已在 vfx_core bundle）。
- 不改兵種攻擊風格、數值、時序與戰場規則。

## 驗收
- `tests/AttackVfxMapping.test.ts`：水軍多一道水花閃光且貼圖路徑存在於 vfx_core；其他兵種閃光清單不變。
- tsc 測試型別錯誤 0；相關測試通過；compute-gate quick。

## 狀態與證據
- 實作：AttackVfxMapping.ts 新增 NAVY_SPLASH_SHOT，水軍 attackVfxFor 多一道水花（既有 mep_impact_splat）。
- 測試：tests/AttackVfxMapping.test.ts 新增水花斷言；AttackVfxMapping／AttackStyle 套件 PASS；tsc -p tsconfig.test.json 0 錯；compute-gate quick 5/5。
- 未做：Cocos 實機畫面驗收（依規定不打包）；水花貼圖觀感待人工在實機看一眼。
- 待裁定：無。
