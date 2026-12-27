# 重出（底 cloud/stack-1230-a 76cb31fa8b）；取代 -1231a 同名補丁

依序套：
1. `limited-hardpity-flag-1231b.patch`：天井開關，改為**只有預覽模式**吃 `?limitedPity=1`（`cc/env` PREVIEW，做法同 `resolveFirstYearPreview`），公開版一律無效，有測試。
2. `limited-rate-view-1231b.patch`：詳情表。
3. `destiny-from-shop-1231a.patch`：天命值改讀天命商店的獎池累計（名將、限定），含原紅測試（已轉綠）。只改顯示；黃金／券累不累不動。可單獨套。

另 `hardcoded-season-job-1231b.patch`：通行證／轉職在新頭上重出（a 版套不上）。

驗證（1～3 一起）：全測 23964 過／5 紅（缺美術舊 5）；`assets/scripts/**` 型別檢查 TS2304／TS2552＝0（其餘型別錯誤約 377 筆，未逐筆比對基底）。通行證那支單獨驗：三套件過、TS2304／2552＝0。
