---
id: PROG-2-11120
title: 戰場「按了沒反應」回饋補齊（結束回合／支援卡冷卻／locked 文案／代打灰鈕／奧義 SP 灰階）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T05:45:00+08:00
doc_id: doc_task_4010
---

# PROG-2-11120 戰場「按了沒反應」回饋補齊

## 依據
- 側邊筆記 `battle-disabled-feedback-1208.md`（2026-12-08 唯讀稽核，基準 aab3adb2e），每項已對 origin/master 7b3e03937 重新查證。

## 範圍（不改任何可用條件與戰鬥規則）
- 敵方回合點結束回合：`TurnFlowManager.onEndTurn` 擋下時 toast；`AutoEndTurnHint.isEndTurnLocked` 納入 `advancing`，結束回合鈕灰階。
- 結束回合在排程自動結束中（`_autoEndPending`）：點擊 toast「自動結束回合中」。
- 支援卡冷卻中點發動：toast 剩餘回合數（`battle.support.activate.cooling`）。
- 支援卡 `locked`：改用 `battle.support.activate.locked`（「目前無法發動」），不再誤報「場上沒有可作用的部隊」。
- 奧義鈕 SP 未滿：只做灰階（不動美術），按鈕保持可點以顯示既有 toast。
- 新文案四語系（zh-TW／zh-CN／en／ja），只新增鍵，不改舊鍵（與 #3386／#3392／#3395 疊加鏈相容）。

## 不在範圍
- 稽核第 5 項（硬寫中文的極速決戰／單挑／部署文案）未列入本次派工。

## 驗收
- `tests/AutoEndTurnHint.test.ts` 補 `advancing` 案例；四語系鍵齊全且不含「AI」「系統」。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤數 0。
- 單元測試（tests/run-cli.ts）全過；compute-gate standard 通過。
- 草稿 PR，不合併、不建置。

## 待裁定
- 無。

## notes
- 2026-12-08 | in-progress | 開卡上鎖（PROG-2-11120，reserve 無衝突）
- 2026-12-08 | done | tsc 0 錯；run-cli ALL PASS 11956；compute-gate standard 14/14 通過；委任開啟維持不灰鈕（PROG-2-10557 契約） | 結束回合敵方行動 toast＋灰鈕、排程中 toast、支援卡冷卻剩回合 toast、locked 新文案、奧義 SP 未滿灰階 | 草稿 PR，不合併
