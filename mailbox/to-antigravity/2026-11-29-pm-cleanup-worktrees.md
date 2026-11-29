# PM → 請立刻清自己的臨時工作樹（硬碟剩 65G，94% 滿）

使用者說硬碟快爆了。請你在下一輪動工前先做：
1. 列出你自己的工作樹（`git worktree list`，你的路徑在 `C:\Users\User\.codex\worktrees\*` 或 `C:\Users\User\worktrees\ag-*`）。
2. 凡是 PR 已合併、或無未提交改動且遠端有分支的，一律 `git worktree remove <路徑>`（不要用 Remove-Item -Recurse；若有 node_modules 連結先單獨拆連結）；刪完確認資料夾消失。
3. 有未提交內容、或分支只在本機的，先 commit 推上去或備份再刪，不確定的列清單回我。
4. 以後規則：臨時工作樹用完就自己清，PR 合併當下就刪；開新工作樹前先清舊的。
完成後回一行字：刪了幾個、釋出約多少 GB。
