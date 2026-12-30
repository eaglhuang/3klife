---
doc_id: doc_task_5035
id: "PROG-2-11702"
task_id: "PROG-2-11702"
title: "線上試玩腳本省 CPU 與 12/11 修補（playtest-online.js）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "done"
started_at: "2026-12-11T20:00:00+08:00"
started_by_agent: "ClaudeCode_claude-opus-5-5"
type: "tooling"
phase: "M0"
created: "2026-12-11"
created_by_agent: "ClaudeCode_claude-opus-5-5"
related_cards: []
depends: []
notes: "2026-12-11 | 狀態: done | 驗證: node --check、compute-gate quick 5/5、相關 playtest 字串斷言核對通過；未跑真機試玩（無 12/11 master 建置，全量 run-cli 未在本機跑） | 變更: playtest-online.js 預設 GPU（enable-gpu/d3d11，--no-gpu 回舊）、cc.game 幀率 10（--framerate/--no-framerate）、預設視窗 1280x720、整體逾時 20 分（--timeout-min）強制關瀏覽器、結算回大廳改 BtnBack「返回首頁」、銀兩步等節點並帶診斷 | 阻塞: 無"
---

# PROG-2-11702 線上試玩腳本省 CPU 與 12/11 修補（playtest-online.js）

## 摘要
- 全隊實跑共用腳本 tools_node/playtest-online.js 省 CPU：GPU 參數、frameRate=10、預設視窗 1280x720、整體逾時 try/finally 關瀏覽器。
- 修兩個舊步驟：結算後回大廳改用現行按鈕（BtnBack，文字「返回首頁」）；812 版銀兩步改為等頂欄節點出現再讀，讀不到時錯誤訊息帶節點文字與視窗尺寸。812 實際失敗原因未能在本機重現，未確認是遊戲端 bug。

## 驗證條件
- node --check 通過；相關測試檔的字串斷言核對通過；compute-gate quick 通過
- 參數說明與預設值寫進腳本檔頭

## 交付物
- tools_node/playtest-online.js
