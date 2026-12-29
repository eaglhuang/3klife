# s3-save.js 使用說明（v65 zh-TW，標題 → 第 3 季，固定 userDataDir）

## 檔案
- 腳本：/tmp/claude-0/s/016821230907/scratchpad/walk-scripts/s3-save.js
- 狀態目錄（userDataDir）：/tmp/claude-0/s/016821230907/scratchpad/profile-s3（約 92 MB，1139 檔）
- 處理紀錄 JSON：/tmp/claude-0/s/016821230907/scratchpad/walk-scripts/s3-popups.json
- 截圖：/tmp/claude-0/s/016821230907/scratchpad/walk-scripts/s3-shots/（21 張，約 17 MB）
- 第一次執行紀錄（只留存，未覆寫）：/tmp/claude-0/s/016821230907/scratchpad/walk-scripts/s3-popups-run1.json

## 前置
- 建置在 /tmp/claude-0/s/016821230907/scratchpad/public-build，需先起伺服器：
  `cd <public-build> && python3 -m http.server 8782 --bind 127.0.0.1`
- 腳本用 ui-walk-lib.js 的 snapshot / 引擎讀取（只讀場景），點擊用滑鼠座標。

## 執行
- 一般：`node /tmp/claude-0/s/016821230907/scratchpad/walk-scripts/s3-save.js`
- 可選：`node .../s3-save.js --probe-advance`（重開後多點一次「推進一季」驗證續玩；會改動存檔，預設關）
- 結束碼：0 = 第 3 季確認且重開進大廳；1 = 失敗，看 JSON 的 result.stop。

## 流程
1. 標題點「開始遊戲」。有存檔 → 直接進大廳（續玩）；無存檔 → 走開場鏈：略過 → 推開大門 → 豫州 → 就在豫州落腳 → 就說是士族子弟 → 開始第一年 → 知道了。
2. 循環：清彈窗 → 判斷頂部季節 → 未到第 3 季則點「推進一季」。最多 25 次。
3. 彈窗表（上層先）：開設講堂／預修水利／郭嘉・預修水利 → 暫緩（先截圖）；這一季發生的事 → 完成（不點重看）；春天過去了 → 收下；每日補給 → 點畫面中央；春末相遇 → 走，一起逛逛；商隊抵達 → 稍後再說。同一彈窗最多 5 次，仍不關即停。季報信箱不處理。
4. 到第 3 季後等 3 秒，關閉 context，列出 userDataDir 大小。
5. 同一 userDataDir 重開，點「開始遊戲」，確認進大廳且頂部仍為第 3 季；截圖。若點後進開場（有「略過」）則記為未保存，不改。

## 已知限制
- 開設講堂按鈕實際文字是「暫緩，待來年再議」，用包含比對。
- 頂部季節文字是「第 1 年 3 季 · 晝」，沒有「秋」字；第 3 季以「3 季」判定，對應秋。
- 標題「開始遊戲」在有存檔時直接進大廳，所以重開不需開場鏈。
- 第一次執行（run1）從全新 profile 開始，於開設講堂按鈕比對失敗而停。第二次執行從 run1 留下的存檔續跑。兩次合計推進到第 3 季。
- 「商隊抵達」卡可能在其他彈窗下方殘留；若只剩它且點 5 次未關，腳本會停。
- 提示條（如「這一季的正事」）不在彈窗表內，不處理。
- 「最多 25 步」解讀為推進一季最多 25 次。
- 續玩驗證預設只重開與確認，不推進，故存檔停在第 3 季。
