---
doc_id: doc_task_4328
id: PROG-2-11308
title: 首戰新手提示小修：撤退文案與 2 倍速提示（只改文案與提示，不改規則）
status: done
started_at: 2026-12-09T14:00:00+08:00
started_by_agent: ClaudeCode_claude-opus-5-5
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
---

# PROG-2-11308 首戰新手提示小修

## 依據
- 來源：`side-session-notes/night-1208/newbie-gaps.md`（origin/master c04f9fa21 唯讀盤點），逐條查證後只採兩項。

## 範圍
- 項目 2：教學戰「退」的文案寫「結束教學進入政廳」，但程式 `BattleController.retreatBattle` 是 `enemy-win` + `retreated: true`（判定戰敗），撤退需按兩次確認（`retreatClick`）。改 `stalemate`／`retreat` 文案（zh-TW 後備＋四語系），與現行行為一致。
- 項目 6：2 倍速只寫戰報（`BattleScene.ts` 的 `battleLogPanel.append`）。保留戰報，另加一則沿用 `deployRuntime.showToast` 的短暫提示，新增四語系鍵 `ui.battle.tutorial.speed_x2_toast`。

## 不做
- 不改任何戰鬥規則、數值（`tutorialStartSpFull`、`TUTORIAL_TURN_LIMIT`、撤退判敗皆不動）。
- 不處理 newbie-gaps 其餘項目（1、3、4、5、7–12）。

## 驗證
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `npm run test:unit`（含 BattleCoach、FirstBattlePace、TileBuffLegend 相關測試）。
- `compute-gate --profile standard --agent-feedback`。
- 不實跑 UI（未建置）；提示呈現留待實機確認。

## notes
- 2026-12-09：開卡並上鎖，依 side-session 派工執行。
- 驗證結果：tsc 錯誤 0；test:unit 12390 通過、1 失敗（POST /sync/pull 驗證身分，伺服器同步測試，與本次改動無關，未在 master 上另行比對）；compute-gate standard 15/15 通過。
