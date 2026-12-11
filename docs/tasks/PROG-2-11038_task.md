---
doc_id: doc_task_3919
id: PROG-2-11038
title: 實機流程腳本 r9：新功能檢查點 C1～C5（首戰解鎖、年度進度條、府庫條、雜貨鋪空狀態與可賣清單、略過全部）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T16:10:00+08:00
---

# PROG-2-11038 實機流程腳本 r9 檢查點

## 範圍
- `tools_node/playtest-flow.js`：新增 `--steps checks` 群組與 `--injected-goods` 旗標。
- `docs/web-playtest-flow.md`：補檢查點表、注入說明、1920x1080 與 812x375 用法。

## 不做
- 不實跑、不建置 Cocos、不改產品程式、不新增測試注入入口。

## 驗證
- `node --check tools_node/playtest-flow.js`。

## notes
- C2 依賴 #3320（Year1Strip）未合併則 SKIP；C4 的注入需操作者以開發者工具存檔匯入後，帶 `--injected-goods` 執行。
