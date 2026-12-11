---
id: PROG-2-11210
title: 812x375 支援卡啟用鈕與敵方軍師 chip 熱區提到 48px
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T18:30:00+08:00
doc_id: doc_task_4180
---

# PROG-2-11210 812x375 戰場觸控熱區（支援卡啟用鈕、敵方軍師 chip）

## 範圍
- `BattleSupportRowComposite.ts`：支援卡啟用鈕只放大熱區到 48 螢幕 px，底板尺寸不變。
- `BattleEnemyStrategistChip.ts`：另掛透明熱區子節點（48px 正方，自畫面頂緣往下），chip 本身仍可點。
- `TouchTargetMin.ts`：新增 `battleHitSize`、`enemyChipExtraHit` 純函式（原 44 常數不動）。
- `tests/BattleHit48.test.ts`。

## 不做
- 奧義選擇小窗關閉鈕：草稿 PR #3380（PROG-2-11098）已提到 48，本卡不重做。
- 虎符詳情與虎符卡；支援卡關閉鈕（不在本次清單）。

## 限制
- 敵方軍師補熱區在資源列說明鈕會重疊的比例（例如 16:9 手機）不啟用。
- 未做 Cocos 建置，尺寸為推算，待實機量測。

## 驗收
- tests tsc 0 錯、完整單元測試、compute-gate standard。

## notes
- 狀態: done（草稿 PR）。
- 驗證: tests tsc 0 錯；run-cli 12118 passed、3 skipped；compute-gate standard 14/14。
