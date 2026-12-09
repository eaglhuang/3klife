---
id: PROG-2-10934
title: 試玩版網頁建置一鍵腳本（release-web-build.ps1）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T04:13:00+08:00
doc_id: pending
---

# PROG-2-10934 試玩版網頁建置一鍵腳本

## 依據
- 發試玩版時，建置步驟全靠人工拼接（乾淨工作樹、npm ci、複製 gitignore 的 Spine、Cocos web-desktop 建置、驗四檔、蓋章、複製到 play 目錄），容易漏步或踩到分離啟動 EPIPE、建置鎖誤刪等已知坑。
- 本卡把整段流程收成一支 PowerShell 腳本，每一步都可用 `-DryRun` 單獨乾跑。

## 範圍
- `tools_node/release-web-build.ps1`：參數 `-Ref <git ref>`、`-Tag <名稱>`，可選 `-DryRun`、`-KeepWorktree`、`-TimeoutMinutes`。
- 流程：取建置鎖 → 建分離工作樹（不連結套件）→ `npm ci --prefer-offline` → 複製 Spine（只複製，不連結）→ 分離啟動 Cocos CLI（輸出導向檔案）→ 輪詢結束 → 以 index.html 與四檔判定成功 → `stamp-web-build.js` 蓋章 → 複製到 `3KLife-builds/play-<Tag>` → 釋放鎖 → 移除工作樹。
- 任何步驟失敗都釋放鎖（只在自己持有時）並印出繁中錯誤。
- `docs/` 說明文件（建置腳本使用說明）。

## 驗收
- `-DryRun` 實測通過；PowerShell 語法檢查通過。
- 不實際建置遊戲（建置由整合子代理統一做）。
- compute-gate quick 通過。

## 待裁定
- 無。

## notes
- 2026-12-07 | in-progress | 開卡上鎖，開始撰寫腳本 | 無
- 2026-12-07 | done | 腳本邏輯放 tools_node/release-web-build.js（UTF-8 無 BOM），tools_node/release-web-build.ps1 為 ASCII 薄包裝（PS 5.1 讀無 BOM 中文會亂碼，且閘門禁 BOM）；-DryRun 實測通過；鎖被佔用時不覆寫、失敗路徑釋放自己的鎖實測通過；compute-gate quick 4/4 通過；未實際建置（由整合子代理做）；未跑 tsc／run-cli（本卡無 TS 改動，未取 heavy.lock） | 無 | 文件 docs/web-release-build.md
