---
id: PROG-2-12479
title: 台詞量產 1217 批次：抓放互動台詞 100 位武將資料檔入庫
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-17T18:00:00+08:00
doc_id: pending
---

# PROG-2-12479 台詞量產 1217 批次：抓放互動台詞入庫

## 依據
- 12/17 台詞 Batch 量產（Sonnet，走 Message Batches API，預算上限 30 USD）。
- 抓放互動（抓起、放下、放在店／物品旁、交談、過關）需要每位武將一份台詞資料檔。

## 範圍
- `assets/resources/data/grabdrop/<generalId>.json`：共 100 檔，格式 `{"generalId","lines":{situation:[sentences]}}`，每情境 3 句，8–28 字。
- 本 PR 只新增上述檔案，不改既有檔案，不新增 `.meta`（見 PR 說明）。
- 翻譯不在本卡範圍：另案送翻譯管理員處理（i18n 申請）。

## 驗收
- 100 檔 JSON 可解析，generalId 與 generals.json 對應。
- 字數、禁語（AI、系統、NPC、遊戲等）、簡體字、文言、現代詞檢查通過（程式檢查，見 PR 說明）。

## 備註
- 花費與批次紀錄：`台詞進度-1217.md`（與戰場／生活無關的共用筆記夾，不入 repo）。
