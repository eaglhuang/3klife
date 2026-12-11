---
task_id: PROG-2-11414
status: in-progress
started_at: 2026-12-09T10:30:42+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
---

# [PROG-2-11414] 小兵／騎兵 Spine 動作覆蓋測試

## 範圍
- 依 night-1209 troop-anim-audit 的盤點，純資料驗證：我方藍版與敵方紅版每個兵種（步槍弓盾工醫水、精銳步盾、騎兵）設定的動作（idle／move／retreat／attack／hit／dodge／fall），必須在骨架 JSON 的 animations 找到，或其 fallback 存在。
- 新增測試 tests/TroopSpineClipCoverage.test.ts，不改程式與美術素材。

## 未完成
- 行進跑步段（infantry 等僅有 walk）、騎兵圖集壓縮、步兵符號、連弩手／虎豹騎美術：需美術或設計決定，不在本卡。

## notes
- 2026-12-09 | 狀態: in-progress | 驗證: 待跑 test:unit | 變更: tests/TroopSpineClipCoverage.test.ts | 阻塞: 無。
