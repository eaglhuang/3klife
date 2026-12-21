---
id: PROG-2-12588
title: 編隊戰前提示：底列頭像顯示可用奧義與軍師戰法圖示，「？」開說明
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-20T21:00:00+08:00
completed_at: 2026-12-20T21:30:00+08:00
doc_id: doc_task_6438
---

# PROG-2-12588 編隊戰前提示奧義與軍師戰法

## 依據
使用者 12/20：兩位副將上場後依個性各放一次奧義與軍師戰法；戰前編隊時要提示可用的奧義與軍師戰法。總 PM 指示：純 UI、圖示為主、文字收進「？」鈕。本卡只做提示，不改戰場規則（副將自動施放另開卡）。

## 變更
- 新增 `assets/scripts/ui/core/SortieSkillHint.ts`（純函式）：`sortieSkillHintOf` 取已配置戰法、已解鎖／未解鎖奧義；`buildSortieSkillHintBody` 組說明文字。
- `SortieRosterStrip.ts`：每格頭像左下「奧」「戰」小圓圖示（有才顯示，Graphics 畫、不載圖）、右上「？」鈕；點「？」呼叫 onInfo，其餘觸碰維持原行為。
- `SortieSetupController.ts`：`SortieStripCell` 加 `tacticCount`、`ultimateCount`。
- `LobbySortieSetup.ts`：「？」開 `DetailSubWindow`（沿用武將技頁的戰法／奧義定義快取）。
- 測試：`SortieRosterStripAndBestLineup.test.ts` 加一則。

## notes
- 狀態: 完成。驗證: 該 suite 11 則通過，tsc 對 Sortie 相關檔無錯誤（worktree 無 node_modules，其他錯誤皆為缺套件）；未實機點擊，編輯器預覽尚未驗。
- 「奧」圖示只計已解鎖（isUnlocked）的奧義；新抽武將 0 轉時多半只有「戰」。顏色與位置為估計，需實看調整。
- 說明文字為中文寫死（奧義名稱與描述本來就在資料檔）；「奧義與軍師戰法」「【奧義】」等標籤尚未進四語，請翻譯管理員接手。
