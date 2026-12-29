# 卡關自救查證（部分結果，第 8 輪）

「前往」=(572,129)，「推進一季」=(1168,676)。每項做完後點兩鈕各一次。

| 動作 | 前往 | 推進一季 | 圖 |
|---|---|---|---|
| 0 基準（開始遊戲後載入完成） | 無反應 | 出現提示「請先看完畫面上的視窗，再推進一季」 | img/L-res-0.svg, L-res-0-go.svg, L-res-0-adv.svg |
| 1 按 Esc | 無 | 提示 | img/L-res-1-a.svg, L-res-1-go.svg, L-res-1-adv.svg |
| 2 畫面返回（大廳無返回鈕） | 無 | 提示 | img/L-res-2-a.svg, L-res-2-go.svg, L-res-2-adv.svg |
| 3 開任務榜，Esc 關 | 無 | 提示 | img/L-res-3-a.svg, L-res-3-c.svg, L-res-3-go.svg, L-res-3-adv.svg |
| 4 開出征，Esc 關 | 無 | 提示 | img/L-res-4-a.svg, L-res-4-c.svg, L-res-4-go.svg, L-res-4-adv.svg |
| 5 開商城子選單，Esc | 無 | 提示（子選單 Esc 關不掉） | img/L-res-5-a.svg, L-res-5-c.svg, L-res-5-go.svg, L-res-5-adv.svg |
| 6 開武將子選單，Esc | 無 | 提示（子選單 Esc 關不掉） | img/L-res-6-a.svg, L-res-6-c.svg, L-res-6-go.svg, L-res-6-adv.svg |
| 7 點右上 (975,40) | 無 | 提示 | img/L-res-7-a.svg, L-res-7-go.svg, L-res-7-adv.svg |
| 8 點右上 (1080,40) | 無 | 提示 | img/L-res-8-a.svg, L-res-8-go.svg, L-res-8-adv.svg |
| 9 點右下黃色圖示 (1215,590) | 無（被內政面板蓋住） | 點到「名將挑戰賽」彈窗 | img/L-res-9-a.svg, L-res-9-go.svg, L-res-9-adv.svg |
| 10 點季報信箱 (972,608)，Esc | 無 | 提示（名將彈窗關掉後） | img/L-res-10-a.svg, L-res-10-c.svg, L-res-10-go.svg, L-res-10-adv.svg |
| 11 展開今天三件事 | 無 | 提示 | img/L-res-11-a.svg, L-res-11-go.svg, L-res-11-adv.svg |
| 12 點出去逛逛 (1147,610)，Esc | 無 | 無（卡在藍色全畫面） | img/L-res-12-a.svg, L-res-12-c.svg, L-res-12-go.svg, L-res-12-adv.svg |
| 13 藍色畫面按 Esc | 無 | 無 | img/L-res-13-a.svg, L-res-13-go.svg, L-res-13-adv.svg |

## 觀察（部分）
- 推進一季不是完全沒反應。它會顯示提示：要先看完畫面上的視窗。
- 前往在所有測試中都沒有可見反應。
- 大廳內的子選單與藍色全畫面，Esc 都關不掉。
- 出去逛逛後，藍色畫面有底部按鈕（約 (640,688)），尚未點測。
- 重載 3 分鐘測試進行中（R-res-1..3）。

## 待辦
- 點藍色畫面底部按鈕離開。
- 找出「要先看完的視窗」（季報信箱或阿米名帖）。
- 重載後等 3 分鐘測試結果。

## 更新（第 14–24 輪）
- 重載後 60/120/180 秒各點一次（R-res-1..3）：前往無反應；推進出現同樣提示。圖 img/R-res-1-go.svg 等。結論：不是載入慢。
- 季報信箱 (972,608)：開出信箱，共 4 封（本季大事、季度戰報、三國小報、紅顏來信）。圖 img/L-res-14-a.svg, L-res-14-adv.svg。
- 點紅顏來信：跳出「售價 29.99」的模態框（婉拒／敬請期待）。點「敬請期待」(763,474) 關閉。圖 img/L-res-17-adv.svg。推進仍提示「請先看完畫面上的視窗」。
- 季度戰報、三國小報：只點開過一次（季度戰報）；未完整試，未確認是否為擋住推進的視窗。

## 結論（目前）
- 前往：所有測試皆無可見反應（無法自救）。
- 推進一季：會提示要先看完視窗。擋住的視窗尚未找到。紅顏來信不是唯一擋點。
- 可能自救：讀完季度戰報、三國小報後再推進（未驗證）。
- 驅動仍為新版（已加 key 操作），在跑。
