---
id: PROG-2-10921
title: 模組邊界修正：core 不再依賴 ui（生活偶遇模型與互動次數計數器搬至 shared）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T03:14:54+08:00
locked_files:
  - assets/scripts/core/life/LifeEncounterSettlement.ts
  - assets/scripts/core/managers/GameSession.ts
  - assets/scripts/core/services/PlayerSaveService.ts
  - assets/scripts/shared/life/InteractionQuota.ts
  - assets/scripts/shared/life/InteractionQuota.ts.meta
  - assets/scripts/shared/life/LifeEncounterModel.ts
  - assets/scripts/ui/life/InteractionQuota.ts
  - assets/scripts/ui/life/LifeEncounterModel.ts
  - docs/tasks/PROG-2-10921_task.md
notes: 模組邊界修正；core 不再匯入 ui。run-cli 失敗與稀疏工作樹缺圖有關（基準 1 項，cutinSupport.ts:99 戰場專家處理中）；缺 .meta 為 int-1207 既有，待 Cocos 建置產生。
---

# PROG-2-10921 模組邊界修正：core 不再依賴 ui

## 依據
- 整合分支 claude-haiku/int-1207（PR #3246）compute-gate standard 的「模組邊界守衛」指出 core 匯入 ui。
- 規則：core/ 只可引用 shared/（tools_node/check-import-boundaries.js）。

## 範圍
- 搬移 `assets/scripts/ui/life/LifeEncounterModel.ts` → `assets/scripts/shared/life/LifeEncounterModel.ts`（純邏輯，無 cc 依賴）。
- 搬移 `assets/scripts/ui/life/InteractionQuota.ts`（＋ .meta）→ `assets/scripts/shared/life/InteractionQuota.ts`（純邏輯，只讀 JSON 資源）。
- 原 ui 路徑保留 `export *` 轉出，ui 端與測試的既有 import 不變。
- 更新 core 端引用：`core/life/LifeEncounterSettlement.ts`、`core/managers/GameSession.ts`、`core/services/PlayerSaveService.ts`。

## 驗收
- core → ui 匯入為 0。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- 相關單元測試（LifeEncounterModel / LifeEncounterSettlement / InteractionQuota）通過。
- 行為不變。

## 狀態
- 進行中（整合分支 claude-haiku/int-1207-boundary）。
