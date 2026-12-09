---
doc_id: doc_task_3917
id: PROG-2-11043
title: 整體存檔相容測試（舊檔遷移、新檔往返、壞值回退、sync06 白名單交叉檢查）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T16:20:00+08:00
---

# PROG-2-11043 整體存檔相容測試

## 依據
- 整合分支 claude-haiku/int-1207 近期加入多個存檔欄位（生活圈掛單與成品庫存、季節、薪資帳本 warned、糧草下架 grainDelist、舊檔 NPC 殘金遷移、首次造訪旗標），各自有單元測試，缺一支整體相容測試。

## 範圍
- `tests/SaveCompatTotal.test.ts`：純 Node 測試（沿用 MemoryStorageAdapter 與 PlayerSaveService）。
  1. 最舊格式存檔（1.0.0，無任何新欄位）：載入→遷移→存檔→再載入，欄位有安全預設，金／銀兩總量守恆。
  2. 新格式存檔往返：逐欄位斷言不丟失。
  3. 損壞欄位（型別錯、負數、NaN）不崩潰、回退預設。
  4. sync06 白名單與 PlayerSaveSnapshot 頂層欄位交叉檢查。

## 不做
- 不改 `LifeProtoScene.ts`、四語系 i18n、戰場與傳承相關檔案。
- 不改 `tests/run-cli.ts`（自動掃描 tests/*.test.ts）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 針對性測試通過；全量 run-cli 需 heavy.lock。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。

## 進度
- 狀態：完成（待 PR 審閱）。
- 發現並修正兩處壞值回退缺漏：
  - `normalizeEconomySlice`（SharedBaseTypes.ts）：府庫黃金、糧草、個人錢包允許負數；改為負數與非有限值回退預設，個人錢包逐筆丟棄壞值。
  - `normalizeGrainDelistState`（GrainDepletionDelist.ts）：`lastFood` 負數改回退 null。
- 交叉檢查結果：sync06 白名單與 PlayerSaveSnapshot 介面一致；`saveVersion`、`npcPlayerId`、`npcMemory` 由輔助函式讀回，測試中明列豁免。
- 設計保留：`generalSeasonProductSeason` 負數仍讓整份讀取失敗（由備份退回），測試鎖定此行為。
- payrollGiftLog 尚未併入 int-1207，本測試未涵蓋；併入後交叉檢查會要求讀回端與白名單同時有此欄位。
