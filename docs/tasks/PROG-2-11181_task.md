---
id: PROG-2-11181
title: 生活技能作品草稿併入作品表（34 項＋既有 6 項，每項四階，價格與四語名稱）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-08T17:07:40+08:00
doc_id: pending
completed_at: 2026-12-08T18:30:00+08:00
completed_by_agent: ClaudeCode_claude-haiku-5-5
---

# PROG-2-11181 生活技能作品草稿併入作品表

## 依據
- 12/08 作品草稿（works-draft.json，44 項技能、193 件）併入 life-skill-works.json。PM 價格區間：1 階 15-60、2 階 60-150、3 階 150-350、4 階 350-800。

## 範圍
- `assets/resources/data/life-skill-works.json`：併入 34 項草稿技能（每項取每階一件，id 改為 work_<skill>_<tier>，價格與 grainValue 欄位）；既有 6 項補 basePrice、grainValue、nameKey。
- `assets/resources/i18n/parts/T12.{zh-TW,zh-CN,en,ja}.json`：160 件作品名稱四語（新分檔，待分檔載入器合併）。
- `tests/LifeSkillWorks.test.ts`：TC-LIFE-08 多餘技能檢查改對照 catalog；新增 TC-LIFE-13（技能存在於 catalog、價格落區間、四語名稱齊全）。

## 不做
- 10 項草稿技能（archery、divination、ferrying、foraging、horse_care、hunting、massage、tofu、trading、woodcutting）草稿只有 1～3 階，缺 4 階，未併入；草稿原檔保留於 scratchpad。
- 草稿多出的第 5 件與同階重複件未併入（作品表每技能每階一件）。
- 不改主 i18n 總檔、不改 LifeProtoScene、不動戰場與傳承檔案。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- run-cli 全過；compute-gate quick 通過。

## 收尾
- PR #3461（草稿狀態，未合併；總 PM 決定是否合併）。compute-gate standard 14/14 通過；CI atm-governance、run-cli 均通過。
- 全量 run-cli 本機未跑（heavy lock 被他人持有），以 CI 為準。

## 待裁定
- 10 項缺 4 階技能是否補做第 4 階。
- 草稿多出的件數是否另開作品池。
- 作品表格式：草稿的 giftTags 與既有 tags 語意不同，本次新增 giftTags 欄位並保留既有 tags。
