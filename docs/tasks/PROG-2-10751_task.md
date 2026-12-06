---
id: PROG-2-10751
title: 季報奇遇選項先講得失（白話預告）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-05T12:30:00+08:00
doc_id: pending
---

# PROG-2-10751 季報奇遇選項先講得失（白話預告）

## 依據
- 使用者決定（選擇題）：季報的市井奇遇每個選項下方先寫一句「大概會花什麼、得到什麼」。
- 規格來源：三國季報動態合成與市井奇遇微抉擇狀態機規格書.md (doc_spec_1171)。

## 範圍
- `assets/scripts/core/systems/CityEncounterPreview.ts`（新）：`cityEncounterEffectPreview(effect, lookup?)`，由選項 effect 推導白話句，只說方向、不寫數字，不改資料。
- `assets/scripts/ui/core/SeasonChroniclePopupController.ts`：待抉擇時兩個選項各一行預告（取代手寫 note）；`preview` 依賴可注入，未給時用 zh-TW 預設。
- `assets/scripts/ui/scenes/LobbyScene.ts`：注入 i18n 查表。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：`season_chronicle.preview.*` 13 個 key。
- `tests/CityEncounterPreview.test.ts`（新）：推導、查表、季報版面單元測試。
- 未做：戰鬥造成木材減少的季報說明（目前程式內沒有戰鬥扣木材的路徑，戰鬥只會增加木材）。

## 驗收
- 單元測試全套通過（11698 passed，0 failed）。
- tsc tests 0 錯。
- 截圖（另派）：季報彈窗、待抉擇狀態，確認兩選項下各一行預告與持有量行不被遮住。

## 注意
- 與 #3134（SeasonChroniclePopupController、SeasonEventPopupController 換窗佇列）與 #3132（SeasonChroniclePopupController）可能衝突，衝突主要在 `seasonChronicleView` 與 deps 介面。

## 狀態
- 完成於草稿 PR（見 PR 描述）。
