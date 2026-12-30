---
doc_id: doc_task_3802
id: PROG-2-10918
title: 武將每季生活成品入庫（季末先入庫再掛單）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T02:50:00+08:00
---

# PROG-2-10918 武將每季生活成品入庫

## 依據
- PR #3241（武將成品庫存接季末掛單）已讓 generalProductStock 可被季末掛單扣貨，但沒有任何流程替武將產出成品，庫存永遠是空的。
- 成品純邏輯沿用 LifeProductStock（技能→成品對照、itemId 規則）。

## 範圍
- `assets/resources/data/general-product-season.provisional.json`（新）：每季產出參數（minLevel、levelsPerExtra、maxPerSeason、性格加成），數值 provisional，註解說明「不通膨」設計。
- `assets/scripts/core/economy/GeneralProductSeason.ts`（新）：純函式。依等級最高的技能（同級取 skillId 字典序）產出一個品類，數量 = min(maxPerSeason, 1 + ⌊(lv − minLevel) ÷ levelsPerExtra⌋ + 性格加成)；`shouldGrantGeneralSeasonProducts` 同季只入庫一次。
- `assets/scripts/core/managers/GameSession.ts`：`_grantSeasonGeneralProducts(season)` 經 `api.cmd('item.grant', holder=general)` 入庫；由 `planSeasonEndListings()` 在掛單前呼叫（LobbyScene 未改）。`_generalSeasonProductSeason` 存檔欄位 `generalSeasonProductSeason`，舊檔缺欄為 null。
- `assets/scripts/core/services/PlayerSaveService.ts`：存檔型別加欄位。
- `server/schema/sync06-patch-whitelist.ts`：白名單加 `generalSeasonProductSeason`。
- `tests/GeneralProductSeason.test.ts`（新）：有技能產、無技能不產、產量依等級、上限、性格、只取最高級、同季不重複、參數驗證。

## 未涵蓋
- 武將的「等級」只讀 LifeSkillBook 既有等級，沒有額外的每季練習次數門檻。
- 單筆 item.grant 失敗只略過，不重試。
- 畫面（季報、武將庫存顯示）未實機驗；戰場與傳承檔案未動。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯誤。
- `compute-gate --profile quick` 4/4 通過。
- 針對性測試 GeneralProductSeason 7/7、GeneralProductStock 5/5、LifeProductStock 8/8 全數通過。
- run-cli 全量：15 失敗，皆為稀疏工作樹缺 artwork／png 之圖檔存在檢查，與本卡無關（未逐項與基底比對）。
