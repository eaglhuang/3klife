---
doc_id: doc_task_4101
id: PROG-2-11130
title: 戰場冷載入早按的點擊不再默默丟掉（載入期間輸入閘門）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T08:52:00+08:00
---

# PROG-2-11130 戰場載入期間輸入閘門

## 依據
- 側邊筆記 `battle-timelimit-1208.md`；對 origin/master 7cc2486c1 查證程式屬實。
- `BattleScene.start()` 在 `await spineWarm` 之後才 `subscribeEvents`；`onLoad` 的 `BlockInputEvents` 掛在 Canvas 本身，擋不到子節點。

## 範圍
- 新增 `BattleStartupInputGate`：Canvas 最上層的透明攔截子節點，取代原本無效的 Canvas 攔截。
- 畫面揭露時放行；`start()` 的 `finally` 保證失敗路徑也放行。
- 載入中回饋沿用既有進度條（`battle.scene.preparing`），不新增文案。
- 不改戰鬥規則、時限。

## 驗收
- `tests/BattleStartupInputGate.test.ts`、tsc 0 錯、完整單元測試、compute-gate standard。
- 實跑（冷載入提早按「自動」）：待磁碟清理，尚未建置。

## notes
- 2026-12-08 | in-progress | 開卡上鎖
- 2026-12-08 | 狀態: 程式完成，實跑待磁碟清理 | 驗證: tsc 0 錯；run-cli ALL PASS 12001（3 skipped）；compute-gate standard 14/14 | 變更: BattleStartupInputGate、BattleScene 接線、測試 | 阻塞: C 槽空間不足，總 PM 通知前不建置
- 2026-12-08 | 狀態: done | 驗證: 派工指示本 PR 已通過實跑驗證；併最新 master 後重跑 tsc 與完整單元測試、CI 全綠才合併 | 變更: 併入 origin/master、登錄表重新配號、收卡 | 阻塞: 無
