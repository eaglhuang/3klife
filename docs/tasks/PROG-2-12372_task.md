---
id: PROG-2-12372
title: 標題畫面公告／設定／帳號鈕補 _ucufId（之前沒綁上）
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-16T18:30:00+08:00
doc_id: pending
---

# PROG-2-12372 標題畫面側邊鈕補 _ucufId

## 依據
- 標題 `TitleScreenBinder` 用 `_ucufId` 找節點，但 title-screen 兩份 layout 只寫 `id`，runtime 找不到，設定／帳號鈕從未綁上；點了等於進遊戲。總 PM 要求拆成獨立小 PR 趕第 7 版。

## 範圍
- `assets/resources/ui-spec/layouts/title-screen.json`、`title-screen.layout.json`：11 個 `title-screen.*` 節點加 `_ucufId`（兩檔須一致）。
- `tests/TitleScreenBinder.test.ts`：新增 layout 檔測試，開始與每顆側邊鈕都找得到節點。

## 驗收
- TitleScreenBinder 5/5、TitleScreenLayout 7/7；validate-ui-specs 通過。
- 補上後「公告」鈕會被隱藏（尚無功能，原設計如此）；設定、帳號鈕可點。

## 待裁定
- 無。

## notes
- 2026-12-16 | done | 補 _ucufId＋layout 測試 | 實機待下一版建置確認設定／帳號鈕可開
