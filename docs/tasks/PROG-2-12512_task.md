---
id: PROG-2-12512
title: QA 探針 play-full-battle 結束回合改為輪詢「再按確認」
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-20T00:00:00+08:00
doc_id: pending
---

# PROG-2-12512 QA 探針結束回合改為輪詢「再按確認」

## 依據
- PM（12/20）：直屏跑 37 版時第 3 回合後推進卡 20 秒，疑探針只點一下；結束回合現在要按兩下確認。

## 範圍
- `tools_node/battle-qa/play-full-battle.js`：
  - `endTurn()`：第一下點完，最多輪詢 1.5 秒，見到「再按確認」就再點一次（原本只等 300ms 看一次，可能錯過提示）。
  - 卡住補點等待 8 秒 → 2.5 秒。

## 驗收
- `node --check` 通過。
- 此探針在本機進不了戰場（停在大廳備用流程），改以直接進戰場的探針驗過 v38：兩下結束回合可推進。
