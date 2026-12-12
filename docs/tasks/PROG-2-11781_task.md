---
id: PROG-2-11781
title: 學府考場趣聞資料與純函式（期中、期末結算用，本卡不接畫面）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-12T05:00:00+08:00
doc_id: pending
---

# PROG-2-11781 學府考場趣聞資料與純函式

## 依據
- 使用者 12/12 派工（代號 midquiz）：期中、期末考結算時隨機跳一則考場小插曲，例如「隔壁的張飛把考卷寫成了酒單」。

## 範圍
- `assets/resources/data/academy-exam-anecdotes.json`：五間學府各 6 則，每則為鍵加適合的成績等級（gradeFit）。
- `assets/scripts/core/systems/nurture/AcademyExamAnecdote.ts`：純函式 `pickAcademyExamAnecdoteKey(學府, 成績等級, seed)`，回傳趣聞鍵或 null。
- `assets/resources/i18n/parts/ACADEXAM.{zh-TW,zh-CN,ja}.json`：三語文字。en 未補（依派工），缺 en 分檔時回退 zh-TW。
- `tests/AcademyExamAnecdote.test.ts`：資料數量、等級覆蓋、三語完整、seed 固定與覆蓋、邊界值。

## 不做
- 不接結算畫面，不改 Flow 三檔與 en.json。

## 驗收
- 新測試 7 項全數通過（以 ts-node 單獨執行該 suite）。
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- compute-gate quick 5/5 通過。

## notes
- 2026-12-12 | done | 新卡上鎖後實作；tsc 0 錯；新測試 7/7 通過；compute-gate quick 通過 | 趣聞資料＋純函式＋三語＋測試 | 接結算畫面與 en 翻譯待後續卡
