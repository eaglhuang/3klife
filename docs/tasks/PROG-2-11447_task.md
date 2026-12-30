---
id: PROG-2-11447
title: 停步起伏平滑收回（SpineGeneralOverlay 停止時起伏不瞬跳）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T23:00:00+08:00
doc_id: pending
---

# PROG-2-11447 停步起伏平滑收回

## 依據
- 審計筆記 `night-1209/feel-move-attack.md` 一、移動表「停止時起伏」列：walking 為假時 leaderBob 直接歸 0，起伏最多 3.5px 瞬跳。
- 使用者裁決：前進要集體走路起伏，不能用滑的；停步不可出現瞬跳。

## 範圍
- `assets/scripts/battle/shared/MoveFeedback.ts`：新增 `BOB_SETTLE_SEC` 與純函式 `bobSettleFactor`（餘弦緩和 1→0）。
- `assets/scripts/battle/views/SpineGeneralOverlay.ts`：Entry 增加 `bobSettleT`／`bobWalking`／`bobSnap`；停步時起伏依收尾係數收回，帶頭者與隊員都收；減少動態（`loadReduceMotionPref`）時維持瞬間歸零。
- `tests/MoveFeedback.test.ts`：收尾係數的端點、單調性、壞值，以及 60 fps 下相鄰格不瞬跳。

## 不做
- 不碰 `UnitPresentationCore.ts` 與其測試（PR #3682 停步煞停的檔案）。
- 不改步態週期、落腳時機與揚塵。

## notes
- 狀態: 完成。tsc 0 錯誤；npm run test:unit 13379 通過；compute-gate standard 16 閘門全過。實機未跑（待 Cocos 實玩確認收尾看起來順）。
- 相位接續、停步煞停（UnitPresentationCore）仍屬 #3682 範圍。
