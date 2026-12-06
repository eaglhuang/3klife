---
doc_id: doc_task_3831
id: PROG-2-10957
title: 伺服器 /sync/delta 白名單補經濟巢狀欄位驗證（掛單、庫存、府庫、錢包、生活技能經驗）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T14:00:00+08:00
---

# PROG-2-10957 伺服器白名單補經濟巢狀驗證

## 依據
- PR #3270（分支 claude-haiku/save-guard-1207，PROG-2-10949）只在客戶端讀檔加了經濟巢狀驗證。
- `server/schema/sync06-patch-whitelist.ts` 仍只驗頂層欄位，客戶端可經 `/sync/delta` 送髒資料（負數、超量、型別錯誤）進存檔快照。

## 範圍
- `server/schema/sync06-economy-nested.ts`（新，純函式）：對 `economy`、`marketListings`、`generalProductStock`、`lifeSkills` 四個根欄位，於 add／replace 的 value 做巢狀檢查。
  - 數字必須有限、非負、不超過 `MAX_AMOUNT`；`count` 類數量必須為整數且不超過 `MAX_COUNT`。
  - 掛單清單長度不超過 `MAX_LISTINGS`；掛單項目需有字串 id／sellerId／itemId，count 為正整數。
  - 規則與客戶端 `EconomySaveGuard` 同向，但伺服器不依賴 `assets/scripts`，故複製最小規則（獨立實作，不 import）。
- `server/schema/sync06-patch-whitelist.ts`：`validateSyncPatchPaths` 在根欄位白名單與原型污染檢查之後，呼叫上列檢查；失敗回傳 `Patch #i …`，由既有流程回 400。
- `tests/ServerSchemaSync06.test.ts`：新增合法 patch 通過、負數／非有限數／超量／掛單缺欄／數量非整數被拒的測試。

## 未涵蓋
- 未知品項拒收：伺服器沒有品項表，本卡未做；需要時另開卡（由品項表 JSON 注入）。
- 不驗 remove（無 value）；不做全量存檔快照的深度掃描，只檢查 patch 寫入的值。

## 驗證
- 針對性：`tests/ServerSchemaSync06.test.ts`。
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `compute-gate --profile quick` 通過。

## notes
- 本卡與 PROG-2-10949 同屬經濟存檔保護，依 PR #3270 為基底開 draft PR。
- lifeSkills 的 `lifeWorks` 與 `__practiceQuota` 鍵不掃描（由各自解析器驗證，與客戶端一致），避免誤拒合法帳本。
- 實測：`tests/ServerSchemaSync06.test.ts` 11 項全過；tsc 0 錯；compute-gate quick 4/4 通過。全量 run-cli 未跑（稀疏工作樹缺圖檔，依規定未跑全量）。
