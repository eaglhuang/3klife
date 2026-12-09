---
task_id: PROG-2-11373
status: done
started_by_agent: ClaudeCode_claude-haiku-5-5
lock_status: blocked (task-lock acquire busy: unknown / ClaudeCode_claude-opus-5-5 changing task scope; reservation-only record in main dir)
---

# [PROG-2-11373] 諸侯來訪台詞四語系分檔（14 國）

## 範圍
- 18 位君主（16 位既有＋孔融、孟獲）× 14 情境 × 四語系；鍵格式 `worldstage.lord.visit.<君主 id>.<情境>.<opening|accept|reject>.<序號>`；分檔 `i18n/parts/LORD2.<語系>.json`（1008 鍵/語系）。
- 國 id → 君主 id 對照：`data/world-stage/nation-ruler-map.json`。
- 查詢函式：`core/systems/LordVisitLines.ts` 的 `lordVisitLine(nationOrLordId, scene, lookup, field, index)`。
- 測試：`tests/LordVisitLines.test.ts`（5 項）。

## 變更說明
- 董卓「本相國」改為「本官」（zh）／「わし」（ja）；孔融、孟獲由 Batch API Haiku 生成（28 筆，實際費用約 $0.0068）。
- 孟獲為 14 國之一（南蠻），原 224 組檔沒有其台詞，一併補。
- 「蠻子」「蛮子」改為「外族」（公孫瓚、馬騰兩句）。

## 驗證
- tsc -p tsconfig.test.json：0 錯誤。
- compute-gate quick：5/5 通過。
- LordVisitLines 測試：5/5 通過。

## notes
- 2026-12-09 | 狀態: done | 驗證: tsc 0、compute-gate quick 5/5、LordVisitLines 5/5 | 變更: LORD2 parts×4、nation-ruler-map.json、LordVisitLines.ts、測試 | 阻塞: task-lock acquire 被 opus 的 scope 變更擋住，需協調者處理後才能合併。
