# 物件池盤點 1229a（靜態，底 e490c2534f）

| 對象 | 現況 | 處理 |
|---|---|---|
| 棋盤加成特效（TileBuffStepFx、UnitBuffPickupVfx、BuffGainEffectPool）、大招落地、高亮特效 | 已用池或固定槽位 | 不動 |
| 打工小遊戲飄字、頭上泡泡 | 已用 PageNodePool | 不動 |
| 天氣、攻擊／戰技特效層、施法遮罩 | 整層一個節點，離場才銷毀 | 不動 |
| 戰鬥「+SP」飄字（UnitRenderer） | 每次新建再銷毀 | 已改用 PageNodePool（sp-float-pool-1229a.patch） |
| 小兵本體（UnitRenderer createUnitView／removeUnitView） | 每個單位新建、陣亡銷毀；每個含數個子節點 | 未做：要重置陣營環、木筏、兵種圖示、血量字、陣亡溶解等狀態，改動大，建議另開一件 |
| 場所雙人互動（LifeVenueFigureLayer PairFx） | 每次互動新建、結束銷毀 | 未做：頻率低 |

沒量實機的節點配置次數；上表依程式判斷。街上行人只看到圖層整批建立與銷毀，逐個行人沒有細查。
