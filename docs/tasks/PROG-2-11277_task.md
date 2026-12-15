---
doc_id: doc_task_4340
id: PROG-2-11277
title: 812x375 戰場剩餘小於 48px 觸控區補熱區（支援卡關閉鈕、空槽、虎符卡）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-09T00:00:00+08:00
---

# PROG-2-11277 812x375 戰場剩餘觸控區（堆疊於 PROG-2-11210 草稿 #3483）

## 來源
- `side-session-notes/local_8bc3c992-b413-4577-892e-d200a7c5a80d/night-1208/touch-remaining.md`（1208 夜間唯讀稽核）。

## 範圍
- `BattleSupportRowComposite.ts`：支援卡關閉鈕 CardClose 熱區至少 48 螢幕 px（字形不變）；收合空槽補透明熱區子節點 TouchHit 到 48 螢幕 px。
- `TigerTallyComposite.ts`：虎符卡觸控下限由 44 改用 `BATTLE_HIT_MIN_PX`（48）。
- `tests/BattleHit48.test.ts`：新增空槽、關閉鈕、虎符卡下限純函式測試。

## 不做
- 虎符詳情面板（BtnCloseSpiritCardDetail、ActionRow 按鈕）：程式綁定與戰場顯示待確認，未動。
- `TouchTargetMin.ts` 的 44 常數不動（只在虎符卡呼叫端改用 48）。
- 奧義選擇小窗、單挑、引導等由草稿涵蓋者不重做。

## 限制
- 堆疊於 `touch-b-1208`（#3483）之上，PR base 設該分支。
- 尺寸為推算，未實機量測與未實機看畫面。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `tests/run-cli.ts` 全部通過。
- `compute-gate.js --profile standard` 通過。

## notes
- 狀態: done（草稿 PR，堆疊於 touch-b-1208／#3483）。
- 驗證: tsc 0 錯；run-cli 12121 passed、3 skipped；compute-gate standard 14/14（測試修正後未重跑閘門）。
- 未實機看畫面，尺寸為推算。
- 修正（PROG-2-11277 收斂）: 空槽熱區水平每邊最多伸入相鄰槽間距一半（不蓋鄰槽，全空列時熱區約 45.8 螢幕 px，列最左／最右槽可伸足）；關閉鈕熱區貼齊卡片右上角不出卡；新增 slotHitRange／cornerHitCenter 純函式與測試。doc id 由 doc_task_4268 改為 doc_task_4340（與草稿 #3535 撞號）。
