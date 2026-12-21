---
id: PROG-2-12495
title: 全螢幕彈窗逃生關閉＋觸控目標 ≥44px（共用元件）
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-19T13:00:00+08:00
doc_id: pending
---

# PROG-2-12495 全螢幕彈窗逃生關閉＋觸控目標 ≥44px

## 依據
- 第十九版實機：季報直屏右側被裁、關閉鈕過小、點 backdrop 無法關閉（PROG-2-12494 已修季報）。
- 全螢幕彈窗（layer=Popup）共 112 個（扣季報），其中 55 個 layout 缺 Backdrop 節點，多數沒有逃生關閉路徑。
- 總 PM 裁決（12/19）：清單 112 個，缺 Backdrop 的 55 個排優先；先做常用的前 10 個，其餘分批；觸控放大走共用元件，不逐個改。

## 範圍
- 先盤點：列出 112 個彈窗的關閉鈕尺寸與 Backdrop 狀況（清單見季報直屏修正筆記）。
- 常用前 10 個：補 backdrop 關閉（TOUCH_END）與 Esc 逃生路徑，閘門共用 `makeChronicleDismiss` 的同類設計。
- 觸控目標：關閉鈕高度 ≥ 44 螢幕 px（以 375 寬等比換算）。以共用元件或共用 layout 規則處理，不逐個手改。
- 其餘彈窗分批，另開子卡或續本卡。

## 驗收
- 前 10 個常用彈窗：backdrop 點擊與 Esc 可關閉，且不影響其他彈窗。
- 關閉鈕在 375 寬直屏的觸控高度 ≥ 44 螢幕 px。
- 相關純函式測試通過；`npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- 實機驗證待第二十一版（127.0.0.2）。

## 備註
- 本卡與 PROG-2-12494 同分支 `claude/v13-season-portrait`，PR #4980（draft）。
- 本卡目前只鎖卡檔；實作範圍（檔案清單）實際開工時再補鎖（task-lock.js lock --files）。
