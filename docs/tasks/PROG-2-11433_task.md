---
task_id: PROG-2-11433
status: done
started_at: 2026-12-09T14:20:00+08:00
started_by_agent: ClaudeCode_claude-opus-5-5
---

# [PROG-2-11433] 敵方騎兵紅骨架過時註解與設計文件對齊

## 範圍
- night-1209 troop-anim-audit 缺口 2：程式已接上 soldier_cavalry_red（敵方騎兵紅骨架），但設計文件仍寫騎兵「未做」，程式註解也仍寫「沒有紅騎兵骨架」「騎兵目前只有我方藍色版」。
- 只改註解與文件敘述，不改任何執行邏輯與素材。
- 修改檔：assets/scripts/battle/shared/UnitPresentationConfig.ts（3 處註解）、docs/battle-chibi-troop-design.md（騎兵列狀態）。
- 既有 tests/UnitPresentationCore.test.ts 已斷言敵方騎兵路徑為 soldier_cavalry_red 且無 tint，以及缺紅骨架時的退回鏈，本卡不另加測試。

## 未完成
- 騎兵圖集壓縮、行進跑步段、步兵符號（劍 vs 大刀）、連弩手／虎符美術：需美術或設計決定，不在本卡。

## notes
- 2026-12-09 | 狀態: done | 驗證: tsc -p tsconfig.test.json 0 錯；npm run test:unit 13377 passed、4 skipped；compute-gate quick 5/5 | 變更: UnitPresentationConfig.ts 註解（3 處）、battle-chibi-troop-design.md 騎兵列 | 阻塞: 無。
