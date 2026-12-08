---
doc_id: doc_task_4019
id: PROG-2-11121
title: 戰敗結算修正：時限敗不再寫「主動撤退」、敗因與時限文案改四語 i18n、補時限敗測試
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T12:00:00+08:00
---

# PROG-2-11121 戰敗結算修正

## 依據
- 稽核筆記：`C:\Users\User\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_8bc3c992-b413-4577-892e-d200a7c5a80d\battle-defeat-experience-1208.md`（基準 origin/master 7b3e03937）。
- 本卡只做稽核第 1、2、5 項。第 3、4 項（撤退給建議、整備鈕導向、時限同分規則、判定說明位置）需使用者決定，不動。

## 範圍
1. 時限敗敗因列誤寫「主動撤退」：回合用盡落敗時 `retreated` 也是 true，`outcomeReason` 只看 `retreated`。
   - `assets/scripts/core/systems/BattleHighlights.ts`：`outcomeReason` / `buildBattleHighlights` 新增 `timeUp` 參數（預設 false），時限敗不走撤退分支。
   - `assets/scripts/battle/views/BattleUIBridge.ts`：傳入 `data.cause === 'time-up'`。
   - 不改勝負判定、不改時限敗標題與橫幅「撤退」（需使用者決定）。
2. 敗因診斷、下一步建議鈕、時限說明、鳴金文字改走 i18n（`battleTr`，鍵缺譯回繁中）。
   - `assets/scripts/core/systems/DefeatDiagnosis.ts`：`listDefeatReasons` / `diagnoseDefeat` / `defeatDiagnosisLines` / `defeatAdviceLabel` 加 `tr` 參數。
   - `assets/scripts/core/systems/TimeUpJudgement.ts`：`timeUpVerdictLine` 加 `tr` 參數；「戰果」改為「攻下的進度」口語。
   - `assets/scripts/battle/views/BattleUIBridge.ts`：`RETREAT_LOG_LINE` 常數改 `retreatLogLine()` 函式；「敵軍久攻不下，鳴金退兵。」改走鍵。
   - `assets/scripts/shared/ResultDetailSections.ts`：戰況行首表加入三個新行首鍵，非繁中譯文行首才能分到戰況區（原本只認繁中前綴）。
   - `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：只新增 26 鍵，插在 `ui.result.advice` 之後。
   - 「AI」「系統」字樣：新增文案不含。
3. 測試
   - `tests/BattleHighlights.test.ts`：時限敗 + retreated 不列撤退；真撤退仍列撤退。
   - `tests/DefeatDiagnosis.test.ts`：接線字串更新；tr 注入；四語鍵齊全與佔位符一致；禁用字檢查。

## 不做
- 第 3、4 項（見上）。
- 勝負判定、獎勵、數值。
- 不動 BattleVictoryResolver。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `tests/run-cli.ts` 全過（另跑，不靠 npm test）。
- `node tools_node/compute-gate.js --profile standard --agent-feedback` 通過。
- 實機結算畫面需使用者在 Cocos 預覽確認（本卡未實跑）。

## notes
- 2026-12-08 | in-progress | 開工，從 origin/master 7b3e03937 開工作樹 C:\Users\User\worktrees\battle-defeat-fix-1208 | 依稽核第 1、2、5 項實作
- 2026-12-08 | done | tsc 0 錯；run-cli ALL PASS 11958；compute-gate standard 14/14 | 時限敗不列撤退（timeUp 參數）；敗因／建議鈕／時限行／鳴金文案走 i18n 四語（26 鍵，只新增）；戰況行首表補譯文行首；新增測試 | 第 3、4 項未做，待使用者決定；結算實機待 Cocos 預覽確認
