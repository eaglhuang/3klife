---
id: PROG-2-11329
title: 美女大會（每年一季各國女將比才藝）純邏輯＋天下大勢 beauty_show 接入
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T08:34:00+08:00
doc_id: pending
---

# PROG-2-11329 美女大會（BeautyShowContest）

## 依據
- 使用者本人 12/09 早上裁定：各國派女將比琴、棋、書、畫、舞等生活技能；每年一次；贏了提高名望與外交，可結緣。

## 範圍
- `assets/scripts/core/systems/BeautyShowContest.ts`：純邏輯（不依賴 cc）。各國挑一位女將（只看 female，取技能總和最高者）；玩家可選擇參加；分數 = 技能等級 × 權重 + 隨機（同種子同結果）；排名後給名望與對玩家邦交效果；前 bondMaxRank 名給結緣旗標。少於兩位參賽者或無他國女將時整場略過。
- `assets/resources/data/world-stage/beauty-show.json`：季、項目、權重、隨機幅度、名次獎勵、邦交增減、結緣名次，全部在 JSON。
- `assets/resources/data/world-stage/world-event-strings.json`：新增 `world.beauty_show.annual.headline`（四語系）。
- `assets/scripts/core/systems/WorldStageDirector.ts`：可選輸入 `beauty`（名冊與玩家女將）；美女大會季（autumn）在 directWorldStage 內帶出一件 beauty_show 事件，效果寫在事件 effects，佔一件季事件名額。未給名冊則不辦。
- `assets/scripts/core/systems/RivalWorldEvents.ts`：WorldEvent 加選填欄位 `bondOpportunity`（只是旗標）。
- `tests/BeautyShowContest.test.ts`：同種子相同、無女將國家跳過、玩家參加與不參加、結緣旗標、季度事件接入。

## 不做
- 未改 GameSession.ts（名冊來源與玩家選人 UI 由接線端處理，本卡只提供 `beauty` 輸入）。
- 未改傳承檔；結緣只輸出旗標。
- 無畫面；畫面另開卡。

## notes
- 驗證：npx tsc -p tsconfig.test.json --noEmit 錯誤 0；針對性測試 BeautyShowContest＋WorldStageDirector 共 15 項全過；compute-gate quick 5/5 通過。
- 全量 run-cli 以 PR 上 CI 為準。
- 結緣只輸出旗標 bondOpportunity，未改傳承檔。
- 接線待辦：GameSession 尚未傳入 beauty 名冊與玩家女將（需由接線端從 generals.json 的 gender 與生活技能組出 BeautyCandidate），也尚無玩家參加選擇 UI。
