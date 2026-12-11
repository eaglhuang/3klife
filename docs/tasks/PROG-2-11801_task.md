---
doc_id: doc_task_11801
id: PROG-2-11801
title: 異族事件性格係數差異化（資料調整＋資料檢查測試）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T12:00:00+08:00
---

# PROG-2-11801 異族事件性格係數差異化（資料調整＋資料檢查測試）

## 目的
- 讓南蠻、羌、烏桓、鮮卑等外族的季事件性格傾向有明顯差異（好戰、掠奪、重信、謹慎）。
- 數值依 PM 授權由戰場專家設計（不改程式、不改戰場核心規則）。

## 範圍
- `assets/resources/data/world-stage/world-event-catalog.json`：調整五筆外族事件（barbarian）的 `personalityCoef`。
- `tests/TribeVarietyData.test.ts`：資料檢查測試，確認各族係數在 -1～1、各族主導軸互異、彼此向量距離足夠。
- 測試由 run-cli 自動掃描 `create*Suite` 註冊，不需改 run-cli.ts。

## 不做
- 不新增外族勢力、不新增事件（山越目前資料與程式皆無此部族，需先裁決）。
- 不改程式碼、不改戰場核心規則、不改 `NATION_DEFS`。

## 狀態與證據
- 實作：`world-event-catalog.json` 調整四筆外族事件係數：南蠻邊境騷擾好戰（aggression 0.9、caution -0.5）；羌索貢重利（greed 0.9、aggression 0.7）；烏桓騎兵襲擾改謹慎重義（caution 0.7、honor 0.4）；鮮卑皮毛使者重信（honor 0.6）。數值依 PM 授權由戰場專家設計。
- 未做：山越、羌等部族在資料中僅 QIANG／WUHUAN 代號，山越無對應部族，需另裁決才新增。
- 測試：`tests/TribeVarietyData.test.ts` 5 案全綠（單獨執行）；WorldEventCatalog、LordPersonalityData 仍綠；tsc 測試設定 0 錯；compute-gate quick 5/5。
