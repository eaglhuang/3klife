# 物件池盤點（小兵、特效、飄字；讀碼，cloud/stack-1230-a 71293c9a9）

## 繞過池子的
| 位置 | 情況 | 處理 |
|---|---|---|
| `battle/views/BoardRenderer.ts` `playCellImpact`（原 :1359） | 每次閃光新建節點＋材質，演完銷毀 | 已補：impact-fx-pool-1231b.patch（最多留 8 組重用；棋盤重建、離場清掉） |
| `battle/views/UnitRenderer.ts` `createUnitView`（:2884-2922）、`createGeneralView`（:2653-2669）、血量與徽章（:3286-3626） | 每個單位新建，陣亡銷毀（:628、:1042、:2700） | 沒改：要重置陣營環、木筏、兵種圖示、血量字、溶解等狀態，改動大，牽到戰鬥流程，建議另開一件 |
| `ui/components/LordInteractionPanel.ts:127-144` 浮字 | 每次新建、演完銷毀 | 只登記 |
| `ui/core/FloatTextPlayer.ts:92/147` | 同上；搜不到呼叫端 | 只登記 |
| `ui/life/cocos/LifeVenueFigureLayer.ts` 雙人互動 | 每次新建 | 頻率低，沒改 |

## 有重用的
傷害飄字（`FloatTextSystem`）、SP 飄字、打工飄字（`PageNodePool`）、狀態光圈（`UnitStatusIconBar` free）、地格加成標記與飛行圖示（`TileBuffMarkers` spare／flies）、施放閃光與壓暗（`CastJuiceFx` 各一個重用）、行動格閃光（`actionFlashes` 依格快取）、塵土（`MoveDustEmitter`）、結算彩帶（`VictoryConfettiPool`）。

限名稱與 `new Node`／`instantiate` 搜尋；沒量實機配置次數。
