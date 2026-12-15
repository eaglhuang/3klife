---
id: PROG-2-11302
title: 宿命開局後最高稀有度新武將說 recruit_intro
status: in-review
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T15:20:00+08:00
doc_id: pending
---

# PROG-2-11302 宿命開局後最高稀有度新武將說 recruit_intro

## 依據
- PROG-2-11286（#3557）已在大廳十連接上 recruit_intro，但新手開場宿命池（DestinyOpeningController、LobbyOpeningPanels）開局後沒有招募台詞。

## 範圍
- `assets/scripts/ui/core/LobbyOpeningPanels.ts`：宿命池按確定開局後，用 `topRarityGeneralId` 挑本輪十位中稀有度最高的一位，經 `loadRecruitLine(..., 'recruit_intro')` 取句，以 toast 顯示（宿命池收掉之後才顯示）。取不到句子或來源拋錯時不顯示，原有登場台詞照常。
- 可注入 `recruitIntroLine`／`showToast` 埠；未提供時用 `services()` 的台詞來源與 `SHOW_TOAST`。
- `tests/LobbyOpeningPanels.test.ts`：最高稀有度挑選與呼叫次數、toast 順序在關池之後、取不到與拋錯時不出 toast。

## 不做
- 未改 LobbyScene.ts（由 PROG-2-11201 持有）。
- 未改四語系 i18n 主檔；台詞文字來自 recruit-lines 情境檔。
