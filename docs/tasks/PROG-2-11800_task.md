---
id: PROG-2-11800
title: 戰鬥日誌事件→文字純邏輯測試補強（傷害來源／戰鬥結束／格子寫法／剋制句）
status: done
completed_at: 2026-12-12T13:00:00+08:00
completed_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
started_by_agent: ClaudeCode_claude-opus-5-5
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
---

# PROG-2-11800 戰鬥日誌事件→文字純邏輯測試補強

## 依據
- 總 PM 派工：對戰鬥日誌的事件→文字函式補純邏輯測試，只加測試，不改產品程式。
- 現況：`BattleDamageSourceLabel.ts`、`TroopCounterScripts.ts` 已有測試（PROG-2-9375、9379、9383、11094、11097 等），本卡補上既有測試未涵蓋的事件類型鍵與參數替換。
- 派工提到的 `BattleLogLabel` 在 repo 內不存在，本卡不新增該模組。

## 範圍
- 新增 `tests/BattleLogEventText.test.ts`：
  - `battleEndLogLine` 每個結果值產出的鍵與參數。
  - `battleCellLabel` 傳給翻譯函式的鍵與參數（lane+1、depth），並驗 identityTranslate 的佔位符替換。
  - `battleDamageSourceLabel` 精確代號與前綴代號各自的鍵。
  - `identityTranslate` 佔位符替換與缺參數時的行為。
  - `battle.log.cell` 四語系佔位符數一致。

## 不做
- 不改 `assets/scripts/**`，不碰 BattleUIBridge.ts、SortieDeploy.ts、GameSession.ts。
- 不把 `TroopCounterScripts` 的剋制句改成 i18n 鍵（現為寫死繁中，屬產品改動，另案）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 相關測試 `BattleDamageSourceLabel`、`TroopCounterScripts`、`BattleLogEventText` 通過。
- compute-gate quick。
- 全量 run-cli 以 PR 上 CI 為準。

## notes
- 2026-12-12：開卡上鎖，工作樹 C:/Users/User/worktrees/battle-log-tests-1212。
- 2026-12-12：新增 tests/BattleLogEventText.test.ts（7 案）；相關三套件 21/21 通過；tsc 0 錯；compute-gate quick 5/5。
