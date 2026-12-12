---
id: PROG-2-12044
title: 泡茶茶葉擴充為 12 種＋武將喝茶評語（tea-data）
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-12T16:23:00+08:00
doc_id: pending
notes: "2026-12-12 | 狀態: done | 結果: 功能 PR #4224 已合併（feat(tea): 泡茶茶葉擴充為 12 種＋武將喝茶評語）"
---

# PROG-2-12044 泡茶茶葉擴充為 12 種＋武將喝茶評語

## 依據
- 新手開場泡茶小玩法（§19）目前只有 3 款茶葉，需擴充。
- 各品質等級需補武將喝茶評語，白話好笑，依茶的好壞分流。

## 範圍
- `assets/resources/data/life/tea-brewing.json`：茶葉 12 種，每款含最佳水溫、時間區間、季節、稀有度、取得方式（acquire）；新增 `commentKeys`（good／ok／bad 各 30 句）。
- `assets/resources/i18n/parts/TEABREW.{zh-TW,zh-CN,en,ja}.json`：新增茶葉名與評語鍵四語系。
- `tests/TeaBrewing.test.ts`：資料檢查由茶葉 3 款改為 12 款（唯一程式面變更，僅數字斷言）。

## 驗收
- 資料 JSON 可 parse；四語系鍵齊全；CI 全綠後合併。

## 待裁定
- 無。

## notes
- 2026-12-12 | in-progress | 資料＋四語系完成，待 CI | 無
