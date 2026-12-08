---
doc_id: doc_task_4193
id: PROG-2-11204
title: 每場 2～3 個小戰功目標（開戰看得到、結算逐項打勾）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T18:10:00+08:00
---

# PROG-2-11204 每場小戰功目標

## 依據
- 使用者 12/08 選定；側邊筆記 `battle-depth-proposals-1208.md` 第 5 節。
- doc_spec_0353 §1（主題關卡戰術通關目標）、doc_spec_1186（獎勵框架）。

## 範圍與數值
- 每場三項（取勝類、戰場類、施放／部署類各一），同一關同一季固定；首戰教學不出。
- 目標與版面在 `assets/resources/data/battle-feats.json`。
- 賞銀 20／40（`reward-config.json` 兩個套件）；打勝才發，同一關同一項每季限領一次；援兵改判、跳過演出不算自己打贏；QA 預覽不發。
- 不改勝負條件。

## 驗收
- `tests/BattleFeats.test.ts`、tsc 0 錯、完整單元測試、compute-gate standard。
- 實跑畫面：尚未建置。

## notes
- 2026-12-08 | in-progress | 開卡上鎖
- 2026-12-08 | 狀態: done（草稿 PR；實跑待做） | 驗證: tsc 0 錯；run-cli ALL PASS 12121（3 skipped）；compute-gate standard | 變更: BattleFeats、BattleFeatsDirector、BattleFeatsPanel、BattleUIBridge 接線、兩個賞銀套件、四語系 | 阻塞: 版面位置與觸控尚未實跑看圖
- 2026-12-08 | 狀態: done | 驗證: tsc、完整單元測試、compute-gate standard 重跑 | 變更: 覆查修正，主將出陣不計入部署數與兵種數；併最新 master | 阻塞: 版面尚未實跑看圖
