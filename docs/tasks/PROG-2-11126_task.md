---
doc_id: doc_task_4017
id: PROG-2-11126
title: 店面小玩法結算頁按鈕與物品行顯示預設字「label」，離開鈕無字導致面板關不掉
status: done
owner: ClaudeCode_claude-opus-5-5
created_by_agent: ClaudeCode_claude-opus-5-5
started_by_agent: ClaudeCode_claude-opus-5-5
started_at: 2026-12-08T09:00:00+08:00
---

# PROG-2-11126 店面小玩法結算頁離開鈕無字

## 依據
- 整合版 int-1207 r16 實跑 812x375：雜貨鋪小玩法結算頁的離開鈕與物品行顯示 Cocos 預設字「label」，腳本找不到「離開／關閉」，面板沒關，後續市集掛單看板、雜貨鋪收購（C4）都被這個面板擋住。

## 範圍
- assets/scripts/ui/life/cocos/LifeShopGamePanel.ts：結算頁離開鈕補 life.shop_game.leave 文字；物品行初始清空。

## 驗收
- tsc 0、run-cli 全過；建置版 812x375／1920x1080 實跑 15b-life-market、C4 通過。

## 收尾備註
- 根因：真遊戲 bug。結算頁「離開」鈕 Label 沒設字，顯示 Cocos 預設字「label」；物品行未清空同樣顯示「label」。腳本找「離開／關閉」找不到，面板沒關，擋住後續市集掛單看板與雜貨鋪收購（r16 的 15b-market、C4 兩種尺寸失敗根因，#3360 的點位修正本身有生效，812 的 15b-grocery-buy 已通過）。
- 另修 playtest-flow.js C5 誤判：判斷彈窗的 /季報/ 會命中大廳常駐入口「季報信箱」，已排除。
- 已驗：tsc 0、run-cli 全過。實跑見 int-1207 result17。
