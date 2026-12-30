---
doc_id: doc_task_3883
id: PROG-2-10994
title: 重新產生 sync06 合法品項表並加入資料一致檢查（補玉雕、造紙）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:00:00+08:00
---

# PROG-2-10994 sync06 合法品項表重新產生

## 依據
- 整合分支 claude-haiku/int-1207（head d5e04ed49）全量 run-cli 唯一屬於本分支的失敗：`ServerSchemaSync06KnownItems` 的「伺服器清單與客戶端成品表推算結果一致」漂移檢查。
- 成品表 market-goods-provisional.json 已有 52 項（含 good_jade_carving 玉雕、good_paper_making 造紙），`sync06-known-product-item-ids.json` 只有 50 項。

## 範圍
- `tools_node/gen-sync06-known-product-item-ids.js`（新）：由成品表與 itemIdPrefix 推算品項表（與測試期望同規則），`--check` 可比對。
- `server/schema/sync06-known-product-item-ids.json`：以產生器重新產生（不手改），僅新增 ITEM_GOOD_JADE_CARVING、ITEM_GOOD_PAPER_MAKING。
- `tests/ServerSchemaSync06KnownItems.test.ts`：新增「產生器輸出與 JSON 逐字相同」與「品項 id 不重複」檢查。

## 不做
- 不改戰場、傳承、學府相關檔案；不改 sync 呼叫方式。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試 ServerSchemaSync06KnownItems；全量 run-cli 只記錄與 master 的差異。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。

## notes
- 基底：claude-haiku/int-1207（d5e04ed49）；draft PR base 指向 claude-haiku/int-1207。
- 上卡保留號 PROG-2-10994（reserve 後升為正式鎖）。
