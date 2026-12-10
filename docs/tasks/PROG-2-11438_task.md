---
id: PROG-2-11438
title: 減益命中特效補減少動態守門（虛弱／恐懼上身）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T23:00:00+08:00
doc_id: pending
---

# PROG-2-11438 減益命中特效補減少動態守門

## 依據
- 靜態審查 PR #3676（feel/fear-debuff-vfx，PROG-2-11410）：`BattleUIBridge._onBuffApplied` 上身時呼叫 `unitRenderer.playTacticHit`（減益分組特效），沒有「減少動態」把關，玩家開啟減少動態仍會播虛弱／恐懼等減益命中特效。
- 已合併的減少動態守則（PROG-2-11088，tests/ReduceMotionGate.test.ts；PROG-2-11123 單挑演出）的讀法：呼叫處讀 `loadReduceMotionPref()`。本卡沿用同一機制。

## 範圍
- 恐懼獨立一套（使用者裁決，協調者轉達）：`TacticVfxExtraGroups.ts` 新增分組 `fear`（紫色配方、命中動機 `startle`＝頭頂顫抖的紫色驚嚇符號），`STATUS_DEBUFF_VFX_GROUP.fear` 改指向 `fear`；`TacticVfxPlayer.ts` 新增 `hitStartle` 畫法；`data/battle-audio-layers.json` 補 fear 音效與音量。
- `assets/scripts/battle/shared/ReduceMotionGate.ts`：新增純函式 `debuffHitFxAllowed(reduceMotion)`（減少動態時關閉，整段不播；恐懼與虛弱皆適用）。
- `assets/scripts/battle/views/BattleUIBridge.ts`：減益命中呼叫處改為 `if (debuffFx && debuffHitFxAllowed(loadReduceMotionPref()))`。
- `tests/ReduceMotionGate.test.ts`：新增單元測試（純函式真值＋呼叫處原始碼守門）。

## 不做
- 不改 TacticVfxPlayer 的繪製與配方、不新增靜態單閃路徑。
- 不處理持續循環（`loopOffer`，PROG-2-10253 減益持續圖示）與非減益的戰法命中（`playTacticHit` 其他呼叫處），另案評估。
- 不改戰場核心規則、不動音效與 i18n。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯；`npm run test:unit` 通過；`compute-gate standard` 通過。

## notes
- 狀態: 進行中（接續 PR #3676 分支，先合併 origin/master）。
