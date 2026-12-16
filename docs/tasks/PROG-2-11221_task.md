---
id: PROG-2-11221
title: 生活技能台詞 zh-CN 繁體殘留偵測與門檻測試（master 盤點結果：0 筆殘留）
status: done
completed_at: 2026-12-08T21:00:00+08:00
completed_by_agent: ClaudeCode_claude-haiku-5-5
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T20:30:00+08:00
doc_id: pending
---

# PROG-2-11221 生活技能台詞 zh-CN 繁體殘留偵測

## 依據
- PR #3465 已修 i18n zh-CN.json 與 parts 的繁體照抄。本卡盤點 master 上新進的生活技能台詞 `assets/resources/data/life-skill-lines/zh-CN/*.json`（50 檔）。

## 範圍
- `tools_node/zh-cn-traditional-check.js`（新）：可重用偵測器，列 zh-CN 含繁體專用字的字串數與比例，與 zh-TW 相同者另計；超過門檻 exit 1。
- `tests/ZhCnLifeSkillTraditional.test.ts`（新）：比例低於 1% 門檻。

## 盤點結果
- zh-CN 生活技能台詞 35,250 個中文字串，含繁體專用字 0 筆。
- 與 zh-TW 相同的 498 筆皆為簡繁相同字形的句子（不含繁體字），非殘留。
- 因此本卡不做字形轉換，不動任何既有鍵。
- 反向驗證：對 zh-TW 目錄執行偵測，比例 95.48%、exit 1。

## 不做
- 不碰 `assets/resources/i18n/**`（PR #3465 範圍）與 `tests/ZhCnSimplifiedRatio.test.ts`。
- 不改 `tests/run-cli.ts`（自動掃描註冊）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試通過；compute-gate quick 通過。全量 run-cli 以 PR 上 CI 為準。
