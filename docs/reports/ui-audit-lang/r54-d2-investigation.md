# r54 D2 紅項調查（只查不修）

- 判準：D2「讀檔途中失敗不寫檔」（r54-acceptance.sh 段 5）
- 對照：r54 = 78e744fe1d265047101d86bf926555d9735ae8e6；r52 = d7117038d5437eb2c6f8b2a7500d490985cb5170
- 樣本：samples/88c3175289/fresh.json（同一份輸入，兩邊相同）
- 腳本：carryover-r54-d2.ts、swap.ts（未改）；工作樹用後已移除

## ① player.save.loadfail（寫入鍵）

| 版本 | 途中 save 回應 | 寫入鍵 | loadfail 內容 |
|---|---|---|---|
| r54 | ok | set:player.save.loadfail | 讀入前 player.save 的快照（含 savedAt、entries） |
| r52 | err（ApiSaveGateway E190，已停止存檔） | set:player.save.loadfail | 同形狀快照 |

結論：r52 也寫此鍵，屬既有記號（既有失敗記號）。

附帶觀察：r54 途中 save 回應 ok，r52 回應 err。判準 `duringSave == 'ok'` 的期望值與 r52 行為相反，判準本身是否正確待 T 確認。

## ② canonical 逐鍵 diff

比對對象：讀入（in.json）的 player.save 與 再存讀（reread）的 player.save，鍵排序後逐葉比。

- r54：1311 葉中 3 葉不同
  - `savedAt`：2026-12-29T08:17:49.667Z → 2026-12-29T12:33:41.259Z
  - `progressSeq.at`：2026-12-29T08:17:49.667Z → 2026-12-29T12:33:41.259Z
  - `progressSeq.n`：2 → 3
- r52：同樣 3 葉不同（值為各自執行時間）
- 對照「正常讀→存→再讀」（無失敗）：r54、r52 各自也只差這 3 葉（progressSeq.n 為 4）

結論：差異只在存檔時戳（savedAt、progressSeq），屬記號類。r54 與 r52 同。

## ③ 三選一結論

- canonical 部分：(a) 只有 savedAt／記號類，判準可排除。
- loadfail 寫入：(b) r52 就有的既有記號，記錄，不算 r54 新造成。
- 總結：本次 D2 紅項無 (c)。兩項都不是 r54 新造成。是否把判準改成排除 savedAt／progressSeq／loadfail 記號，由 T 決定（本次不改判準）。

## 產物

- 工作樹 r61-wt-d2（78e744fe）、r61-wt-d2b（d7117038）已用 `git worktree remove` 移除。
- 暫存輸出在 /tmp/claude-0/s/860231041128/scratchpad/r61/ 。
