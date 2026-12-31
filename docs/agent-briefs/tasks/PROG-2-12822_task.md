---
id: PROG-2-12822
task_id: PROG-2-12822
title: "任務鎖：資料夾鎖指紋與衝突比對、超過 24 小時未解鎖清單、衝突訊息補持有者與下一步"
priority: P1
phase: M0
created: 2026-12-31
created_by_agent: claude-code-claude-haiku-5-5
owner: claude-code-claude-haiku-5-5
status: in-progress
started_at: 2026-12-31T15:49:00+08:00
started_by_agent: claude-code-claude-haiku-5-5
type: implementation
depends: []
notes: "2026-12-31 | 狀態: in-progress | 驗證: pending | 變更: claude-code-claude-haiku-5-5 開始處理三項任務鎖改善（資料夾鎖 EISDIR、未解鎖清單、衝突訊息） | 阻塞: none"
---
# [PROG-2-12822] 任務鎖：資料夾鎖、未解鎖清單、衝突訊息

## 基本資訊
| 欄位 | 值 |
|---|---|
| 卡號 | PROG-2-12822 |
| 優先級 | P1 |
| 開單時間 | 2026-12-31 |
| 負責 Agent | claude-code-claude-haiku-5-5 |
| 狀態 | in-progress |
| 完成度 | 0% |
| 完成時間 | — |
| 關聯卡號 | — |

## 開單原因
1. 鎖資料夾時，`handoff-diff-core.js` 的 `readFileSnapshot` 對資料夾呼叫 `readFileSync`，拋 EISDIR。
2. 衝突比對只做字串相等，資料夾鎖與其內檔案不會互相判定衝突。
3. 缺少唯讀的「超過 24 小時未解鎖」清單。
4. 衝突訊息沒有持鎖者工作目錄與下一步指引。

## 完整描述
- 資料夾指紋：路徑＋大小＋mtime 逐層列舉，不讀內容；檔案指紋格式不變。
- 衝突比對：路徑段前綴比對，雙向；`a/b` 不配 `a/bc`；反斜線與尾斜線正規化。
- 新增唯讀子指令列出超過 24 小時的鎖（任務、持有者、鎖齡、鎖檔是否存在），絕不自動解鎖。
- 衝突訊息補持鎖者 worktree（拿不到寫「未知」）與「先聯絡持有者，或改做別的工作」。

## 驗證方式
- 先寫紅測試，確認紅，再修到綠。
- 只跑相關測試檔。

## 是否需要測試
是。新測試檔：`tools_node/test/task-lock-dir-scope.test.js`、`tools_node/test/task-lock-stale-list.test.js`。

## 進度紀錄
- 2026-12-31 | 預約卡號 PROG-2-12822，上鎖（範圍：tools_node 相關檔與本卡）。
