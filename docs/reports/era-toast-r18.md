# 天下大亂提示：真的重排才跳

`era-toast-r18.patch`：底 `cloud/v66-r18`，疊在 `no-wipe-r18.patch` 之上。
與 `unification-r18.patch` 互不依賴，但兩者都在 GameSession 事件表與 LobbyScene 監聽旁加行，一起套時用 `git apply --3way`。

- 兩句提示（版圖重整、官印仍在）改聽新事件 `EraReshuffled`，只在版圖真的重排時發。
- 每五年的 `EraReset` 事件照發，它另外做的事不動：官職狀態保留、沙盤解鎖紀錄（`GameSession` 換季處）、`EraReset.test` 的事件檢查。全專案只有大廳那兩句提示聽它。
- 沒重排時本來就沒清盟約與交情，沒有改。

測試：相關 7 套件綠、型別 0；全套沒跑、沒實看。

已套 unification-r18 時，改用 `era-toast-after-unification-r18.patch`（順序：no-wipe → unification → 本檔）；三份連套 7 套件綠、型別 0。
