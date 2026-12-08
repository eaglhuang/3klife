---
doc_id: doc_task_4179
id: PROG-2-11200
title: 轉蛋價格統一：名將 150／1500、紅顏改召喚券 1／10（不用靈玉），config／資料／UI 一致並加測試鎖價
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T17:50:00+08:00
---

# PROG-2-11200 轉蛋價格統一

## 依據
- 使用者本人 12/08 選擇題裁決：名將池單抽 150（十連 1500）；紅顏天香池改用券付費，不用靈玉。
- 價格三方衝突盤點：`scratchpad/audit-1208/gacha-pool-data.md` 第 2、3 節第 5、6 項。

## 範圍
1. `assets/resources/data/gacha-config.json`
   - hero-pool（名將池）`singlePullCost` 1000 → 150。
   - support-pool（紅顏池）`currencyType` gem → ticket，`singlePullCost` 160 → 1，`presentation.currency` gems → tickets。
2. `assets/resources/data/gacha-main-pools.json` 已是名將 150／1500、紅顏 券 1／10，不改。
3. 測試：`tests/FemalePoolSpec.test.ts`、`tests/GachaBannerConsistency.test.ts`、`tests/GachaButtonRules.test.ts` 的紅顏靈玉舊斷言改為券；新增價格鎖定測試（主畫面資料、config、UI 固定文字三方一致）。

## 不做
- 不碰 `LocalGachaService` 存檔部分（另有子代理處理）。
- 不新增獨立「紅顏券」貨幣鍵（需動存檔錢包正規化，屬存檔區）；紅顏沿用現有「召喚券」（`tickets`）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- `tests/run-cli.ts` 全過。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。
