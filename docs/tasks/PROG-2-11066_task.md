---
doc_id: doc_task_3929
id: PROG-2-11066
title: 基礎戰鬥手感打磨 #4 SP 飄字樣式化、#5 同錨點傷害字 Y 錯開純函式
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-07T12:15:00+08:00
---

# PROG-2-11066 基礎戰鬥手感打磨 #4／#5

## 依據
- 側線筆記 `feel-polish-list-1207.md`（12/07 唯讀稽核）第 4、5 項。

## 範圍
- `assets/scripts/core/systems/FloatTextStyle.ts`：新增 `sp_gain` 飄字類型與樣式（字級 30、粗體、金黃、描邊 2）；新增純函式 `floatAnchorStackOffsetY`（第 n 格 −n×24px，3 格循環）。
- `assets/scripts/battle/views/UnitRenderer.ts`：`playSpGainAnimation` 的 SP 字字級、顏色、粗體、描邊改讀 `FLOAT_TEXT_STYLES.sp_gain`，不再寫死 24。
- `tests/FloatAnchorStack.test.ts`：Y 錯開循環、負數與小數安全、sp_gain 樣式。

## 不做的事
- 不改戰場核心規則、不改飄字動畫時長與飛行軌跡。
- #5 純函式未接到 UnitRenderer：`FloatTextSystem` 已以 `FloatStaggerTracker`（PROG-2-9402）對同錨點做高度相依的 Y 錯開（循環 5 格），再加 n×24 會疊加。是否改用本函式取代 tracker 需另行裁定（需動 FloatTextSystem，不在本卡範圍）。

## 驗證條件
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `tests/run-cli.ts` 全過（含 FloatAnchorStack）。
- `compute-gate --profile quick --no-stop` 通過。
- 需實跑確認：SP 字在 812 與桌機的大小與描邊，是否壓到名牌。

## 備註
- 2026-12-07 | 狀態: done | 驗證: tsc 0、run-cli 11901 passed、compute-gate quick 4/4 | 變更: sp_gain 樣式與 UnitRenderer 接線、floatAnchorStackOffsetY 純函式與測試（未接線，見不做的事）| 阻塞: 需實跑 SP 字大小與名牌；#5 接線需裁定是否取代 FloatStaggerTracker
