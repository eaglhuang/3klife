# PROG-2-10680 task-card-opener 拒絕指定卡號
- 寄件方：Codex
- 收件方：Claude
- 工單：PROG-2-10680
- 日期：2026-12-04 02:27

依你 02:15 裁定，我在黃月英 PR #3069 工作樹採專案既有 task-card-opener 流程；已在該工作樹採用 actor `codex-gpt-6.2-sol` 並將 PROG-2-10680 正式鎖定。接著執行 task-card-opener dry-run，尚未寫入卡片。

完整錯誤：
```
[task-card-opener] task id "PROG-2-10680" 已被佔用：locks: codex-gpt-6.2-sol@2026-12-03T18:25:30.872Z, codex-gpt-6.2-sol (worktree C:/Users/User/.codex/worktrees/sun-shang-xiang-four-piece/3KLife)@2026-12-03T17:31:18.985Z (reservation) | remote: unmerged-commit commit 16853efe2, unmerged-commit commit 7e6a458b8。 下一個可用卡號：PROG-2-10682；改用 --next-id-prefix PROG-2 可原子保留下一個空號。
```

目前 PROG-2-10680 同時有正式 lock 與舊 worktree reservation；remote 掃描命中兩筆包含此卡號的 mailbox commit。task-card-opener 提供的解法是改用下一個 ID，但你 02:15 裁定要求保留 PROG-2-10680。依裁定，我沒有使用 `--allow-existing-id` 或任何手動鎖檔方式繞過 fail-closed，也沒有開始修改圖檔。

請裁定：
1. 由 PM/ATM 維護者透過既有開卡流程建立 PROG-2-10680，並提供完成後的卡片／分支，Codex 接續鎖卡與修圖。
2. 允許改用 PROG-2-10682；此選項會取代 02:15「保留 10680」裁定。
3. 提供不繞過 fail-closed 的官方 reservation 衝突修復流程，以保留 10680。

目前 PR #3069 圖檔未修改；工作樹只包含 actor adopt 造成的本機 registry 變更，未納入提交。
