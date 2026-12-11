<!-- doc_id: doc_other_4256 -->
# 試玩版網頁一鍵建置（release-web-build）

`tools_node/release-web-build.ps1` 把發試玩版的網頁建置步驟收成一支腳本：取建置鎖、建分離工作樹、`npm ci --prefer-offline`、複製 gitignore 的 Spine、Cocos CLI 分離建置、驗四檔、蓋章、複製到 play 目錄、釋放鎖、移除工作樹。

## 用法

```powershell
# 先乾跑：只印出每一步，不取鎖、不建工作樹
powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/release-web-build.ps1 -Ref origin/master -Tag 1207-a -DryRun

# 正式建置（建置由整合子代理統一做，一般不在開發工作樹直接跑）
powershell -NoProfile -ExecutionPolicy Bypass -File tools_node/release-web-build.ps1 -Ref origin/master -Tag 1207-a
```

| 參數 | 說明 |
| --- | --- |
| `-Ref` | git ref（必填）。腳本會先解析成完整 SHA，蓋章編號取其前 9 碼。 |
| `-Tag` | 輸出名稱（必填），只能含英數與 `._-`。產物放在 `C:\Users\User\3KLife-builds\play-<Tag>`。 |
| `-DryRun` | 只印出每一步。仍會解析 ref 並提示建置鎖是否被佔用。 |
| `-KeepWorktree` | 成功後保留工作樹（預設移除）。 |
| `-TimeoutMinutes` | Cocos 建置等待上限，預設 40 分鐘（全新工作樹首次匯入約 15～25 分鐘）。 |
| `-Owner` | 寫進鎖的 owner，預設 `ClaudeCode_claude-haiku-5-5`。 |

## 安全約定

- 建置鎖是目錄 `C:\Users\User\3KLife-builds\.audit-build.lock`，內含 `owner.txt`。鎖已存在就直接停止，不改名、不覆寫別人的鎖。
- 只釋放本腳本自己取得的鎖，釋放方式是改名為 `.audit-build.lock.released-<owner>-<Tag>`，不刪除。
- 工作樹放在 `C:\Users\User\worktrees\web-build-<Tag>`，不用 junction／symlink；Spine 只複製。
- Cocos 以 `Start-Process` 分離啟動、輸出導向檔案（經管線會 EPIPE 崩潰）。退出碼 36 為建置成功，但分離啟動拿不到，因此以 `build\web-desktop\index.html` 存在為準。逾時只停止自己啟動的 PID。
- 失敗時釋放鎖、保留工作樹供除錯，並印出繁中錯誤。移除工作樹只用 `git worktree remove`，不加 `--force`。
- 目的地 `play-<Tag>` 已存在時不覆寫，請換 `-Tag`。

## 驗檢

建置後檢查 `build\web-desktop` 下的 `index.html`、`favicon.ico`、`manifest.webmanifest`、`responsive-frame.js`、`boot-bg.jpg`，缺任一即失敗。蓋章由 `tools_node/stamp-web-build.js` 完成，重跑會被拒絕。

記錄檔放在 `C:\Users\User\3KLife-builds\release-logs\<Tag>-<時間>\`。
