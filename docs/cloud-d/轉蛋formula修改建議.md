# 轉蛋系統 formula.md 修改建議（教官池）

檔案：`docs/遊戲規格文件/系統規格書/轉蛋系統-shards/formula.md`「支援卡（教官）池」段。由總PM 定，本分支不改原檔。

現行裁決（使用者 11/22；`tests/SupportPoolRoll.test.ts` 鎖住）與實際資料（`data/gacha-reward-pools.json` 的 `POOL_SUPPORT`）：

| 項目 | formula.md 現寫 | 建議改成 |
|---|---|---|
| 機率 SSR／SR／R | 5%／25%／70% | 3%／17%／80% |
| UP 占比 | SSR 70%、SR 80% | SSR 50%、SR 60% |
| 小保底 | 50 抽必出 SR+ | 10 抽必出 SR 以上（第 6 抽起漸升）；SSR 第 50 抽起漸升、90 抽必出 |
| 大保底 | 200 抽天命商店兌換任意 SSR 教官卡 | 刪除：教官池沒有累計兌換 |

下方「大保底：`pull_count >= 200 → unlock 天命商店 exchange`」一行，請註明不含教官池。
