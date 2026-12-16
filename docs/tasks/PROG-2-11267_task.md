---
id: PROG-2-11267
title: 生活技能作品說明補齊：40 項技能 × 4 階共 160 件作品的白話說明（四語）＋JSON 驗證
status: done
completed_at: 2026-12-09T12:00:00+08:00
completed_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-09T10:00:00+08:00
started_by_agent: ClaudeCode_claude-haiku-5-5
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
doc_id: doc_task_4289
---

# PROG-2-11267 生活技能作品說明補齊

## 依據
- origin/master 上 life-skill-works.json 已對 50 項技能各列 4 階作品（名稱、基礎價格、tags 皆在），不缺作品本體。
- 實際缺口：只有 #3503 補的 10 項（trading、archery、horse_care、ferrying、tofu、divination、hunting、massage、woodcutting、foraging）有 `descKey` 與四語說明；其餘 40 項 160 件沒有說明。

## 範圍
- `assets/resources/data/life-skill-works.json`：160 件作品加 `descKey`（`<nameKey>.desc`）。
- `assets/resources/i18n/parts/T12.{zh-TW,zh-CN,en,ja}.json`：各補 160 條說明鍵。
- `tests/LifeSkillWorks.test.ts`：新增 TC-LIFE-15（50 項各 4 階、作品 id 不重複、說明鍵齊全、四語非空、禁用詞、價格遞增）。

## 不做
- 不改價格、不改名稱、不改 tags（喜好 tag 沿用既有資料，未擅自改動送禮對應）。
- 不動戰場、傳承、學府檔。

## 驗證
- tsc（tsconfig.test.json）錯誤 0。
- LifeSkillWorks 測試套件 8/8 通過（含新增 TC-LIFE-15）。
- compute-gate quick 5/5 通過。
- 全量 run-cli 不在本機跑，以 PR 上 CI 為準。

## notes
- 2026-12-09：原派工寫「剩下約 40 項沒有作品」，實查 origin/master 已 50 項各 4 階；真正缺口是 40 項（160 件）的說明文字與 descKey，本卡補上。
