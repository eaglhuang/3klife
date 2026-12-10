---
doc_id: doc_task_3789
id: PROG-2-10897
title: 季末武將自動掛單接上換季流程（季報一行）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T17:16:00+08:00
---

# PROG-2-10897 季末武將自動掛單接上換季流程

## 依據
- PR #3233（掛單儲存、market.list.*、applySeasonEndListings）已完成，但大廳換季流程沒有呼叫季末自動掛單。

## 範圍
- `assets/scripts/core/managers/GameSession.ts`：新增 `planSeasonEndListings(generals)`，依 provisional 參數規劃後經 `applySeasonEndListings` 寫入掛單表。
- `assets/scripts/core/economy/GeneralAutoListing.ts`：新增 `seasonEndListingLines`（0 筆不產生季報行）。
- `assets/scripts/ui/scenes/LobbyScene.ts`：`_advanceSeasonWithSalaries` 內插入三行，新增筆數併進「本季行動」區段。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：新增 `ui.listing.season.added`。
- `tests/GeneralAutoListing.test.ts`：季報行單元測試。

## 未涵蓋
- 武將成品庫存來源未定，大廳目前以空名單規劃（僅商人補位掛單）。
- 掛單尚未扣貨。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯誤。
- `tests/GeneralAutoListing.test.ts` 9/9 通過。
- `compute-gate --profile quick` 4/4 通過。
- 未實機驗證季報畫面。

## notes
- 狀態：完成（PR 草稿）。
- 另留有一筆保留號 PROG-2-10896（reservation-only，同一身份，未使用）。
