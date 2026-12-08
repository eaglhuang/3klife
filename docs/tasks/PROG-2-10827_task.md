---
id: PROG-2-10827
title: 結算戰報無傷害技能時隱藏「最強技能」列
status: in-review
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-06T11:35:00+08:00
doc_id: pending
---

# PROG-2-10827 結算戰報無傷害技能時隱藏「最強技能」列

## 依據
- 結算戰報重點的「最強技能」列在本場沒有技能造成傷害時仍顯示「本場沒有造成傷害的技能」，屬無效資訊。
- 呼叫端 ResultPopupComposite.setHighlights 接受任意列數，結算窗不需固定行數，因此直接不列該行。

## 範圍
- `assets/scripts/core/systems/BattleHighlights.ts`：無技能傷害時不產生「最強技能」列，其餘列不變（勝敗原因仍為最後一列）。
- `tests/BattleHighlights.test.ts`：無傷害技能情境改斷言兩列（首功、敗因），並確認不含該字樣；omitReason 情境仍為一列。
- 四語系 `ui.result.hl.skill.none` 鍵保留（既有測試仍斷言其存在）。

## 驗收
- 單元測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；compute-gate standard 通過。

## 待裁定
- 無。

## notes
- 2026-12-06 | in-review | tsc 0 錯；run-cli ALL PASS 11371；compute-gate standard 通過（12 筆既有 core→ui 邊界警告非本卡） | 無傷害技能列改為不產生＋測試更新（含 FirstDefeatResultRelief 斷言） | 無
