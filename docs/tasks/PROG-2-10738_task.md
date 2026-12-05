---
id: PROG-2-10738
title: 新手缺口 13 推進一季倒數加白話說明、缺口 16 少年挑選顯示能力三項
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-05T08:30:00+08:00
doc_id: pending
---

# PROG-2-10738 新手缺口 13 推進一季倒數加白話說明、缺口 16 少年挑選顯示能力三項

## 依據
- 查證：newplayer-gaps 查證報告（缺口 13、16 章節）。

## 範圍
- 缺口 13：`assets/scripts/core/systems/CountdownIconView.ts` 倒數文字加白話前綴；i18n 四語新增一句。
- 缺口 16：`assets/scripts/ui/core/DestinyOpeningController.ts` 選項加武力／智力／統率（由 `StarterYouthService.buildStarterYouth` 算，不改數值）；`assets/scripts/ui/scenes/LobbyScene.ts` 少年挑選 label 組字加能力行；i18n 四語。
- 測試：`tests/` 新增或擴充單元測試；`tests/run-cli.ts` 不改，由既有流程載入。

## 驗收
- 單元測試通過（tests/run-cli.ts）；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0；compute-gate quick 通過。
- 實機截圖待建置鎖釋放後補（HUD 一張、少年挑選一張）。

## notes
2026-12-05 | in-progress | 已 reserve PROG-2-10738、lock（ClaudeCode_claude-haiku-5-5）| doc_id 未由 task-lock 自動配發，留 pending | 無
