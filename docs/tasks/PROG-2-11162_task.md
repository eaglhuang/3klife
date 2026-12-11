---
doc_id: doc_task_4099
id: PROG-2-11162
title: 結束回合二次確認看得清楚、停留時間改真實秒數
status: in-progress
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T13:30:00+08:00
---

# PROG-2-11162 結束回合二次確認看得清楚、停留時間改真實秒數

## 依據
- 玩家走查筆記 `battle-manual-walkthrough-1208.md` 高嚴重度第 1、2 項。

## 查證（建置 play-int-1207-20b7，812x375 實跑）
- 加速（預設開）把 director 的 dt 乘 2，確認提示的 `scheduleOnce(3)` 實際只停 1.5 秒（量得 1512ms）；超過後第二下只會重新出提示，看起來像按鈕沒反應。屬實。
- 兩下間隔 150ms、350ms 都能結束回合，「快速連按被吞」未重現。
- 第 2 回合未部署（場上有第 1 回合的部隊）按結束回合會出確認提示、再按即結束；「完全沒反應、無提示」未重現，原因同上一項。不另做修改。

## 範圍（只改回饋與確認互動，不改回合流程與規則）
- 確認時限改用真實時間 6 秒，不受加速影響。
- 確認中：結束回合鈕換成啟用中外觀（金框發光）、鈕上文字改「再按確認」（四語）；提示框與字放大。不新增動畫。
- 部署、換回合、按鈕鎖定、戰鬥結束時撤銷確認，避免拉長時限後殘留到下一回合。

## 驗收
- `tests/BattleOperationGate.test.ts` 補時限案例；四語鍵齊全。
- tsc 0 錯、單元測試全過、compute-gate standard 通過、812x375 實跑截圖。
- 草稿 PR，不合併。

## notes
- 2026-12-08 | in-progress | 開卡上鎖
- 2026-12-08 | in-progress | 驗證：tsc 0 錯、單元測試 12046 過（3 略過）、compute-gate standard 14/14 | 變更：確認時限真實 6 秒、確認中換金框與「再按確認」、提示放大 | 阻塞：兩次建置（40 分、90 分上限）都沒產出，修改後的實跑截圖未做；草稿 PR #3449
