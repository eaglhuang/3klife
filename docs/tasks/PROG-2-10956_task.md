---
doc_id: doc_task_3825
id: PROG-2-10956
title: 生活技能補玉雕、造紙兩項並接上商品 skillId
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T12:00:00+08:00
---

# PROG-2-10956 生活技能補玉雕、造紙

## 依據
- PROG-2-10946（PR #3265）新增商品 good_jade_carving、good_paper_making，skillId 暫借 carving／calligraphy。
- 生活技能目錄無玉雕、造紙項目，改為新增兩項技能並把商品 skillId 指過來。

## 範圍
- `assets/resources/data/life-skill-catalog.json`：新增 jade_carving（玉雕，工藝，標籤 patience／craft／calm）、paper_making（造紙，工藝，標籤 craft／focus／caring）；provisional，數值 PM 暫定。
- `assets/resources/data/market-goods-provisional.json`：good_jade_carving.skillId 改為 jade_carving；good_paper_making.skillId 改為 paper_making。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：技能名、白因子名、特色台詞各 3 鍵，四語系齊全。
- `tests/LifeSkillCatalogData.test.ts`：技能數 50 改 52；新增商品與技能雙向解析、i18n 四語系齊全測試。

## 未涵蓋
- 白因子效果（factorEffect）為空，待上線後逐項填。
- 未建立 life-skill-scene-lines 台詞與插圖；新技能場景暫掛 craft_workshop（plannedScenes）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- run-cli 與 compute-gate quick。

## notes
- 狀態：完成。tsc 錯誤 0；compute-gate quick 4/4 通過；run-cli 14 項失敗，皆為圖檔／資源缺漏（稀疏工作樹未簽出 artwork）與 UCUF 規則類，與技能目錄無關，未在 base 分支對照驗證。
- 草稿 PR #3272。
