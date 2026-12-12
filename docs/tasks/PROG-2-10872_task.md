---
id: PROG-2-10872
title: 生活線 i18n 缺漏補齊與硬寫字串盤點
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-06T14:45:00+08:00
doc_id: pending
---

# PROG-2-10872 生活線 i18n 缺漏補齊與硬寫字串盤點

## 依據
- 生活線（大街、偶遇、市場、府庫、俸祿）程式引用的 i18n 鍵，部分在四語系缺漏，玩家會看到原始鍵名。
- 部分玩家可見中文仍寫死在 .ts 內，需盤點後交由程式卡接線。

## 範圍
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：補 `life.street_entry.not_target`、`life.encounter.not_applied`。
- `docs/遊戲規格文件/系統規格書/生活線硬寫字串清單_1207.md`：列出 .ts 內硬寫玩家可見字串（檔案:行、字串、建議 key）。
- 不改任何 .ts。

## 驗收
- 四語系生活線鍵齊全；tsc（test）錯誤 0；compute-gate quick 通過。

## 待裁定
- 無。

## notes
- 2026-12-06 | done | 四語系補 life.street_entry.not_target、life.encounter.not_applied；life 鍵 0 缺漏（validator 剩餘 missing 皆非生活線）；硬寫字串清單 115 行（玩家可見 4 處）；tsc test 0 錯；compute-gate quick 4/4 | 無 .ts 改動 | LifeProtoScene 移除退回字面值、名冊改走資料檔、LifeSkillHighPerks 標記、MarketSellPanel 排版改格式字串，需程式卡接線
