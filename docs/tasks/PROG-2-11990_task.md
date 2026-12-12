---
doc_id: doc_task_11990
id: PROG-2-11990
title: 市井大街建築上方招牌（單色圖示＋兩字名）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11990 市井大街建築上方招牌

## 依據
- 生活圈市井大街的 17 棟建築缺少辨識用招牌，玩家難以一眼分辨店舖。
- 招牌以既有單色符號部件（q-symbol-groups 圖集）為圖示，不另畫新圖。

## 範圍
- 資料：`assets/resources/data/life-building-signs.json`（每棟街上場景一筆：圖示部件 id＋i18n 名稱 key＋版面樣式）。
- 純邏輯：`assets/scripts/ui/life/BuildingSignModel.ts`（招牌板矩形、圖示與名稱切分、按下縮放、資料檢查）。
- 畫面：`assets/scripts/ui/life/cocos/BuildingSignsPanel.ts`（節點建立、文字、點擊；按下縮小、放開進店、拖出範圍還原）。
- 入口：`assets/scripts/ui/life/cocos/LifeProtoScene.ts` 只加 import、欄位、建立、relayout 共 4 行。
- 文案：`life.sign.*` 四語系。
- 單元測試：`tests/BuildingSignModel.test.ts`。

## 不做
- 馬市（mkt_horse）、糧倉（mil_granary）、市集不是市井大街上的建築，本卡不加招牌。
- 不改 LobbyScene、不改街道版面資料。

## 驗收
- `tests/BuildingSignModel.test.ts` 通過（rebase origin/master 後重跑）。
- 生活圈相關 i18n 完整性檢查通過。
- 截圖：待截圖（7456 編輯器暫不可用，PR 內註明）。

## 狀態
- 2026-12-12：建卡補正式任務卡檔，PR #4185 持續為 draft。
