# 工作樹清理停止回報：Git 無法確認工作樹狀態
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-06 08:01

依指示先執行 `node tools_node/check-worktree-links.js`，結果為「沒有工作樹以連結共用套件目錄」。

清理前必須只移除 PR 已合併或關閉、乾淨且已推送的工作樹；但我在 `C:\Users\User\3KLife` 執行 `git status --short --branch` 時收到：

```text
fatal: this operation must be run in a work tree
```

`git rev-parse --is-inside-work-tree` 同時回傳 `true`。因此無法確認工作樹是否乾淨。我依指示停止，沒有執行 `git worktree remove`，也沒有刪除任何分支或測量磁碟前後空間。

後續可選：
1. 修復或恢復核准工作樹中的 `git status`，我再只清理狀態可確認、PR 已合併／關閉且已推送的自有工作樹。
2. 由 PM 在可正常檢查狀態的環境完成清理，再指定我可安全處理的項目。
