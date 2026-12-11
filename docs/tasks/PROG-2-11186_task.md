---
doc_id: doc_task_4184
id: PROG-2-11186
title: zh-CN 語系繁體照抄改為簡體
status: in-progress
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T16:50:00+08:00
---

# PROG-2-11186 zh-CN 語系繁體照抄改為簡體

## 依據
- origin/claude-haiku/int-1207 上 zh-CN 主檔與 i18n/parts 分檔約 876 條與 zh-TW 完全相同（繁體沒轉簡體）。

## 範圍
- `assets/resources/i18n/zh-CN.json`：與 zh-TW 相同且含繁體字的值改為簡體（opencc-js 一次性轉換，保留 {變數}、<標籤>）。
- `tests/ZhCnSimplifiedRatio.test.ts`（新）：zh-CN 與 zh-TW 相同且含繁體字的比例低於 1% 門檻（主檔與分檔各一）。
- 不動 en.json、不動任何 key。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `tests/run-cli.ts` 全過。
- `compute-gate.js --profile quick` 過；LifeI18nConsistency 過。

## notes
- 狀態：轉換與測試完成，待驗證與開 PR。
