---
doc_id: doc_task_3992
id: PROG-2-11092
title: 戰場結算窗演出補強（減少動態、逐列淡入可跳過、觸控按鈕 48px）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-07T14:00:00+08:00
---

# PROG-2-11092 戰場結算窗演出補強

## 依據
- 結算窗（ResultPopupComposite）盤點：卡片彈入與勝利標題回彈沒有讀減少動態設定；明細列一次全部出現；按鈕高度沒有下限。
- 盤點筆記：`C:\Users\User\AppData\Local\Claude-Data\claude_pzs8sxrjxfjjc\side-session-notes\local_8bc3c992-b413-4577-892e-d200a7c5a80d\result-screen-polish-1207.md`

## 範圍（表現層，不動戰鬥規則與獎勵數值）
- `assets/scripts/shared/ResultRevealPlan.ts`（新）：純函式 `planResultReveal`（卡片彈入、標題回彈、逐列淡入延遲）與 `touchButtonHeight`（48px 下限）。
- `assets/scripts/ui/components/ResultPopupComposite.ts`：
  - 開啟時讀一次 `loadReduceMotionPref()`；減少動態時卡片不縮放、標題不回彈、明細直接顯示。
  - 明細列逐列淡入（節點重用，列節點帶 UIOpacity）；點結算卡即跳過到全部顯示。
  - 返回／再戰／建議／阿米重打／展開鈕高度不足 48px 時補到 48px。
- `tests/ResultRevealPlan.test.ts`：純函式測試。

## 不做
- 數字跳動（明細列是預先排好的文字，沒有結構化數值欄位，本卡不改資料格式）。
- 新玩法、獎勵數值、四語系新字串。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 0 錯。
- `tests/run-cli.ts` 全過。
- `compute-gate.js --profile quick --no-stop` 通過。
- 實機畫面與觸控命中需使用者在 Cocos 預覽確認（本卡未實跑）。

## notes
- 2026-12-07 | in-progress | 開工，從 origin/master 3f849176 開工作樹 | 盤點與實作中
- 2026-12-07 | done | tsc 0 錯；run-cli ALL PASS 11903（新增 ResultRevealPlan 6 項）；compute-gate quick 4/4 | 減少動態接結算窗、逐列淡入可點卡跳過、觸控鈕 48px 下限；數字跳動未做（資料無數值欄位）；實機待確認 | 盤點檔見 side-session-notes/result-screen-polish-1207.md
