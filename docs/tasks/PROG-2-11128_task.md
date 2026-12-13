---
doc_id: doc_task_4091
id: PROG-2-11128
title: 戰場特效參數重用（暴擊／倒下／減少動態衍生參數快取，天氣線條方向快取）
status: in-review
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T00:17:00+08:00
---

# PROG-2-11128 戰場特效參數重用

## 依據
- 效能筆記 battle-perf-spine-1208.md：每次出招重複配置物件。以 origin/master dae9f0af3 實際內容為準（筆記行號已過時：天氣小點 Sprite 池已於 40666a16d 完成）。

## 範圍
- `assets/scripts/battle/views/AttackVfxPlayer.ts`：新增 `derivedParams` 快取；playCrit、playDefeat、減少動態箭釘入震顫改走快取。畫面參數不變。
- `assets/scripts/battle/views/WeatherFxLayer.ts`：線條方向只在角度改變時重算。
- `tests/AttackVfxParamReuse.test.ts`：原始碼比對測試（同 ArrowShotLifecycle 做法）。

## 驗收
- 未實跑：工作樹無 node_modules，依總 PM 指示停止新的 npm ci 與建置。待套件就緒後需跑 tsc -p tsconfig.test.json 與 run-cli 單元測試。

## notes
- 2026-12-08 | in-review | 草稿 PR；tsc／單元測試／compute-gate 未跑（C 槽空間不足，停手）| 參數重用改動已寫入，待補驗證
- 2026-12-08 | in-review | 併入最新 master 後補驗：修 playCrit 型別錯誤 TS2345（kind／palette 改取 cfg.critBurst）；tsc 0 錯、run-cli 12022 全過 3 略過、compute-gate standard 14/14。取代上列「未實跑」。
