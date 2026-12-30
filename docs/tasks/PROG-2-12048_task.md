---
id: PROG-2-12048
title: 生活技能專屬玩法第 2 組（灶台與茶酒）六項實作
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T08:31:00+08:00
doc_id: pending
---

# PROG-2-12048 生活技能專屬玩法第 2 組（灶台與茶酒）六項實作

## 依據
- 企劃表 doc_spec_1634 第 2 組：snacks、tofu、pickling、noodles、tea_roast、decoction。

## 範圍
- `assets/scripts/core/life/skillplay/games/` 六個玩法檔，登錄於 `SkillPlayRegistry.ts`。
- `SkillPlayShapes.ts` 新增 14 種向量形狀；LIFEPLAY 四語系新增鍵；企劃表六項改為已實作。
- `tests/LifeSkillPlayGroup2.test.ts`（8 項）、`tests/LifeSkillPlayFramework.test.ts` 同步。

## 驗收
- 單元測試 23 項通過（只跑相關兩檔）；compute-gate quick 5/5。
- 截圖：待截圖（7456 壞）。PR：#4216（draft）。

## notes
- 狀態：已完成，待 PR #4216 框架合併後改接 master。
