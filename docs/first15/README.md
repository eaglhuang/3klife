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

舊存檔：先用舊版跑一次走查，再 `node docs/first15/age.js --root <舊版> --from walk-out/new-portrait/profile --out walk-out/old-profile` 玩到第二季，然後 `walk.js --root <新版> --profile walk-out/old-profile`。

## v60（1225-g）結果（`sample/`）

四種組合都走完（新帳號／舊存檔 × 直拿 390×844／橫拿 844×390），沒有自己重載，重開後季別與資源相同。舊存檔目前是「v60 開 v60」，還沒有換新版測。舊存檔的起點是新帳號直拿玩到第 1 年第 2 季；舊存檔路線不含開場與戰鬥。

### 發現

1. **領悟小卡被俘虜畫面蓋掉**（新帳號，直拿、橫拿都有）：放走俘虜按「就放走」，「花 500 黃金學這招？」先出現，不碰任何東西約 8 秒後看不到了，畫面像沒生效；按「‹ 回大廳」才又出現。
   1226-d 的 `be28133cf` 排隊清單沒含這張小卡（只讀程式，沒有 1226-d 網頁版可實測）。
2. **大廳事件窗重新整理後不見**（舊存檔，直拿、橫拿都有）：回大廳跳出「【軍中索酒】劉封」二選一，沒選就重新整理，接續後沒有再出現（觀察到載入後約 10 秒以上；之後會不會再來沒測）。
3. **季報信箱按鈕畫在事件窗上面**：同一個事件窗，橫拿時蓋住「嚴詞拒絕」那張卡的說明字。見 `walk-out/old-landscape/steps/` 的 before-reload。
4. **大街標題寫「第 1 年春季」，大廳是第 1 年第 2 季**（舊存檔，直拿、橫拿）。沒查程式，不確定是不是另一套曆法。

其他觀察（未判定是不是問題）：每次重開進大廳會跳「紅顏來信 售價 29.99」禮包窗（腳本按「婉拒」）；console 有 `ERR_CONNECTION_REFUSED` 與 404，是哪個網址還沒查（本機只開靜態檔）。

注意：`result.json` 的 `stuck` 裡「先不要」那一筆是發現 1 的結果（小卡已被蓋住，點它的位置沒反應）。
