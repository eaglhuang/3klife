# 新玩家前 15 分鐘走查

開場 → 抽卡與三選一 → 第一場戰鬥（按「自動」）→ 領獎 → 俘虜放走 → 大廳 → 大街跟一個人閒聊 → 重新整理 → 接續。

```bash
git clone --depth 1 https://github.com/eaglhuang/3klife-play /tmp/play
NODE_PATH=/opt/node-tools/node_modules node docs/first15/walk.js --root /tmp/play --orient portrait   # 或 landscape
```

- `--root` 換成新網頁版目錄即可。舊存檔加 `--profile <舊版玩出來的瀏覽器資料夾>`（同一個 `--port` 產生的才讀得到；原資料夾只複製、不改）。
- 輸出在 `walk-out/<new|old>-<方向>/`：`steps/`（每步截圖）、`result.json`、`sheet.png`（拼圖）、`profile/`（這次的存檔）。
- `result.json`：`stuck`＝按了 3 秒畫面和文字都沒變；`consoleErrors`；`unexpectedReloads`；`reopen.kept`＝重開後首年目標與資源列相同（不代表整份存檔逐欄相同）。
- 全程約 7～8 分鐘。彈窗只按「婉拒／先不要／收下」，不按購買、不按「學」。

## v60（1225-g）第一次結果：新帳號 × 直拿 390×844

`sample/result-new-portrait.json`。走完，重開後進度還在，沒有自己重載。只跑了這一種組合；橫拿、舊存檔還沒跑。

**發現：放走俘虜後的「花 500 黃金學這招？」視窗會被俘虜畫面蓋掉。**
按「放走」→「就放走」，視窗先出現，不碰任何東西約 8 秒後已看不到，畫面回到原本的俘虜處置（「就放走」還亮著，像沒生效）。
按左上「‹ 回大廳」後，視窗才又出現。腳本兩次完整走查加一次手動都看到類似情形。

1226-d：`be28133cf`（俘虜處置開著時其他彈窗排隊）管的是領獎、內政成果、季事件、晨報；這張領悟小卡不在那個佇列，從程式看應不在修正範圍。**沒有 1226-d 網頁版，沒有實測。**

其他觀察（未判定是不是問題）：重開後大廳跳「紅顏來信 售價 29.99」禮包窗；console 有 `ERR_CONNECTION_REFUSED` 與 404，是哪個網址還沒查（本機只開靜態檔）。
