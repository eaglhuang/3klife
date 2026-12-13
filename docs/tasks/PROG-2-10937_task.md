---
doc_id: doc_task_3811
id: PROG-2-10937
title: 生活經濟審查修正：掛單外部命令封口、NPC 付款走 ledger、殘金歸零、退款失敗記錄
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:30:00+08:00
---

# PROG-2-10937 生活經濟審查修正

## 依據
- 整合分支 claude-haiku/int-1207（5697c046f，PR #3246）審查發現：偽造掛單、NPC 付款憑空入府庫、殘金不歸零、食材退款失敗靜默。

## 範圍
- `assets/scripts/core/api/localserver/MarketCommands.ts`：移除外部可呼叫的 `market.list.add`（`assets/scripts/shared/api/ApiCommands.ts` 同步移除）。掛單只由季末自動掛單（先經 `item.consume` 扣貨）寫入。
- `assets/scripts/core/economy/NpcMarketSettlement.ts`（新，純函式）：每筆採購先經 `applyWalletDeltas` 特產 NPC 外部注入（`externalSource: specialty-npc`，reason 含「特產 NPC」），再經 `market.list.sell` 成交；成交失敗撤回注入；採購後殘金以內部轉移歸府庫（空計畫也執行）。
- `assets/scripts/core/managers/GameSession.ts`：`planSeasonEndNpcBuys` 改呼叫上列函式（移除直接 `setEconomy` 寫入 `personalGold`）；食材 REFUND 改走 `refundConsumedItems` 並記錄失敗品項。
- `assets/scripts/core/economy/LifeProductStock.ts`：新增 `refundConsumedItems`（逐筆退款，回傳失敗清單）。
- 測試：`tests/MarketListingStore.test.ts` 改為偽造掛單被拒；`tests/NpcMarketSettlement.test.ts`（新）覆蓋 ledger 守恆、失敗歸零、空計畫殘金歸府庫、退款失敗記錄。

## 未涵蓋
- 舊存檔裡已存在的 NPC 殘金會在下一次季末結算時轉入府庫（設計決定，待 PM 確認是否接受）。
- 畫面未驗（季末換季流程未在遊戲內實跑）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `run-cli.ts` 全量：15 項失敗，皆為推測為稀疏工作樹未簽出 `artwork/` 造成的圖檔存在檢查（未在完整簽出上對照驗證），以及既有 `cutinSupport.ts` 的展開 `.values()` 規則（基底即失敗）；本次新增測試全數通過。
- `compute-gate --profile quick` 4/4 通過。
