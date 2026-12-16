---
id: PROG-2-12403
title: 季末演出改為所有事件一起演、紅箭頭標起終點
status: in-progress
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-17T01:57:11+08:00
doc_id: pending
---

# PROG-2-12403 季末演出一起演

## 依據
- 使用者：所有事件一起演；總 PM 12/17 通過示意圖並附 6 點修改。

## 範圍
- `core/world/SeasonParade.ts`：事件整理（同諸侯相連、與玩家有關優先、起終點、合併步驟）。
- `ui/world/SeasonParadeLayer.ts`：同時演出、說明自動輪播（點一下快轉）、其他淡到六成、清單與重看。
- `WorldMapPanel`：改用新圖層；演出中地圖鋪滿、只留 ✕。
- `FrontierSilhouetteLayer`：來犯箭頭從寨城到城、兩端標名。
- 只改顯示，不改勢力模擬與勝負。

## notes
- 2026-12-17 | in-progress | 畫面實拍待第 10 版建置。舊 SeasonShowLayer 保留（PR #4657 同檔修改中），兩邊合併後另行刪除。
- 2026-12-17 | in-progress | PR #4696 已開（含 #4652 的提交，#4652 先合）
