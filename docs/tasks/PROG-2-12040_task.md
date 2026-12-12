---
id: PROG-2-12040
title: 茶館開場台詞補齊（阿米／店家／茶客各性格 10 句＋茶客閒聊八卦 40 句）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T16:18:00+08:00
doc_id: doc_task_12040
---

# PROG-2-12040 茶館開場台詞補齊

## 目標

- 資料檔：`assets/resources/data/dialogue/lines-1210-teahouse.json`
- `teahouse.amei`／`teahouse.patron`／`teahouse.shopkeeper` 每種性格（Loyal／Brave／Wise／Playful）補到 10 句。
- 新增 `teahouse.patron_gossip`：茶客閒聊八卦 40 句（四性格各 10）。
- 四語系（zh-TW／zh-CN／en／ja）同步。只改資料，不改程式。

## 驗收

- JSON 可 parse。
- 每個 kind×性格 句數 = 10。
- 文案不含「AI」「系統」。
- CI 全 SUCCESS 後合併。

## notes

- 狀態: 資料已寫入，待 PR CI。
- 驗證: JSON parse 通過；句數統計如上。
- 變更: 新增 73 句（三角色）＋ 40 句（茶客八卦）。
