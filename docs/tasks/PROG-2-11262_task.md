---
id: PROG-2-11262
title: 俘虜被俘季數與所屬勢力（監獄資料補欄位，僅資料與測試）
status: done
completed_at: 2026-12-09T02:30:00+08:00
completed_by_agent: ClaudeCode_claude-opus-5-5
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T01:20:00+08:00
doc_id: doc_task_4286
---

# PROG-2-11262 俘虜被俘季數與所屬勢力

## 依據
- 戰場專家核對結論：`side-session-notes/.../night-1208/prisoner-conclusion.md`（以程式為準，已自行核對）。
- 監獄畫面要顯示「被俘日期」與「所屬勢力」，但 `prison.pending` 與 `prison.prisoners` 都沒有這兩欄。

## 範圍
- `assets/scripts/core/systems/PrisonerOfWar.ts`：`PendingPrisoner`、`PrisonEntry` 加選填欄位 `capturedSeason`（被俘當下累計季數）與 `factionId`（所屬勢力）；新增 `captureMetaFields`、`withCaptureMeta`；`normalizePrisonState` 對新欄位只保留型別正確的值。
- `assets/scripts/core/managers/GameSession.ts`：`capturePrisoner` 寫入兩欄；`resolvePrisoner` 收押時沿用；`prison` getter 的 pending 複製保留新欄位。
- 勢力來源：敵將資料既有的 `faction` 欄位（`GeneralConfig.faction`）。取不到（非字串或空字串）就不寫，不自創對照表。
- `tests/PrisonerCaptureMeta.test.ts`（新）：舊存檔缺欄位、壞值丟棄、捕獲寫入、收押沿用、無勢力不寫、存讀檔往返、getter 副本。

## 不做
- 不做任何畫面（監獄 UI、勸降／容量／產出數值皆不動）。
- 不新增勢力對照表；不改 `prisonCapacityOf`、勸降率、產出。

## 驗收
- 舊存檔缺欄位讀取不壞檔，新欄位為空。
- 存讀檔往返後 `capturedSeason`、`factionId` 保留。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `npm run test:unit` 全部通過（含新測試）。
- `compute-gate --profile standard --agent-feedback` 通過。

## 鎖定檔案
- `assets/scripts/core/systems/PrisonerOfWar.ts`
- `assets/scripts/core/managers/GameSession.ts`

## notes
- 狀態: 完成（資料與測試；畫面未做）。
- 變更: PendingPrisoner／PrisonEntry 加選填 capturedSeason、factionId；capturePrisoner 寫入（勢力取 GeneralConfig.faction，空值不寫）；收押沿用；normalizePrisonState 僅保留型別正確值；prison getter 保留欄位。
- 驗證: tsc 0 錯；npm run test:unit 12207 passed（含新 PrisonerCaptureMeta 5 項）；compute-gate standard 15/15。
