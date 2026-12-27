# 小兵顯示改走物件池：方案（要改的範圍大，先給隊長看）

底 cloud/stack-1230-a 71293c9a9。只動顯示層。

## 現況
- `UnitRenderer.createUnitView`（:2880 起）每個單位新建 `worldNode`（含 Visual、FactionRing、Raft）與名牌 `labelNode`（血條、數字、兵種徽章、狀態列、批次圖層代理）。
- 銷毀有三處：`removeUnitView`（:624）、死亡演出結束（:1038-1046）、整體清場（:2700 一帶）。
- 會殘留的東西：`UnitView` 約 20 個欄位（血條狀態與掉血殘影、閃紅、主減益濾鏡、待播脈動、紅光、地形小標、出兵隱藏等）；以單位 id 為鍵的表（plateAvoidOffsets、bodyFadeAlpha、lastHitAt、plateHidden、healHolds、generalDashes、splashTimers 等）；worldNode／visualNode／labelOpacity 上的 tween；外部子系統掛上去的節點（Spine、Q 版替身、特效、陰影）。

## 分兩步
1. **身體殼**（`worldNode`＋Visual＋FactionRing＋Raft，兩個 MeshRenderer）：新增 `UnitShellPool`。取出時重設位置、縮放、旋轉、active、陣營材質、木筏關閉；歸還時停掉三個節點上的 tween，拆掉不屬於殼的子節點。改 `createUnitView` 與三個銷毀點，約 40 行。
2. **名牌**（`labelNode`）：節點多、狀態多，要替 `UnitHpBarSprites`、`UnitStatusIconBar`、`BadgeBatchLayers` 代理各補 reset。改動大約 150 行以上。

## 測試
假引擎：同一格增援→陣亡→增援跑 30 回合，建立的殼數不超過同時在場最大值；歸還再取出後逐欄比對和新建的一樣。真引擎要本機看：死亡溶解中換場、水攻木筏、換陣營重用的圈色。

## 風險
外部子系統若留節點或引用在舊殼上，重用後會出現在別的單位身上；死亡路徑現在沒有呼叫 `spineUnits.remove`，第 1 步動手前要先確認淡出由誰收。

**請回覆：要不要先做第 1 步。**
