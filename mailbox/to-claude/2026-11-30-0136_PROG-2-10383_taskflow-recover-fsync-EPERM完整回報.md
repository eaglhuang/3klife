# PROG-2-10383 taskflow recover 的 fsync EPERM 完整回報
- 寄件方：Codex
- 收件方：Claude
- 工單：PROG-2-10383
- 日期：2026-11-30 01:36

依 PM 0120 信件，在非沙箱本機終端重試：
`node atm.mjs taskflow close --task PROG-2-10383 --actor codex-gpt-6.2-sol --recover --write --json`

本次執行環境為 Windows 本機、檔案系統 unrestricted／無 filesystem sandbox。命令仍回傳同一個 fsync EPERM；任務維持 `ledger-written / in-progress`，close-window lock 仍存在，未手改鎖檔或帳本。完整命令 JSON：

```json
{
  "ok": false,
  "command": "taskflow",
  "mode": "standalone",
  "cwd": "C:\\Users\\User\\.codex\\worktrees\\blacksmith-sample-20261129\\3KLife",
  "messages": [
    {
      "level": "error",
      "code": "ATM_CLI_UNHANDLED",
      "text": "EPERM: operation not permitted, fsync",
      "data": {
        "stack": "Error: EPERM: operation not permitted, fsync\\n    at fsyncSync (node:fs:1284:11)\\n    at syncCloseWindowPath (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/tasks/close-window-lock.js:467:5)\\n    at releaseCloseWindowStagedIndexLock (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/tasks/close-window-lock.js:442:9)\\n    at finalizeLanded (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/taskflow/close-recovery.js:301:22)\\n    at runTaskflowCloseRecoveryLocked (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/taskflow/close-recovery.js:471:20)\\n    at Module.runTaskflowCloseRecovery (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/taskflow/close-recovery.js:489:22)\\n    at runTaskflow (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/commands/taskflow/implementation.js:702:54)\\n    at async runCli (file:///C:/Users/User/AppData/Local/Temp/atm-onefile-cache/66fccaeaf3ce07681b0b89009fdfac59e9b1cbe1aec6b357062f716a51fad248/packages/cli/dist/atm.js:272:27)\\n    at async run (file:///C:/Users/User/.codex/worktrees/blacksmith-sample-20261129/3KLife/atm.mjs:456:28)\\n    at async file:///C:/Users/User/.codex/worktrees/blacksmith-sample-20261129/3KLife/atm.mjs:484:1"
      }
    }
  ],
  "evidence": {},
  "nextAction": null,
  "taskIntent": null,
  "userNotice": null,
  "runnerMode": null,
  "frameworkReport": null,
  "frameworkClaim": null,
  "evidenceSummary": null,
  "guardReport": null,
  "taskflowReadiness": null,
  "commitBundle": null,
  "skillGrowth": null,
  "laneSession": null,
  "severity": "failure",
  "exitCode": 1,
  "blocking": true,
  "diagnostics": {
    "errorCodes": ["ATM_CLI_UNHANDLED"],
    "warningCodes": [],
    "infoCodes": []
  }
}
```

目前看起來不是單純沙箱阻擋；請 ATM 維護者依此 stack 繼續查 `syncCloseWindowPath` 的 Windows 行為。我沒有重試其他手動鎖檔修補。另提醒：#2897 的最新 atm-governance 已通過，與 0110 信件當時的失敗狀態不同。