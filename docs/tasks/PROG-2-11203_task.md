---
doc_id: doc_task_4167
id: PROG-2-11203
title: 戰場減少動態補漏（格子 buff 改靜態呈現、cut-in 畫面震動關閉、震顫歸零改看參數）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T17:55:00+08:00
---

# PROG-2-11203 戰場減少動態補漏

## 依據
- 盤點筆記 sfx-vfx-gaps-1208.md 第二節，逐項以 origin/master fa377e560 查證。

## 查證結果
- 鏡頭震動：EffectSystem.playCameraShake／playHitCameraShake 入口已有 cameraShakeAllowed 守門（PROG-2-11088），筆記的缺口不成立，不改。
- 奧義 cut-in 分鏡圖震動（cutinCore shakeOffset）在減少動態下仍會震：本卡補上。
- 箭釘震顫：目前只有 arrowTrail 會讀 impactShakePx，現行行為無漏；歸零條件改看 impactShakePx > 0，日後新種類不漏。
- 格子 buff 踏入回饋：減少動態下整段不播，本卡改成靜態光環＋倍數字，僅末段淡出。

## 範圍
- `assets/scripts/shared/cutin/cutinCore.ts`
- `assets/scripts/battle/views/AttackVfxPlayer.ts`
- `assets/scripts/battle/views/TileBuffStepFx.ts`
- `assets/scripts/battle/shared/TileBuffStepFxMath.ts`
- `tests/TileBuffStepFx.test.ts`、`tests/UltCutinCore.test.ts`、`tests/ReduceMotionGate.test.ts`
- 不改戰鬥規則。

## 驗收
- tsc -p tsconfig.test.json 0 錯、完整單元測試、compute-gate standard。
- 未做 Cocos 建置與實機畫面確認。

## notes
- 2026-12-08 | 狀態: done（草稿 PR） | 驗證: tsc -p tsconfig.test.json 0 錯、run-cli 12119 全過 3 略過、compute-gate standard（結果見 PR） | 變更: 格子 buff 靜態呈現、cut-in 分鏡震動關閉、震顫歸零改看參數 | 阻塞: 無；未做 Cocos 建置與實機畫面確認
