---
id: PROG-2-11056
title: validate-i18n-coverage 誤報結義堂 41 個鍵（命名空間前綴）
status: in-review
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:25:51+08:00
doc_id: doc_task_3924
---

# PROG-2-11056 validate-i18n-coverage 誤報結義堂 41 個鍵（命名空間前綴）

## 依據
- validate-i18n-coverage 回報 41 個「程式用到但 zh-TW 與 ja 都沒有」的鍵（btnPact、noteSeverOk 等）。
- 查證：這些鍵都來自 `assets/scripts/ui/core/OathHallController.ts`，其 `this.t('btnPact')` 經 `oathHallText()` 查 `oathHall.<key>`；四語系 JSON 皆已有 `oathHall.*` 鍵，玩家不會看到鍵名。驗證器只掃裸鍵名，因此誤報。

## 範圍
- `tools_node/validate-i18n-coverage.js`：新增 `KEY_PREFIX_BY_FILE`，對 OathHallController.ts 補上 `oathHall.` 前綴。
- 不改任何 locale JSON（無需補字）。

## 驗收
- 四語系 MISSING 由 41 降為 0。
- `tests/OathHall.test.ts` 通過；compute-gate quick 4/4 通過。

## 未補（僅列清單）
- 41 鍵皆有 `oathHall.` 前綴且四語系齊全，無缺字需補。

## 註記
- 執行期若查不到鍵會退回 OathHallController 內的 zh-TW 常數（OATH_HALL_TEXTS），玩家只會看到中文預設字，不會看到鍵名；這是既有 fallback 設計，非本卡處理範圍。
- 本卡未跑全量 tsc／run-cli（只改 JS 工具，未動 TS）。

## notes
- 狀態: draft PR 已開，待審
