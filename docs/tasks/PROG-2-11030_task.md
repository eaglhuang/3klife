---
doc_id: doc_task_3905
id: PROG-2-11030
title: 雜貨鋪出售面板空狀態白話引導（庫房無成品時）
status: done
owner: ClaudeCode_claude-haiku-5-5
created_by_agent: ClaudeCode_claude-haiku-5-5
started_by_agent: ClaudeCode_claude-haiku-5-5
started_at: 2026-12-07T13:05:00+08:00
---

# PROG-2-11030 雜貨鋪出售面板空狀態白話引導

## 依據
- 實機 812x375 走進大街雜貨鋪、打開出售面板時，庫房沒有可賣成品，面板只剩空白，新手不知道下一步。

## 範圍
- `assets/scripts/ui/life/LifeMarketSellPanelModel.ts`：空狀態判斷與顯示內容（純函式）。
- `assets/scripts/ui/life/LifeLayoutMetrics.ts`：空狀態引導按鈕的比例版位（純函式）。
- `assets/scripts/ui/life/cocos/LifeMarketSellPanel.ts`：空狀態文字與「去看生活技能」按鈕；按鈕只在 open 時傳入 `onGoSkills` 才顯示。
- `assets/resources/i18n/{zh-TW,zh-CN,en,ja}.json`：`life.market_sell.empty` 改為白話引導；新增 `life.market_sell.empty_btn`。
- `tests/LifeMarketSell.test.ts`：空狀態與版位測試。

## 不做
- 不改 `LifeProtoScene.ts`（他卡鎖定）。接線點：開面板時傳入 `onGoSkills`。
- 有成品時行為不變。

## 驗收
- `npx tsc -p tsconfig.test.json --noEmit` 錯誤 0。
- `tests/run-cli.ts`（全量需 heavy.lock）。
- `node tools_node/compute-gate.js --profile quick --agent-feedback --no-stop`。
- 版位在 812x375 與 1920x1080 都不超出面板（純函式測試）。

## 結果（實作）
- 庫房無可賣成品時，出售面板顯示白話引導「庫房還沒有成品，先讓家臣練生活技能做出成品再來賣」；有成品時行為不變。
- 「去看生活技能」按鈕只在畫面傳入 `onGoSkills` 時顯示；目前 `LifeProtoScene.ts`（他卡鎖定）尚未傳入，實機只看到文字。接線點：`openMarketSell()` 開面板時帶 `onGoSkills`。
- 驗證：tsc 全量 0 錯；run-cli 16 項失敗皆為缺圖檔（稀疏工作樹）或既有無關項，與本卡無關；compute-gate quick 4/4；針對性測試 28/28。
- 未驗：實機 812x375 畫面（未做 Cocos 建置）；cocos 面板只做輕量型別檢查，`Label.node` 型別錯誤與未改動的 LifeUiKit.ts 同類（測試用 cc 型別桩）。
- doc_id 登錄：`doc_task_3905` 已分配，但 registry 寫入器會改寫無關條目（且刪除 doc_task_3831），本次未提交 registry，需 PM 另行同步。
