# 按開始到大廳可操作：還在等什麼（1227-b db87eb9ff）

全部是讀碼加量檔案大小的推估，沒有在真 Cocos 或手機上量過。大小是原始檔／gzip 後（圖片壓不掉）。
「擋」＝收起整備提示前一定要等到。同一資源若標題預載或快取已拿到，就不會再下載。
每個畫面先讀 screen json，再同時讀 layout＋skin（兩趟往返），貼圖另計。阻擋清單 24 項是一件接一件。

| # | 項目 | 下載量／檔數 | 擋 | 能省（推估） | 風險 | 改哪裡 |
|---|---|---|---|---|---|---|
|1|阻擋掛載逐件排隊（大廳、城市、養成、彈窗等畫面規格）|約 10 個畫面×3 json，約 450KB，至少 20 趟往返|是|慢網（RTT 300ms）約 3～6 秒|低～中：只預抓規格、掛載順序不動|`LobbyScene` 掛載迴圈前，或 `LobbyWarmup` 加 screen/layout/skin 路徑|
|2|字型 TTF（sans 一般、粗體、serif）|3 檔 3.7MB／2.3MB|待確認是否擋、是否標題已載|子集化可省 1.5MB 以上；或 serif 晚載省 0.9MB|中：缺字會掉系統字；切子集要跑字表工具|`resources/fonts`、`ui-design-tokens.json`|
|3|大廳主頁固定立繪 `guan_yu_portrait.png`|1 檔 2.0MB|是（掛 `lobby-main-screen` 時）|換縮小版或 JPG 級壓縮約省 1.7MB|低～中：畫質；repo 目前沒有 `generals/lite/` 產出|`build-lite-art.js --only guan_yu`＋`lobby-main-screen.skin.json` 加 `preferLite`|
|4|大堂沙盤底圖 `lobby_hall_map_preview.png`|1 檔 1.3MB|是|轉 JPG 約省 1.0MB；若被州色圖層完全蓋住可拿掉|中：要看畫面確認|`lobby-hall-screen.skin.json`、該圖|
|5|大堂其他圖（背景、Q版人物等 6 張）|約 1.2MB|是|Q版人物晚一步出現約省 0.5MB|低：人物會晚一拍冒出來|`LobbyHallScreenBinder`|
|6|多語主檔 `i18n/zh-TW.json`|1 檔 1.0MB／354KB|標題通常已載|拆分才有得省，約 200KB|高：動主翻譯檔，不建議|不動|
|7|`data/generals.json`|1 檔 1.1MB／152KB|是（掛載前先等）|拆出大廳用欄位約省 100KB|中高：讀它的地方多|建置腳本＋`_loadGenerals`|
|8|大堂 9 份設定（`hall-map/*`）|9 檔約 180KB／40KB，其中對話 140KB／34KB|是|對話、漫步延後約省 35KB、2 趟|低|`_mountLobbyHall`|
|9|任務合併包 `mission-defs-bundle`|1 檔 493KB／65KB|任務牆在阻擋清單|預載有拿到就是 0；否則晚掛省 65KB|低|`_mountHallBoard`|
|10|第二組主畫面：商店、轉蛋、5 個命鏡頁（**在阻擋清單內**；前版寫「不在」是錯的）|約 15 個 json、0.7MB|是|改點開才掛，推估省 0.7MB、十幾趟往返|中：轉向重建、點太快要能現掛|`_mountSecondaryMainHubs`|

## 建議順序
1. 先做 #1：只加預抓，行為不變，慢網最有感。
2. #3、#4：兩張圖約省 2.7MB，改動小。
3. #2 要先在實機看 Network 面板，確認字型何時下載，再決定。

## 沒把握
- 玩家第一眼看到的是 `lobby-main` 還是大堂蓋在上面；若主頁一直被蓋住，#3 可以整張延後。
- 標題階段已載了哪些貼圖和字型，只讀碼看不準。
- 後端請求（登入、背包、錢包）的往返沒有算。
建議先在手機慢網錄一次 Network 瀑布圖核對這張表。
