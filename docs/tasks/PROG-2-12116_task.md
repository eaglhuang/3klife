---
id: PROG-2-12116
title: 市井大街店名候選資料（shop-names）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T10:42:42+08:00
---

# PROG-2-12116 市井大街店名候選資料

## 依據
- 市井大街版面見 `assets/resources/data/life-proto-street.json`，`venues` 共 17 個場景（含 `mkt_street` 街口），順序即版面順序。

## 範圍
- 新增 `assets/resources/data/life-shop-names.json`（schema `life-shop-names.v1`）。
- 每棟 17 個 venueId 各 3 個候選店名，四語系（zh-TW／zh-CN／en／ja）。
- 店家招牌標語一句（`signboardSlogan`），春夏秋冬促銷標語各一句（`seasonPromoSlogans`），四語系。
- 補 `.meta`。
- 不改程式、不改 i18n 表。

## 驗收
- JSON 可 parse；venueId 順序與 `life-proto-street.json` 的 `venues` 相同；每棟 3 名、四語系皆有值。
- CI 全綠後合併。
