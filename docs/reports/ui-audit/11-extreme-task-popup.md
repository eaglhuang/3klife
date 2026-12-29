# 11 任務榜點「極限」：任務榜關閉，改跳素底小彈窗

- 版本：第65版（v65，本機建置，zh-TW，390x844 直屏）

## 問題
在任務榜點「極限」分頁後，任務榜自己關掉，只剩「天下征鋒」小彈窗。彈窗為素羊皮色，和任務榜深棕卡片畫風不同；字很小（本週 BOSS、免費次數、挑戰令、規則說明）。

## 重現步驟
1. 大廳，底列「任務」（約 x195, y813）。
2. 點任務榜的「極限」分頁。
3. 看任務榜是否關閉，及跳出的彈窗。

## 嚴重度
沒做完／難看

## 建議歸組
任務榜「極限」分頁（天下征鋒）

## 建議修法
「極限」改在任務榜內切換，沿用深棕卡片與字級；若保留獨立彈窗，改用任務榜同款樣式與字級。

## 原始碼檔:行
assets/resources/ui-spec/layouts/hall-board-main.portrait.json:189-191（天下征鋒按鈕 ui.hall.board.btn.extreme）；彈窗掛載 assets/scripts/ui/scenes/LobbyScene.ts:5154（ExtremeTaskHost）；版面 assets/resources/ui-spec/layouts/extreme-task-main.json:42（標題）；面板 assets/scripts/ui/core/ExtremeTaskPanelController.ts:44-46

## r48 是否已修
未驗

## 截圖
shots/11-extreme-task-popup-390x844.svg

