---
doc_id: doc_task_3843
id: PROG-2-10964
title: /sync/delta 經濟欄位合法品項白名單（未知品項拒收）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T15:00:00+08:00
---

# PROG-2-10964 伺服器合法品項白名單

## 依據
- PR #3275（分支 claude-haiku/sync-whitelist-nested-1207，PROG-2-10957）的 `sync06-economy-nested.ts` 註明「未知品項拒收未做：伺服器沒有品項表」。

## 範圍
- `server/schema/sync06-known-product-item-ids.json`（新）：成品品項 id 清單，由 `market-goods-provisional.json` 的 goods 與 `itemIdPrefix` 推算（與客戶端 `knownProductItemIds` 同規則）。
- `server/schema/sync06-known-items.ts`（新，純函式）：`checkKnownItemIds` 檢查 `marketListings[].itemId` 與 `generalProductStock` 品項 key；清單為空或缺檔時寬鬆退回並警告。
- `server/schema/sync06-patch-whitelist.ts`：`validateSyncPatchPaths` 增加可選第二參數並接入未知品項檢查（未知品項回 400）。
- `tests/ServerSchemaSync06KnownItems.test.ts`（新）：已知通過、未知拒收、寬鬆退回、與成品表漂移檢查。

## 不做
- 不改戰場、傳承、學府相關檔案。
- 不改 `sync.ts` 呼叫方式（使用預設清單）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。

## notes
- 基底：PR #3275 head（`claude-haiku/sync-whitelist-nested-1207`），draft PR base 指向該分支。
