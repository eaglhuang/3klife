# 小兵走共用物件池：做法（只寫方案，未改碼；行號以 stack-1229-a be7d493366 為準，由盤點子代理列出、未逐條複查）

## 現況
- 小兵骨架本體已經有池：`SpineGeneralOverlay.ts:225` 依骨架路徑分桶（releaseNode 738／acquireNode 749，上限讀 spine-unit-pool.json）。替身圖也有池（UnitChibiPlaceholder，無上限）。
- **每次新建再銷毀的是外殼**：`UnitRenderer.createUnitView`（2870）的 `Unit_*`、`Visual`、`FactionRing`、`Raft`、`UnitLabel_*`（含血條、狀態列子節點），以及出手提示線（1233→1243）。回收點有兩處：`removeUnitView`（618）與陣亡演出結尾（1036）。
- `services().pool`（PoolSystem）UnitRenderer 沒用；戰場其他地方有用。

## 分步（每步一個提交＋測試）
| 步 | 做什麼 | 風險 |
|---|---|---|
| 1 | 出手提示線改用 PageNodePool（生命 220ms、無狀態） | 低 |
| 2 | 3D 外殼（Unit／Visual／Ring／Raft）入池；歸還時重設位置、縮放、旋轉、active、環材質、停 tween | 中 |
| 3 | HUD 標籤整組入池；重設文字、顏色、透明度、active、血條與狀態圖示 | 高 |
| 4 | UnitChibiPlaceholder 加池上限；SpineUnitOverlay 的池不動 | 低 |

## 做第 2、3 步之前一定要先處理
- `removeUnitView` 目前只清 unitViews、carriedUnits、splashTimers、generalDashes 四個以單位 id 為鍵的表；healHolds、plateFocus、plateHidden、heldPushes、movingUnits、lastHitAt、bodyFadeAlpha 等要逐一確認清除點。現在靠「節點銷毀」遮住的殘留，入池後會變成下一隻小兵的錯誤顏色、位移或不顯示。
- 掛在舊節點上的延後回呼（scheduler／delays／tween 的 call）在節點被重用後仍會打到它：要加「第幾次借出」的序號檢查。
- 離場（onDestroy）整池清掉。

## 估時與建議
第 1、4 步約 1 小時；第 2 步約 3 小時；第 3 步約半天，且沒有 Cocos 實機無法驗畫面。建議先做 1、4，2、3 等有實機驗收時段再做。
