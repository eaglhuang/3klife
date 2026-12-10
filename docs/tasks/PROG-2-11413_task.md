---
id: PROG-2-11413
title: 戰場單位停步煞停（移動 moveTo 到點前減速）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T18:30:00+08:00
---

# PROG-2-11413 戰場單位停步煞停

## 依據
- 基礎戰鬥手感審計（night-1209/feel-move-attack.md）第二項「停步煞停」：到目標點即切 idle、速度瞬間歸零（UnitPresentationCore.step 原本的到點即停）。
- 使用者裁決：移動要集體走路、有起伏，不能滑；本卡只改停步減速，不動步態與揚塵。

## 範圍
- `assets/scripts/battle/shared/UnitPresentationCore.ts`：moveTo 路徑在剩餘距離小於煞停距離時，依等減速（v² ∝ 距離）降速，步態倍率同步降速，最低保留 10% 再到點。
- `tests/UnitPresentationCore.test.ts`：新增煞停斷言。
- 不碰 SpineGeneralOverlay.ts、i18n、戰場核心規則。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `npm run test:unit` 與 `tests/UnitPresentationCore.test.ts` 通過。
- 巡航速度不變（距離大於煞停距離時倍率與原本相同）。
