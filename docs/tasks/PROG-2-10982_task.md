---
doc_id: doc_task_3873
id: PROG-2-10982
title: 生活圈貨幣單位用語統一（銀兩／黃金）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T08:00:00+08:00
---

# PROG-2-10982 生活圈貨幣單位用語統一

## 依據
- 草稿清單指出生活圈文字「兩」與「金」混用。
- 已裁決：府庫維持「黃金」；雜貨鋪收「銀兩」（1 金 = 100 銀兩，暫定）；看市集掛單價格沿用該商品所屬貨幣。

## 盤點結果
- 雜貨鋪（`life.market_sell.*`）實際入帳為 silver（`wallet.balance` currency silver），字串卻寫「兩」：改為「銀兩」。
- 市集掛單看板與 NPC 採購（`life.listing_board.*`、`ui.listing.npcBuy`）實際結算為 gold（`NpcMarketSettlement` currency gold），字串寫「金」：改為「黃金」。
- 府庫條與季末發薪（`ui.treasury.*`、`ui.payroll.tax/paid/balance`）為 gold：「金」改為「黃金」。
- 欠薪徽章（`ui.payroll.badge.owed`、`ui.payroll.badge.danger`）與 `ui.payroll.reason.gold`、`ui.payroll.unpaid` 原本無貨幣單位，沿用既有「黃金」字樣，未改。
- 季報（`ui.season_digest.*`）無貨幣單位字串，未改。
- 看市集掛單目前全部 gold，程式內尚無「商品所屬貨幣」欄位；若日後要依商品分幣，需資料欄位，本卡未做。

## 範圍
- `assets/resources/i18n/zh-TW.json`、`zh-CN.json`：上列 11 鍵的值（鍵值不增不刪）。
- `assets/resources/i18n/ja.json`：`life.market_sell.*` 3 鍵，銀兩統一為「銀両」。
- `en.json` 本來已用 silver／gold，未改。
- 不改數值、不改邏輯。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `tests/run-cli.ts`：16 項失敗，抽查的皆為稀疏工作樹缺圖檔（PNG／刀光貼圖／Q 頭／徽章底圖）或與字串無關的既有項（Set/Map 展開、drift 檔）；未在 master 基準上逐項比對。生活圈貨幣相關測試（LifeMarketSell、LifeListingBoardModel、MarketListingBoard、EconomyWalletModel、LifeEconomySeasonE2E 等）通過。
- `compute-gate --profile quick` 4/4 通過。
