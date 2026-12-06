---
id: PROG-2-10946
title: 洛陽、許昌特產商品補齊（玉器雕件、精製宣紙）與稀有特產單價定價
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T10:00:00+08:00
doc_id: doc_task_3812
---

# PROG-2-10946 洛陽、許昌特產商品補齊與稀有特產定價

## 依據
- PR #3252（PROG-2-10924）為洛陽、許昌新增稀有特產 good_calligraphy、good_stargazing。
- 審查發現：洛陽常見特產 good_jade_carving、許昌常見特產 good_paper_making 不在商品表；兩稀有特產的基礎單價（20、26）低於常見特產帶。

## 範圍
- `assets/resources/data/market-goods-provisional.json`
  - 新增 good_jade_carving（玉器雕件，常見單價 40）、good_paper_making（精製宣紙，常見單價 35）。
  - good_calligraphy 單價 20 改為 150、good_stargazing 單價 26 改為 160（稀有帶 120～300）。
  - 名稱四語系（zh-TW／zh-CN／en／ja）齊全；換糧值皆為 0（工藝類）。
- `tests/CityProfile.test.ts`：新增三項測試（常見與稀有特產 id 皆可在商品表解析；稀有單價高於同城每一項常見特產；特產商品名稱四語系齊全）。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- CityProfile 測試套件 12 項全過。
- 全量 run-cli 與 compute-gate quick 於重工作鎖下執行（見 notes）。

## 待裁定（回報用）
- good_jade_carving 暫借 skillId `carving`，good_paper_making 暫借 skillId `calligraphy`；生活技能目錄無玉雕、造紙項目，需 PM 決定是否新增技能或改對應。
- 許昌常見特產 good_farming 單價 10，低於常見帶 20～60，屬既有資料，本卡未改。

## notes
- 2026-12-07 | in-progress | 開工：自分支 claude-haiku/city-rare-specialty-1207 開 claude-haiku/city-goods-fill-1207 | 補商品＋改稀有單價＋三項測試 | 無
- 2026-12-07 | done | tsc 錯誤 0；CityProfile 12/12 通過；compute-gate quick exit 0；run-cli 11405 過、14 敗，皆為缺美術檔（稀疏工作樹未簽出 artwork）與 Set/Map 掃描，不在本卡 diff 內 | 商品補齊＋稀有單價＋三項測試 | 見待裁定：skillId 暫借、good_farming 單價未改；需 PM 確認
