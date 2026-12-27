# 戰場量法（照跑即可）

## 跑法
    npm i playwright@1.63.0 && npx playwright install chromium   # Chromium 159.0.8154.112
    node battle-standalone.js http://127.0.0.1:8765/ out-v64      # 網址換成任何靜態伺服器上的遊戲包
只需要這一支檔案（Node 22）。產出：`result.json`（各取樣點總表＋每張貼圖清單）與每點一張截圖。全程約 12～15 分鐘。設 `SMOKE=1` 只跑到第一個取樣點（約 2 分鐘）。
本機伺服器同目錄的 `gz.py <遊戲包目錄>` 可用（埠 8765），任何靜態伺服器也可以。

## 環境
啟動旗標 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist --mute-audio`；無頭；視窗 390×844；deviceScaleFactor 1；停用 service worker；只放行遊戲網址那台主機。
頁面參數 `?qaBattle=1&qaPlayer=zhang-fei&qaUltimate=ult-zhang-fei-1`。`Math.random` 固定種子 20261228。

## 貼圖量
掛 `texImage2D`、`texStorage2D`、`compressedTexImage2D`、`generateMipmap`、`deleteTexture`（`texSubImage2D` 只記來源），只算還沒刪的貼圖。
未壓縮＝寬×高×格式位元組（RGBA8＝4）；`texStorage2D` 逐層加總；壓縮＝ceil(寬/塊寬)×ceil(高/塊高)×每塊位元組（ASTC 每塊 16）。MB＝位元組/1048576。這是上傳量估算，不是整機記憶體。

## draw call
掛 `drawArrays/drawElements(/Instanced)`，每個 requestAnimationFrame 結算一次；`draws`＝最近一個有畫圖的幀。`maxDraws`＝該段每 0.3 秒抽樣的最大值（不是逐幀，瞬間尖峰可能漏掉）。

## 時點與三場
1. 載入後等 90 秒，再抽樣 3 秒 → `r1_open`。
2. 只有第 1 場：點戰法鈕(125,806) → 2.5 秒 `ult_start` → 再 12 秒 `ult_after`。v64 開場 SP 0，戰法沒有放出來。
3. 點代打(242,27) → 1 秒 → 確認(296,27)，打 120 秒（每 0.3 秒抽樣）→ `result`。
4. 點「再來一場」(104,787)，等 60 秒 → 下一場（共 3 場）→ 最後 `r4_after`。
座標是 390×844 版面；v65 版面若改了按鈕位置，先看截圖對一下。

## v64 原始數字
`v64-battle-rows.json`（各點總表）、`v64-battle-textures.csv`（r1～r3 的 open／result 逐張）。由同一流程的前一版腳本（battle.js）量得；本單檔版另跑冒煙，第一點完全一致（230.6MB、494 張、169）。`ult_*` 與 `r4_after` 的逐張清單若缺，看 rows。

## ASTC 與軟體繪圖
這個 SwiftShader 有回報 `WEBGL_compressed_texture_astc`，引擎會直接上傳 ASTC，不走 fallback，量到的就是壓縮後大小。跑的時候第一行會印 `compressed` 清單，請確認本機也有 astc；沒有的話 v65 會被高估，不能比。軟體繪圖的速度不代表手機。
