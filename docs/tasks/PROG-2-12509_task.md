---
id: PROG-2-12509
title: 飄字方案B：字色維持白，陣營色改放描邊；暴擊金、重擊橘保留
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-19T00:00:00+08:00
doc_id: pending
---

# PROG-2-12509 飄字方案B：陣營色改放描邊

## 依據
- PM 指示（12/19）：接 #4986 方案B，暴擊金、重擊橙保留，陣營色改上在飄字描邊與名字前綴。

## 範圍
- `FloatTextStyle.ts`：dmg_player／dmg_enemy 字色改回白；我方描邊珊瑚紅、敵方描邊冰藍。dmg_crit、dmg_heavy 不動。
- `BattleHitFeedback.test.ts`：飄字樣式測試改為字色白、描邊依陣營分色。

## 未完成
- 名字前綴的陣營色未做：飄字是單一 Label（FloatTextSystem.show 一次一色），前綴要不同色需另建一個 Label 或改 RichText，牽動合併與錯開邏輯，留待 PM 裁決。

## 驗收
- BattleHitFeedback 18 項通過，0 失敗。
- tsc -p tsconfig.test.json --noEmit 0 錯誤。
- 待真窗驗：我方與敵方受傷字描邊顏色不同，暴擊金、重擊橘不變。
