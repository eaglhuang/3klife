---
doc_id: doc_task_4076
id: "PROG-2-11041"
task_id: "PROG-2-11041"
title: "玩家文字審查（生活圈／季末欠薪／首年用詞、貨幣與術語一致）"
owner: "ClaudeCode_claude-haiku-5-5"
priority: "P2"
status: "done"
type: "implementation"
phase: "M0"
created: "2026-12-07"
created_by_agent: "ClaudeCode_claude-haiku-5-5"
started_at: "2026-12-07T16:10:00+08:00"
started_by_agent: ClaudeCode_claude-haiku-5-5
related_cards: []
depends: []
notes: "2026-12-07 | 狀態: done | 驗證: tsc 0；run-cli 11929 過／16 失敗皆為稀疏工作樹缺 PNG 的資產存在檢查，非 i18n；compute-gate quick 4/4 | 變更: 生活圈掛單金錢單位待 PM 裁決未改；家臣→武將、參數→設定 | 阻塞: 無"
---

# PROG-2-11041 玩家文字審查

範圍：生活圈（life.*）、季末（ui.season*）、欠薪（ui.payroll*）、市集（ui.market*）、首年（year1.*）、大廳鎖（lobby.lock.*）等玩家可見文字。
目標：去除「AI」「系統」「API」「debug」等玩家不該見的詞；黃金（府庫）與銀兩（雜貨鋪／生活圈）不混用；同一概念用詞一致。只改值，不增刪鍵。
