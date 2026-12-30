---
id: PROG-2-10968
title: 實跑腳本補生活圈流程（進生活圈→首次引導→雜貨鋪買一件→看市集→欠薪徽章→回大廳）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T23:30:00+08:00
doc_id: doc_task_3854
---

# PROG-2-10968 實跑腳本補生活圈流程

## 依據
- 12/06 建置驗收（result3）：生活圈入口在腳本裡只檢查「出去逛逛」，沒有走進生活圈、首次引導、雜貨鋪、市集與回大廳的完整流程。
- 玩家視角要看得到生活圈流程能走完，腳本需涵蓋這些步驟並能寫出失敗時看到的文字與座標。

## 範圍
- `tools_node/playtest-flow.js`：`life` 群組改為 6 個獨立子步驟（`15b-life-enter`、`15b-life-first-guide`、`15b-life-grocery-buy`、`15b-life-market`、`15b-life-debt-badge`、`15b-life-back-lobby`）。每步獨立 try，失敗只記錄並繼續。
- `docs/web-playtest-flow.md`：步驟表與待實測項目同步更新。

## 驗收
- `node --check tools_node/playtest-flow.js` 通過。
- 本卡不建置、不實跑（本次沒有可用建置），僅做語法檢查。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。

## 待裁定
- 無。

## notes
- 2026-12-06 | in-progress | 開卡上鎖 | 基底 origin/claude-haiku/int-1207 | 無
- 2026-12-06 | done | node --check 通過；compute-gate quick 4/4 通過（先在工作樹 npm ci --ignore-scripts 補套件）；未建置未實跑 | 生活圈流程 6 子步驟＋文件同步 | 無
