---
id: PROG-2-10826
title: 戰報回合行英文仍是中文改走 i18n
status: in-review
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-06T11:30:00+08:00
doc_id: pending
---

# PROG-2-10826 戰報回合行英文仍是中文改走 i18n

## 依據
- 英文介面戰報的「回合更新」行仍是寫死中文模板（BattleUIBridge 回合更新行），英文玩家看到中文。

## 範圍
- `assets/scripts/battle/views/BattleUIBridge.ts`：回合更新行改走 `hlTranslate`（比照同檔戰報重點的 tr 用法），智謀片段走 `battle.log.wisdom`。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：新增 `battle.log.turn`、`battle.log.wisdom` 四語系鍵。
- `tests/BattleTurnLogI18n.test.ts`：四語系齊全、佔位符一致、英日不含中文寫死字、橋接檔不再寫死模板。

## 驗收
- 單元測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；compute-gate standard 通過。

## 待裁定
- 無。

## notes
- 2026-12-06 | in-review | tsc 0 錯；run-cli ALL PASS 11374；compute-gate standard 通過（12 筆既有 core→ui 邊界警告非本卡） | 四語系鍵＋橋接改走 hlTranslate＋新測試 | 無
