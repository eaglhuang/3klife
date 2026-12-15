---
id: PROG-2-11887
title: 戰法資料盤點：圖示、四語名稱與說明（ja 真日文）、施放音效、施放特效，加資料檢查測試
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T11:30:00+08:00
doc_id: doc_task_11887
---

# PROG-2-11887 戰法資料完整性盤點

## 問題
- 58 筆戰法（`assets/resources/data/master/tactic-library.json`）需逐一具備：圖示、四語名稱與說明、施放音效、施放特效。
- 盤點發現：缺每筆圖示欄位；`summon-militia` 效果說明與類別標籤四語皆缺；17 筆 ja 招式名仍是繁中原文。

## 範圍
- `tactic-library.json`：每筆新增 `icon`，指向既有同類圖示（duel 類 → `battle/action_icon_duel`，其餘 → `battle/action_icon_tactics`），不新增美術。
- `BattleSkillPresentation.ts`：`summon-militia` 加類別 `summon`（召喚）。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：補 `battle.skill_category.summon`、`battle.skill_effect.summon-militia`；ja 招式名 17 筆改真日文。
- 新增 `tests/TacticDataCompleteness.test.ts` 鎖住四樣。
- 不改戰場核心規則、傷害、冷卻數值。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `tests/TacticDataCompleteness.test.ts`、`BattleSkillNames`、`GeneralSkillVfxCoverage`、`TacticSfx` 相關測試通過。
- `compute-gate --profile quick`。

## notes
- 狀態: in-progress
- 變更: 見 PR。
