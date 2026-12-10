---
doc_id: doc_task_3799
id: PROG-2-10914
title: NPC 買家季末採購掛單（接季報一行）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:40:00+08:00
---

# PROG-2-10914 NPC 買家季末採購掛單（接季報一行）

## 依據
- PR #3241 已讓武將成品掛單並扣貨；PR #3233 已有 `market.list.sell` 與成交分帳。
- 掛單沒有買家：掛了沒人買，也沒有入口呼叫 `market.list.sell`。

## 範圍
- `assets/scripts/core/economy/NpcMarketBuyer.ts`（新，純函式）：`parseNpcMarketBuyParams`、`planNpcMarketPurchases`（單價低者先、同價先掛先賣、件數／金額／筆數上限、行情上限乘物價係數、自買與已成交略過）、`seasonEndNpcBuyLines`（季報一行，0 筆不產生）。
- `assets/resources/data/npc-market-buyer.provisional.json`（新，數值全部暫定，附 `_comment`）。
- `assets/scripts/core/managers/GameSession.ts`：`planSeasonEndNpcBuys(api)`，規劃後把 NPC 買方付款池設為本季採購額，逐筆經 `market.list.sell` 成交，回傳筆數與金額。沒綁共用 API 時不採購。
- `assets/scripts/ui/scenes/LobbyScene.ts`：換季流程最小插入（季末掛單之後，兩行＋一行 import）。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：新增 `ui.listing.npcBuy`（一行）。
- `tests/NpcMarketBuyer.test.ts`（新）：11 案。

## 未涵蓋
- NPC 市民數目前用參數 `defaultCitizenCount`，沒有接人口來源。
- 物價係數目前為參數 `priceFactor`（1.0），沒有接 `market-price-fluctuation` 的當季倍率。
- NPC 付款池是「本季採購額注入、成交後歸零」的設計，等於 NPC 世界外部資金來源，不動玩家資產；PM 需裁決是否接受。
- 採購只能整筆成交（`market.list.sell` 不拆件）。
- 大廳換季與季報畫面未實機驗。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯誤。
- `tests/NpcMarketBuyer.test.ts` 11/11 通過。
- compute-gate quick 4/4 通過。
- run-cli 全量：15 項失敗，全數為稀疏工作樹缺 artwork／png 圖檔（刀光、貼圖、場景圖等），與本卡無關。
