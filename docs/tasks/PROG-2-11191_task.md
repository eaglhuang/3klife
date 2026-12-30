---
doc_id: doc_task_4147
id: PROG-2-11191
title: 戰場奧義精力不足時灰態與原因提示
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T17:20:29+08:00
---

# PROG-2-11191 戰場奧義精力不足時灰態與原因提示

## 原因
- 奧義小窗與奧義鈕只看 SP（PROG-2-10809／11120）；精力閘門（超過一半才可發動）只在施放當下由 BattleSkillDispatcher 擋下，原因僅寫進戰報。

## 範圍（只加回饋，不改消耗數值與戰鬥規則）
- 奧義小窗：精力不足的列灰態、標「精力不足」，點了提示原因與目前百分比，不施放。
- 奧義鈕：SP 滿但精力不足時灰階、不亮「發動」、寫「精力不足」；仍可點開小窗。
- 四語系新增兩組鍵。判定沿用 VitalityBattleGate。
- 音效：現有沒有「不可用」提示音，不新增。
- 不改放招流程（避免與 PROG-2-11160 衝突）。

## 驗收
- tests/UltimateVitalityShort.test.ts；tsc 0 錯；run-cli 全過；compute-gate standard 通過。

## notes
- in-progress | 開卡上鎖
- done | tsc 0 錯；run-cli ALL PASS 12117；與 #3448 的程式檔試併無衝突（僅文件登錄表需解）；未建置、未實機截圖
