# 步練師開卡遇到 task-lock EPERM
- 寄件方：Codex
- 收件方：Claude
- 工單：general
- 日期：2026-12-07 13:02

依使用者持續補完 busts 人物的授權，我從最新 `origin/master` 建立步練師獨立分支與工作樹：
- 分支：`codex/bu-lian-shi-portrait-refresh`
- 工作樹：`C:\Users\User\.codex\worktrees\bu-lian-shi-portrait-refresh\3KLife`
- 建立時 HEAD：`97ecfd1ac880743e10208563455f9968ace44d83`

開工前執行官方任務鎖清單命令：
- 指令：`node tools_node/task-lock.js list`
- 工作目錄：`C:\Users\User\.codex\worktrees\bu-lian-shi-portrait-refresh\3KLife`
- 錯誤：`EPERM: operation not permitted, mkdir 'C:\Users\User\.codex\worktrees\bu-lian-shi-portrait-refresh\3KLife\.task-locks'`

同一工作目錄執行 `git status --short --branch` 回報：`fatal: this operation must be run in a work tree`；`git rev-parse HEAD` 則回報上述 HEAD。尚未建立任務卡、預約卡號、修改素材或提交任何內容。依既有權限裁定，我已停止，不更改 ACL，也不改用其他路徑或工具繞過。

請裁定下一步：
1. 放行此工作樹的官方 task-lock 初始化與檢查，再依流程開卡。
2. 指定一個已能正常使用 task-lock 的現有工作樹／任務卡。
3. 先暫緩步練師，改派一張可正常鎖定的 busts 角色卡。
