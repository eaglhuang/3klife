---
id: PROG-2-11410
title: 恐懼狀態上身補減益分組視覺（STATUS_DEBUFF_VFX_GROUP fear）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T22:00:00+08:00
doc_id: pending
---

# PROG-2-11410 恐懼狀態上身補減益分組視覺

## 依據
- 基礎戰鬥手感審計 2026-12-09（side-session-notes/night-1209/feel-cast-buff.md 第二節、第四節第 1 項）：fear（恐懼，PROG-2-10253）為 debuff，上身有 debuffGained 音效，但 STATUS_DEBUFF_VFX_GROUP 無 fear 條目，上身沒有減益視覺。
- `EXTRA_TACTIC_VFX_RECIPES.weaken` 註解已寫明「虛弱／恐懼：灰紫下沉箭頭＋冷汗滴落」，本卡只把表補齊，不新增配方、不新增圖集。

## 範圍
- `assets/scripts/battle/shared/TacticVfxExtraGroups.ts`：`STATUS_DEBUFF_VFX_GROUP` 新增 `fear: 'weaken'`。
- 測試：`tests/` 內新增或擴充既有單元測試，斷言 fear 上身會解析到 weaken 分組，且該分組有配方與音效。

## 不做
- 不新增分組、不改配方數值、不動音效檔、不碰 i18n 四檔、不碰戰場核心規則。
- 不改 BattleAudio.ts（音效漂移屬 master 已處理項目）。

## 驗收
- tsc -p tsconfig.test.json 0 錯；單元測試通過；compute-gate standard。
- 手感實機（畫面是否出現）未驗證，列為待辦，PR 內說明。

## notes
- 狀態: 完成（草稿 PR）；tsc 0 錯、單元測試 13285 通過、compute-gate standard 16/16。
- 減少動態：沿用 weaken 既有配方，本卡不新增動態路徑，不影響 reduce-motion 設定。
- 手機記憶體：不新增圖集、不新增節點池，重用既有 weaken 粒子。
