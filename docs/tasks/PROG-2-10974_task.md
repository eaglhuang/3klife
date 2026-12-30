---
id: PROG-2-10974
title: 實跑腳本關閉季報與季末小報（推進一季後補關彈窗）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T08:21:00+08:00
---

# PROG-2-10974 實跑腳本關閉季報與季末小報

## 依據
- int-1207 實跑診斷：整合分支季報開啟已修好，季報（季度戰報）與「三國小報」會蓋住大廳；腳本沒有關閉，步驟 10／11／14／15 失敗。

## 範圍
- `tools_node/playtest-flow.js`：新增 `dismissSeasonPopups()`（關季報 X、「進入第N季」、點小報），推進季節後與每個大廳操作步驟前呼叫，最多重試 3 次，彈窗不存在就略過。
- `docs/web-playtest-flow.md`：同步說明。

## 驗收
- `node --check tools_node/playtest-flow.js` 通過。
- 本卡未實跑（需要建置與瀏覽器，本次不做建置）。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。

## notes
- 12/07：`dismissSeasonPopups()` 加入 `tools_node/playtest-flow.js`，呼叫點為第 9、13 步推進後、第 10、14、15、16 步開頭與生活圈各操作步驟開頭。
- 修正：診斷補丁的 regex 字串用 `'\s'`，JS 會變成 `s`，這次改用 `\\s`。
- 驗證：`node --check` 通過；`compute-gate --profile quick` 4/4 通過。未實跑瀏覽器流程（本次不做建置）。
- 同一組 helper 也套用到整合實跑用的本機腳本（不在 repo 內）。
