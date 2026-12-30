---
doc_id: doc_task_4177
id: PROG-2-11208
title: 812x375 單挑接受／拒絕鈕觸控高提到 48px
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T18:20:00+08:00
---

# PROG-2-11208 單挑接受／拒絕鈕觸控尺寸

## 依據
- 812x375 觸控尺寸盤點（1208）。遊戲實際顯示的是 `DuelChallengeFallback`（場景未綁定 duelChallengePanel），原鈕高 64 設計單位，約 22 CSS px。

## 範圍
- `assets/scripts/battle/views/DuelChallengeFallback.ts`：依螢幕倍率把鈕高撐到 48 CSS px，卡片同步加高；1920x1080 版面不變。
- `tests/DuelChallengeFallback.test.ts`：版面幾何測試。
- 引導四鈕、GuideResume、戰報展開已由 PR #3380（PROG-2-11098）涵蓋，本卡不重做。

## 驗收
- 812x375 鈕高不小於 48 CSS px，兩鈕不重疊、不蓋提示文字。
- tests tsc 0 錯、完整單元測試、compute-gate standard 通過。

## notes
- 2026-12-08 | in-progress | 只通過版面幾何單元測試，未建置實跑。
- 2026-12-08 | done | tests tsc 0 錯；run-cli 12117 passed、3 skipped；compute-gate standard 14/14。引導四鈕、GuideResume、戰報展開待 PR #3380 合併。
