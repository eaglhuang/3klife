---
id: PROG-2-11746
title: 兵種戰場特效接線：騎兵放招接 cast 動作（小兵騎乘包既有 cast）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11746 騎兵放招接 cast

## 依據
- 盤點檔 side-session-notes/.../troop-anim-vfx-gaps-1211.md §三第 4 件（只需程式接線，用既有資源）。
- 已確認 `soldier_cavalry_blue__mount_horse_bay.json` 與 `soldier_cavalry_red__mount_horse_bay.json` 都有 `cast` 動作。

## 範圍
- `battle/shared/UnitPresentationConfig.ts` 的 `cavalrySpineConfig`：騎乘版（mounted）設定 `castClip`（動作 `cast`，回退 `attack_spear`），比照 `mountedConfig` 的寫法。非騎乘版不變。
- 不改兵種數值、時序與戰場核心規則。

## 驗收
- 單元測試：騎乘版騎兵小兵有 castClip 且動作名為 cast；非騎乘版沒有 castClip。
- tsc -p tsconfig.test.json 0 錯；相關測試通過；compute-gate quick。

## 狀態與證據
- 實作：cavalrySpineConfig 騎乘版設 castClip（cast，退 attack_spear）；非騎乘版不設。
- 測試：MountedListWiring.test.ts 新增小兵騎兵 cast 斷言；tsc 0 錯；run-cli 15354 passed；compute-gate quick 5/5。
- 未做：Cocos 實機畫面驗收（依規定不打包）。
