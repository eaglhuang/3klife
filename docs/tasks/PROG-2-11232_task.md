---
id: PROG-2-11232
title: 生活技能 50 項數值補齊：第二批 44 項經驗曲線與效果、config 找不到時改從 catalog 取
status: done
completed_at: 2026-12-08T23:30:00+08:00
completed_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T21:40:00+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
doc_id: pending
---

# PROG-2-11232 生活技能 50 項數值補齊

## 依據
- life-skill-catalog 有 50 項技能，life-skills-config.json 只列 6 項舊技能；LifeSkillCatalog 驗證禁止非舊技能寫進 config。
- 第二批 44 項原本沒有經驗曲線與練習參數，效果數值也是空的。
- 總 PM 裁定：第二批數值放 life-skill-catalog，config 只留舊 6 項。

## 範圍
- `assets/resources/data/life-skill-catalog.json`：44 項非 legacy 技能補 `levelExp`（同舊 6 項曲線 30/120/360/900/2000）、`baseExp`、`hobbyMul`、`energyMul`；`factorEffect.life` 補一項暫定每星增量（依分類）；`combat` 維持空，待戰場專家確認。
- `assets/scripts/core/life/LifeSkillCatalog.ts`：驗證非 legacy 項的曲線與練習參數（長度需等於 maxLevel、遞增、正數、energyMul 四檔）。
- `assets/scripts/core/life/LifeSkills.ts`：新增 `lifeSkillDefs`、`findLifeSkillDef`（config 優先，其餘取 catalog）；`LifeSkillBook` 以全部技能定義練習、升級，缺省參數沿用全域值。`deriveStartSkills` 維持只看 legacy 六項（QLIFE-03 §3）。
- `assets/scripts/core/life/LifeSkillPracticeSave.ts`：技能有效性與升級門檻改走 `findLifeSkillDef`。
- `tests/LifeSkillCatalogPractice.test.ts`（新）：50 項取得到數值、非 legacy 可練、升到第 4 階與第 5 階、legacy 不變。
- `tests/LifeSkills.test.ts`：市井大街與家園節慶兩處斷言改為接受第二批技能（場景承載新增）。

## 不做
- 不動 LifeSkillPracticePanel（另一子代理處理通用練習模式）。
- 不動戰場、傳承、學府相關檔案。
- LifeWorks 的作品技能清單維持 config 六項（作品系統另議）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 生活相關測試套件（Life*／Lineage*／Idle*／Gear*）逐一跑。
- `compute-gate --profile quick`。

## 備註
- 驗證：tsc（tsconfig.test.json）0 錯；生活相關 468 項測試全過；compute-gate quick 5/5。
- 第二批 44 項的 factorEffect.combat 仍空，待戰場專家確認；life 效果為暫定（provisional 旗標未變）。
- deriveStartSkills 仍只看舊 6 項（沿用 QLIFE-03 §3）。
- LifeWorks 作品技能清單與 LifeSkillPracticePanel 未動。
