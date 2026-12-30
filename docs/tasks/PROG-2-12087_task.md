---
id: PROG-2-12087
title: 市集街 mkt 圖片 meta 重複子資源修正（動態加載 URL 相同）
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T17:40:00+08:00
doc_id: pending
---

# PROG-2-12087 市集街 mkt 圖片 meta 重複子資源修正

## 依據
- 編輯器警告「動態加載 URL 相同」。主目錄 `assets/resources/life/mkt/*.png.meta` 被編輯器改寫後，每張圖出現兩組 texture／sprite-frame 子資源（標準 `6c48a`／`f9941` 與舊的 `9bed0`／`ae795`、walkmask 為 `a35d6`／`68d4d`）。
- master 上的 meta 來自 PR #2805（`art/life-street-concepts-v2`，commit 1c3b95476 起）：子資源 ID 非標準，sprite-frame 的 rawWidth／rawHeight 與 PNG 實際尺寸不符（例：winter_roof_01 PNG 512x512，meta 記 1024x384），redirect 指向非標準子資源。

## 範圍
- `assets/resources/life/mkt/**/*.png.meta`（25 張）：只保留標準 `6c48a`（texture）／`f9941`（sprite-frame）子資源，sprite-frame 資料與 hasAlpha、redirect 依 PNG 實際內容重算（取編輯器計算結果）。
- 不改 PNG、不改程式、不改 uuid。
- 無程式或資料引用 `@9bed0`、`@ae795`、`@a35d6`、`@68d4d`（已用 git grep 確認）。

## 驗收
- 所有 meta 可 parse；每個 meta 的 subMetas 只剩 `6c48a`／`f9941`；redirect 指向 `@6c48a`；rawWidth／rawHeight 與 PNG 尺寸一致。
- 由總 PM 於編輯器截圖驗證後再合併（PR 為 draft）。

## notes
- 2026-12-12 | in-progress | 原因定位：PR #2805 產生的非標準子資源 ID 與過期 sprite-frame 資料；修正取自主目錄編輯器計算值 | 25 張 meta 改寫 | 待總 PM 截圖驗證
