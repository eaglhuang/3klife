---
doc_id: doc_task_4351
id: "PROG-2-11250"
task_id: "PROG-2-11250"
title: "棋盤落地閃光材質釋放（BoardRenderer playCellImpact）"
owner: "ClaudeCode_claude-opus-5-5"
priority: "P2"
status: "done"
type: "implementation"
phase: "M0"
created: "2026-12-08"
created_by_agent: "ClaudeCode_claude-opus-5-5"
started_at: "2026-12-08T12:00:00+08:00"
started_by_agent: ClaudeCode_claude-opus-5-5
related_cards: []
depends: []
notes: "2026-12-08 | 狀態: done | 驗證: 已確認 origin/master BoardRenderer.ts playCellImpact 每次 new Material，finishImpactFx 只銷毀節點；單元測試 ALL PASS、tsc 0 錯、compute-gate standard 通過 | 變更: 閃光結束與清除時釋放材質（BoardImpactFxMaterial.ts 純函式）；新增 tests/BoardRendererImpactFlash.test.ts | 阻塞: 無"
---

# PROG-2-11250 棋盤落地閃光材質釋放（BoardRenderer playCellImpact）

## 摘要
- `assets/scripts/battle/views/BoardRenderer.ts` 的 `playCellImpact` 每次閃光都 `new Material()`，`finishImpactFx` 與 `clearActiveImpactFx` 只銷毀節點，材質未釋放。
- 修正：閃光結束或清除時一併釋放該閃光材質，並補單元測試。

## 驗證條件
- 每次 `finishImpactFx`、`clearActiveImpactFx` 會釋放該閃光的材質。
- 單元測試覆蓋：完成後材質被銷毀、清除時全部材質被銷毀、重複完成不重複銷毀。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數為 0；`tests/run-cli.ts` 全部通過；`compute-gate --profile standard` 通過。

## 交付物
- assets/scripts/battle/views/BoardRenderer.ts
- assets/scripts/battle/views/BoardImpactFxMaterial.ts（＋ .meta；不依賴 cc 的釋放函式，避免 tsc 測試設定把 Cocos 元件拉進型別檢查）
- tests/BoardRendererImpactFlash.test.ts

## 相關聯任務卡
- 無
