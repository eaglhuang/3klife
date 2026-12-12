---
id: PROG-2-12119
title: 成品換糧草兌換表（grain-exchange 資料，暫定）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T18:45:00+08:00
doc_id: pending
---

# PROG-2-12119 成品換糧草兌換表（grain-exchange 資料，暫定）

## 依據
- 成品本體：`assets/resources/data/market-goods-provisional.json`（52 種，每技能一種）。
- 糧草入帳格式：`assets/scripts/core/api/localserver/GrainCommands.ts`（糧草＝府庫軍糧，`grain.grant`）。
- 糧倉資料格式參考：PR #4139。

## 範圍
- `assets/resources/data/grain-exchange.provisional.json`（＋ `.meta`）：每種成品四季可換糧草數，附季節倍率與全表倍率 `1.0`。
- `docs/grain-exchange-schema.md`：schema 說明，供糧倉畫面之後讀取。
- 只寫資料，不改程式。

## 驗收
- JSON 可 parse；52 筆與成品表一一對應。
- CI 全綠後合併。
- 數值全部暫定，待 PM 裁決。
