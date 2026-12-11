---
doc_id: doc_task_11819
id: PROG-2-11819
title: 新增山越部族外族事件（資料調整，依總 PM 12/12 裁決）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11819 新增山越部族外族事件（資料調整）

## 目的
- 依總 PM 12/12 裁決，新增山越部族（tribeId `SHANYUE`），只改 JSON 與資料測試。
- 係數比照南蠻（同量級、同 baseWeight 與效果），地形偏好設為山地。

## 範圍
- `assets/resources/data/world-stage/world-event-catalog.json`：新增一筆 `barbarian_shanyue_mountain_raid`（kind barbarian，tribeId SHANYUE）。
- `assets/resources/data/world-stage/world-stage-tuning.json`：`tribeNations` 加 `SHANYUE`。
- `assets/resources/data/world-stage/world-event-strings.json` 與 `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：headline 四語系（ja 為真日文）。
- `tests/TribeVarietyData.test.ts` 涵蓋山越；`tests/WorldEventCatalog.test.ts` 的 TRIBES 清單加入 SHANYUE。

## 不做
- 不改 TS 程式、不改 `NATION_DEFS`、不改戰場核心規則。

## 狀態與證據
- 裁決來源：總 PM 12/12 裁決「新增山越部族，只改 JSON」。PR 內註明「依總 PM 12/12 裁決」。
- 承接 PROG-2-11801 「未做：山越」一項。

## 實作與證據
- 新增 `barbarian_shanyue_mountain_raid`（tribeId SHANYUE）：baseWeight 與效果比照南蠻；personalityCoef 為 cunning 0.9、caution -0.5（量級比照南蠻，主導軸改為 cunning，因測試要求各部族主導軸互異）；preferredTerrain mountain。
- `world-stage-tuning.json` tribeNations 新增 `SHANYUE: ["wu"]`（山越居於吳地，暫定歸屬吳，待確認）。
- headline 四語系（zh-TW／zh-CN／en／ja，ja 為真日文）寫入 world-event-strings.json 與 i18n 四檔。
- 測試：TribeVarietyData 新增山越案例（13 案中 TribeVarietyData＋WorldEventCatalog 全綠）；tsc -p tsconfig.test.json 0 錯；compute-gate quick 5/5。
- 依總 PM 12/12 裁決。
