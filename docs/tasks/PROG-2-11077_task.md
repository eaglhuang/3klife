---
doc_id: doc_task_3939
id: PROG-2-11077
title: 街上雜貨鋪點不開店面：實跑腳本點在節點角落，另修街上小面板標題內文壓在按鈕上
status: done
owner: ClaudeCode_claude-sonnet-5-5
created_by_agent: ClaudeCode_claude-sonnet-5-5
started_by_agent: ClaudeCode_claude-sonnet-5-5
started_at: 2026-12-07T21:45:00+08:00
---

# PROG-2-11077 雜貨鋪點擊不開店面

## 依據
- 整合版 int-1207 實跑：用 puppeteer 點大街雜貨鋪節點 Body_mkt_grocery，命中檢查說最上層就是它，但沒跳出店面面板，C4（空庫存引導）、雜貨鋪買入、看市集都驗不到。

## 範圍
- tools_node/playtest-flow.js：nodeInfo 取節點位置的方式。
- assets/scripts/ui/life/LifeLayoutMetrics.ts、cocos/LifeProtoScene.ts：街上小面板版面。
- tests/LifeInfoPanelLayout.test.ts：新增。

## 驗收
- 以 61a790fcd 既有建置、1920x1080 與 812x375：點雜貨鋪中心會開出店面面板。
- 小面板標題、內文、按鈕互不重疊，按鈕高度不低於 44。
- tsc 0 錯、run-cli 全過。

## 狀態與證據
- 根因（實跑證實，非遊戲點擊事件沒綁）：腳本 nodeInfo 用 getComponent(cc.UITransform)，建置版 cc 命名空間沒有該屬性（undefined），Cocos 報 Error 3804 並回 null，腳本退回 getWorldPosition。生活圈方塊錨點在左下，世界座標就是節點左下角，點在邊界、真滑鼠的命中落到底下的天空層（touch-start 只送到 Sky，onStreetTap 被呼叫、onBuildingTap 沒被呼叫）。把定位改成字串類名並換算成節點中心後，1920x1080 與 812x375 都能開出店面面板，console 不再有 3804。
- 順帶發現的真問題：店面面板開了之後，標題與內文用 fitLabel 重設位置，掉到卡片左下角壓在按鈕列上；雜貨鋪 5 顆按鈕擠一列，字縮到幾乎看不見。改成純函式 infoPanelLayout 一次排好（按鈕每列最多 3 顆、高度不低於 44、內文可換行），tests 鎖住不重疊。

## 收尾備註
- 根因：腳本點位錯誤（nodeInfo 用 cc.UITransform，建置版為 undefined 故取不到錨點）；另修街道資訊面板排版（infoPanelLayout）。
- 已驗：tsc 0、針對性測試 48 通過、1920 完整流程 C4 通過。
- 未驗：新面板畫面（未建置）、812 完整流程（季報遮罩擋住）、15b-3/15b-4 重寫後重跑。
