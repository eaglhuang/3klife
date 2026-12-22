---
id: PROG-2-11412
title: 測試加速：DeprecatedApiScanner 檔案行快取（每檔只讀一次）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T10:42:00+08:00
doc_id: pending
---

# PROG-2-11412 測試加速：DeprecatedApiScanner 檔案行快取

## 依據
- 使用者要求：npm run test:unit 約 9 分鐘，掃描器對每條規則重讀全部 .ts，改為一次讀取後快取。

## 範圍
- `tests/DeprecatedApiScanner.ts`：`scanForRule` 改經 `readLinesCached` 取行陣列，快取在 `createDeprecatedApiSuite` 內所有規則共用；斷言與行為不變。

## 不做
- 不改規則清單、豁免清單、斷言訊息；不改其他測試檔。

## notes
- 狀態: 完成。完整 npm run test:unit 13293 passed / 4 skipped / 0 失敗（9 分 51 秒）；tsc -p tsconfig.test.json 0 錯。
- 效能: 掃描器單獨執行 30.6 秒 → 21.2 秒（改前 4 條規則各讀一次全部檔案；改後每檔只讀一次，第一條規則承擔讀檔成本）。
