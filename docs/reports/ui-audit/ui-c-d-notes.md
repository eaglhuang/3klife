# c / d 調查筆記（cloud/v66-r51 @ b7e8e6c1d1）

工作樹：/home/user/3klife-find（npm ci 完成，未 symlink）。未推送、未開子代理。
本輪未產生補丁：c 的修法必須動 LobbyScene.ts（禁區）；d 尚未定位到可確認的節點。

## c　找人鈕蓋在祠堂／結緣／雜貨鋪視窗上

現況：
- 找人鈕由 LobbyScene 掛在視窗的 host 節點下：
  - 祠堂：assets/scripts/ui/scenes/LobbyScene.ts:2379
  - 結緣：assets/scripts/ui/scenes/LobbyScene.ts:4333
  - 掛載函式：LobbyScene.ts:8813 `_mountFindPersonButton`，回傳的 handle 沒存，之後無法 setVisible。
- 視窗開關是 host.node.active（ClanShrineController.ts:90 setOpen）。
- LifeFindButton.ts:72 mount 掛在 parent 底下，子節點排在最後＝蓋在視窗內容上。
- 視窗開著時鈕可見，是因為它就是視窗的子節點；沒有任何收起邏輯。

建議修法（需改 LobbyScene，禁區，只寫說明）：
1. 三處掛載改存 handle（祠堂 LobbyScene.ts:2379、結緣 :4333、雜貨鋪 :待查）。
2. 視窗 setOpen(true) 時呼叫 handle.setVisible(false)；關閉回來時 setVisible(true)。
3. 或在 `_mountFindPersonButton` 的 closeSelf 旁加一個 onOpenChange 回呼。

未確認：
- 雜貨鋪視窗的掛載點未找到（LobbyScene 內搜 grocery 無結果）。
- 「關掉後回來」可能指大廳層級要常駐找人鈕；若是，需要改掛載位置（同為禁區）。需求方確認。

## d　培育院底部深紅底黃字殘影

線索：
- 圖註：培育院底部「敬請期待」佔位卡（NurtureHubModel.ts:52 action 'coming'，inert）。
- 培育院為 NurtureHubPage.ts mountNurtureHub → UiSceneHub.ts mountSceneHub。
- 深紅色 ALERT = (179,38,30)：UiSceneHub.ts:47，唯一用處是 :485 的紅點 badge，不像殘影。

可疑點（未驗證）：
- UiSceneHub.ts:229 `uiScrollSize(list, 全螢幕, …)`：捲動 view 的 Mask（UiKitNodes.ts:190）覆蓋整個 host，
  包含底列（NurtureHubPage.ts:175-182 dock 所在的 chrome 層）下方。
  捲到底時段內容會從 dock 按鈕之間的透明縫隙透出來。
- NurtureHubPage.ts:131 chrome 層與 :187 hint 按鈕，與 body 不同層，dock 本身不會遮住 body 內容。
- 「敬請期待」段的 Sign／Status（UiSceneHub.ts:429-449）位於段內，段的 tail 會被捲到底列下。

結論：最可能是「捲動 view 沒有避開底列，段內容從 dock 縫隙透出」。
需要在裝置或截圖上確認是哪個節點（Sign／Status／SeamMist／Base）。
本輪沒有可跑的重現，也沒有紅測試，故無補丁。
候選修法（在 UiSceneHub 範圍內，不碰禁區）：把 uiScrollSize 的高度扣掉底列高度，或給底列加不透明底。需要實機確認後再做。

## 驗證
- 未跑測試（無補丁）。
- 未跑 tsc（無改動）。
