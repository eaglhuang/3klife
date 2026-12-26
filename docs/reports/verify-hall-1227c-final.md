不可出：存檔寫不進去時，大廳轉一次手機就整面黑畫面且不會消失（58a6f27c4 新增的補蓋遮罩造成），畫面上沒有任何按得到的鈕。

受測：wt-l 58a6f27c4。【執行】＝真的 OrientationController／OrientationSceneReloader／LobbyScene 閘門與 _tickRotateGate 跑替身模擬（時鐘、畫布、換場、存檔結果是替身）；沒有 Cocos，沒看到實機畫面。

## 阻擋問題【執行】
位置：assets/scripts/ui/scenes/LobbyScene.ts 的 _tickRotateGate：
`if (flushPendingOrientationReload()) this._coverForRotation(peekOrientation());`
存檔失敗後重載器記 pending（OrientationSceneReload.ts _startReload），每 0.3 秒 flushPending 又回 true → 遮罩銷毀重建、8 秒保底歸零。
| 情境 | 結果 |
|---|---|
| 存檔一直失敗，轉一次 | 60 秒全黑且仍黑；存檔重試 200 次 |
| 轉回原方向 | 掀開 |
| 再轉一次 | 又永久黑 |
| 存檔卡死（永不回），第一次轉 | 7.9 秒後掀開 |
| 存檔卡死，轉回再轉 | 永久黑 |

實際觸發（讀碼）：容量滿；讀檔失敗後的「存檔暫停」狀態（PlayerSaveService.ts:1315 save 直接 throw）。「存檔暫停」提示只有文字沒有鈕。唯一解法是把手機轉回去，玩家不會知道。舊分頁強制重整窗不受影響（它擋住重載、不蓋遮罩）。
修法方向：同一次待轉方向只蓋一次（已蓋過、8 秒到了就不再蓋，方向再變才重算），或 flushPending 只在真的開始換場時才蓋。並補「存檔一直失敗轉向，9 秒後無遮罩」的測試。

## ① 各轉五次（直橫起始各一）【執行】
- 閒置、教學框：每次重載，方向一致，大廳 1 份，遮罩 0。
- 確認窗、新版重整提示、信件：不蓋遮罩、不重載，關窗後補一次重載並一致；窗開著期間閘門替身記到大廳仍是舊向（裝置已轉）。信件實際是按住舊設計尺寸、不錯置（前一輪執行）；確認窗是尺寸照換、底下大廳舊版面直到關窗（補丁前既有行為）。
- 份數只驗大廳宿主節點，真引擎版面份數沒驗到。

## ② 抽池重試視窗
- 開場中開著它直橫轉五次：不蓋遮罩、不重載、視窗仍 1 個【執行，視窗用同名節點替身】。
- 因此不會因重載消失或重複跳。轉向時 ConfirmModal 自建沿用同一組 options（按鈕回呼保留），開場宿主重建後 _keepOpeningOnTop 把它拉回最上層【讀碼】。
- LetterStuck1227c 定向通過。

## ③ 出路
- 抽池一直逾時：第二次起有「重試」「重新整理」，轉向不會蓋住（見②）【執行＋讀碼】。
- 存檔一直失敗：轉向後沒有出路（上面的阻擋問題）。

## ④ 連續重載
- 正常情況五轉五次重載，無多餘重載、方向記錄會更新【執行】。
- 慢存檔 20 秒：遮罩 7.9 秒後掀開，完成後重載一次【執行】。
- 沒有連續重載；但存檔失敗時每 0.3 秒無限重試存檔（阻擋問題的同一迴圈，200 次／60 秒）。
- 快速抖動轉向由 300ms 防抖吸收（前一輪執行）。

## 檢查
- npx tsc -p tsconfig.test.json --noEmit：exit 0。
- 定向 HallOneOnly1227c、LetterStuck1227c、HallRotateGate1226、OrientationSceneReload、OrientationRemountAfterLoad、ConfirmModalRotate、DialogRotateGate：71 過 0 敗。
- 我先前的四條重現測試（cd89f8347，暫放 tests/ 跑完移除）：4 過。

沒改產品程式、沒 commit／push；臨時測試已刪（備份 out/ZzFinal.test.ts.bak）。
