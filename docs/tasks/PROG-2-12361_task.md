---
id: PROG-2-12361
title: 標題設定加「重新開始」「還原上一局」（備份驗過才清、二次確認）
status: in-review
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T15:00:00+08:00
doc_id: pending
---

# PROG-2-12361 標題設定加「重新開始」「還原上一局」

## 依據
- 總 PM 12/16 裁決：標題沒有重新開始，玩家想重玩無路可走；方案同意（備份存在瀏覽器、不自動下載、驗過才清、只留最近一份、對調還原、確認視窗寫清楚年季與武將數、預設取消、只清本遊戲存檔鍵）。

## 範圍
- `assets/scripts/core/services/PlayerSaveService.ts`：`restartWithBackup`／`restoreFromRestartBackup`／`describeCurrent`／`describeRestartBackup`；新鍵 `player.save.restart`、`.swap`；相關資料鍵 `PLAYER_SAVE_COMPANION_KEYS`。
- `assets/scripts/core/services/SaveRestartText.ts`：文字拼裝與繁中備援（純邏輯）。
- `assets/scripts/core/managers/ServiceLoader.ts`：`createSaveRestartService()`（同後端同前綴）。
- `assets/scripts/ui/dev/SaveRestartDialogs.ts`、`SettingsAboutModal.ts`：設定視窗三顆鈕（存檔備份／還原上一局／重新開始）與確認視窗。
- `i18n-requests/PROG-2-12361.json`（19 鍵；存檔備份、取消、關閉重用既有鍵）。
- `tests/SaveRestartBackup.test.ts`。

## 驗收
- 單元測試：清、還原對調、備份寫入失敗、讀回對不上、還原中途失敗、舊版存檔還原、文字拼裝（9 項，含大廳按重新開始後等過自動存檔時間再讀存檔、沒被舊狀態寫回）。
- 不改既有 `clear()`、`save()` 行為；不碰 LobbyScene 與戰場。

## 待裁定
- 冷歸檔鍵（`cold_archive_season_*`）後端無法列舉 key，重新開始時不清；新局推進季度會覆寫同名鍵。若需完全乾淨，要為後端加列舉能力（另開卡）。

## notes
- 2026-12-16 | in-review | SaveRestartBackup 8/8、PlayerSaveExport 8/8；cc-check 對本卡檔案 0 錯 | 實機畫面待下一版建置驗證（標題→設定→三顆鈕、確認視窗預設取消） | 無

## 12/16 補充：改走共通 API
- 畫面不再 new PlayerSaveService：新增命令 save.restartInfo／save.restart／save.restore（SaveRestartCommands.ts），宿主由 ServiceLoader 在 bindSaveStorage 綁同一個存檔服務；check-api-bypass save-write 不增加、不加豁免。
- 新增命令動到共用規則程式，RuleVersionContract 要求：RULE_VER 4→5，已更新 tests/fixtures/rule-ver-lock.json。
- 測試 SaveRestartBackup 10 項（含命令與自動存檔不被寫回）。

## 12/17 第 8 版實測修正
- 全新載入的標題畫面服務層未初始化：重新開始回「沒有進度」、還原上一局鈕不出現。改在掛標題前呼叫 `services().initialize()`（不帶節點）。
- 換檔後 `game.restart` 讓標題立繪變空白：網頁改整頁重新載入。
- 第 8 版手動初始化後實測：重新開始→還原→對調→進大廳正常。修正本身待下一版建置再驗。

## 12/17 第 10 版修改

- 重新開始說明改三行（不寫武將數、季數）；確認視窗放大，內文 34 設計單位（手機約 12 點）。
- 尚未在網頁版上看過畫面；全新載入時「還原上一局」的實測圖等第 10 版。
