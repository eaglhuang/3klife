---
doc_id: doc_task_10901
id: PROG-2-10901
title: 武將成品庫存接季末自動掛單並扣貨
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T02:00:00+08:00
---

# PROG-2-10901 武將成品庫存接季末自動掛單並扣貨

## 依據
- PR #3236 的季末自動掛單以空名單規劃，「武將成品庫存來源未接」且掛單成立時沒有扣貨。
- 成品庫存純邏輯沿用 LifeProductStock（PR #3211 已在本分支基底內）。

## 範圍
- `assets/scripts/core/economy/GeneralProductStock.ts`（新）：武將庫存存讀正規化、組規劃用 TradeGeneral、掛單成立條件（同 id 不重複、扣貨成功才掛）。
- `assets/scripts/core/managers/GameSession.ts`：`_generalProductStock`（存檔欄位 generalProductStock，舊檔缺欄為空）；`itemAuthority` 支援 holder `general`；`planSeasonEndListings()` 改為無參數、非同步，依各武將庫存規劃，掛單成立時經 `item.consume`（holder=general）扣貨；沒綁共用 API 時不掛。
- `assets/scripts/ui/scenes/LobbyScene.ts`：改 `await session.planSeasonEndListings()`。
- `assets/scripts/shared/item/ItemConfig.ts`、`assets/resources/data/item-config.json`：新增 holder `general`（container main，accepts consumable／material）。
- `tests/GeneralProductStock.test.ts`（新）、`tests/ItemInventory.test.ts`（fixture 改為不重複 general holder）。

## 未涵蓋
- 武將成品庫存的入庫來源尚未接：練習成品仍入家庭倉庫；武將庫存可經 `item.grant` 指定 holder=general 寫入，但畫面端沒有呼叫。
- 規劃中的武將「換糧草（grain）」意圖本輪不執行，只掛單。
- 性格未設定的武將不進規劃。
- 大廳畫面與季報實機未驗。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯誤（兩次）。
- compute-gate quick 4/4 通過。
- 針對性測試：GeneralProductStock 5/5、ItemInventory 16/16、ServerSchemaSync06 6/6、SupportCardItems 12/12，MarketListingStore／GeneralAutoListing／LifeProductStock／LifeWireSeason 全數通過。
- run-cli 全量：修前 17 失敗；其中 ServerSchemaSync06（白名單補 generalProductStock）與 SupportCardItems（fixture 避開新 general holder）為本卡造成，已修並重跑通過。其餘 13 項為稀疏工作樹缺 artwork／png 圖檔所致，非本卡範圍。
- 畫面（大廳換季、季報）未實機驗。
