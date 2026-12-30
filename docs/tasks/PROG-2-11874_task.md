---
id: PROG-2-11874
title: 學府考場趣聞補 10 則（三國人物趣事，本卡不接畫面）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-12T10:08:00+08:00
doc_id: pending
---

# PROG-2-11874 學府考場趣聞補 10 則

## 依據
- 使用者 12/12 派工（代號 quiz2）：在 PROG-2-11781（#4018）的考場趣聞資料內新增 10 則趣味題或趣聞，題材以三國人物趣事為主，並附資料測試。

## 範圍
- `assets/resources/data/academy-exam-anecdotes.json`：五間學府各新增 2 則（每校 6 → 8 則，共 +10），每則附 gradeFit。
- `assets/resources/i18n/parts/ACADEXAM.{zh-TW,zh-CN,ja}.json`：新增 10 組鍵的文字。
- `assets/resources/i18n/parts/ACADEXAM.en.json`（＋ `.meta`，由 ja 分檔的 meta 複製並換新 uuid）：補上英文，四語系齊全。
- `tests/AcademyExamAnecdote.test.ts`：每校筆數改為 8、LOCALES 加入 en、數量與覆蓋測試照新資料。

## 不做
- 不接結算畫面；不改 AcademyFlowView、AcademyFlowController、AcademyFlowWiring、LobbyScene；不改 en.json。

## 驗收
- `npx ts-node --transpile-only ... tests/AcademyExamAnecdote.test.ts` 全數通過。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop` 通過。

## notes
- 2026-12-12 | done | 上鎖（scope 已補）；新增 10 則（每校 +2，共 8 則）；zh-TW／zh-CN／ja 新增、en 分檔原有 30 則保留並接上 10 則；單一 suite 7/7 通過；tsc 錯誤 0；compute-gate quick 5/5 通過 | 趣聞資料＋四語＋測試 | 接結算畫面待後續卡
