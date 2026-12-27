# 貼圖記憶體：v64 改前基準（真瀏覽器）

- 版本：3klife-play ae06a0145（v64／1227-c2）；Chromium 軟體繪圖，直屏 390×844，新存檔。
- 格式：量到的貼圖全部是未壓縮 RGBA8（另有 1 張 R32F），沒有 mipmap。
- 瀏覽器**有** ASTC 擴充；但打包成品**沒有任何 .astc 檔**（只有 png 1644、jpg 24），所以手機上的值與本表相同（未在真機驗）。原始碼有 207 張 meta 勾了 useCompressTexture、沒有 presetId，推測是沒生效的原因。
- 因此下列大圖在手機上**全部沒壓縮**，都是「全圖 ASTC」的破口。
- 估算值（寬×高×4），不含畫面緩衝、頂點、JS 堆。

## 逐站（MB，累計）

| 站 | 這次實測 | 換算手機 | draw call |
|---|---|---|---|
| 標題 | 13.9 | 13.9 | 30 |
| 新手信（大廳已在背後建好） | 212.7 | 212.7 | 11 |
| 選根據地 | 213.5 | 213.5 | 45 |
| 選身分 | 218.2 | 218.2 | 48 |
| 六名將 | 259.9 | 259.9 | 49 |
| 轉蛋結果 | 268.0 | 268.0 | 196 |
| 挑少年 | 270.1 | 270.1 | 217 |
| 大廳 | 302.3 | 302.3 | 152 |
| 武將選單 | 309.1 | 309.1 | 160 |
| 名冊 | 316.2 | 316.2 | 345 |
| 武將詳情 | 326.2 | 326.2 | 179 |
| 詳情分頁（能力／技能／故事） | 328.7 | 328.7 | 172 |
| 裝備分頁 | 330.7 | 330.7 | 120 |
| 關係分頁 | 332.8 | 332.8 | 137 |
| 虎符挑選（空清單） | 334.2 | 334.2 | 130 |
| 商城選單 | 334.0 | 334.0 | 155 |
| 轉蛋頁 | 341.5 | 341.5 | 219 |
| 天命商店 | 352.5 | 352.5 | 241 |
| 回大廳（第 | 1 | 1 | 輪末） |
| 第 | 2 | 2 | 輪末 |
| 第 | 3 | 3 | 輪末 |

峰值 355.3。第 2 輪淨增 2.5MB、第 3 輪 0.2MB：走過的頁面**沒有逐輪累積的漏圖**；但離頁後貼圖也幾乎不降。

## 組成（走完時約 355MB）

| 類別 | MB | 手機上能靠 ASTC 省嗎 |
|---|---|---|
| 圖檔（131 張） | 182 | 能（目前沒壓） |
| 程式畫的漸層底板（339 張，GradientBackground） | 100 | 不能，要改程式 |
| 文字畫布等其他 | 約 73 | 不能 |

## 進大廳前那 193MB（按下「開始遊戲」這一步）

- 漸層底板 278 張 89.8MB：GradientBackground._rasterize。有圓角或邊框時按元件原尺寸（最長 1024）逐張生成；最大的 27 張（各 ≥1MB）就占 54MB。
- ui_bg 5 張 36.6MB：大廳春、秋的橫版與直版都載了（新存檔第 1 年春，秋景用不到），另有 recruit_bg、domestic_bg。
- porcelain 圖集 18.5MB（panel_atlas 2048×2048 單張 16MB）。
- 文字畫布 1642 張 16.9MB。
- 武將詳情底圖 general_detail_bg_v10_martial 8MB（詳情頁還沒開）。
- bg_normal_night 5.4MB、劇情場景圖 2 張 7MB。

## 前 20 大圖檔（全部未壓縮）

| MB | 尺寸 | 首次出現 | 檔案（assets/resources/ 下） |
|---|---|---|---|
| 16 | 2048×2048 | 進大廳前 | ui/porcelain/panel_atlas.png |
| 10.84 | 1920×1480 | 進大廳前 | sprites/ui_bg/lobby_hall_autumn_bg.jpg |
| 10.84 | 1920×1480 | 進大廳前 | sprites/ui_bg/lobby_hall_spring_bg.jpg |
| 7.97 | 1935×1080 | 進大廳前 | sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg |
| 7.91 | 1080×1920 | 進大廳前 | sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg |
| 7.91 | 1080×1920 | 進大廳前 | sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/zhang_he_portrait.png |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/wei_yan_portrait.png |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/xiahou_dun_portrait.png |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/sun_ce_portrait.png |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/gan_ning_portrait.png |
| 6 | 1024×1536 | 進大廳前 | sprites/generals/guan_yu_portrait.png |
| 6 | 1024×1536 | 天命商店 | sprites/generals/cao_cao_portrait.png |
| 5.61 | 824×1784 | 武將詳情 | ui/general-detail-sapphire/bg.jpg |
| 5.37 | 1376×768 | 進大廳前 | textures/bg_normal_night.png |
| 3.52 | 1280×720 | 進大廳前 | sprites/ui_bg/recruit_bg.jpg |
| 3.52 | 1280×720 | 進大廳前 | sprites/ui_bg/domestic_bg.jpg |
| 3.52 | 1280×720 | 進大廳前 | life/scenes/out_bamboo.png |
| 3.52 | 1280×720 | 進大廳前 | life/scenes/edu_academy.png |
| 3.52 | 1280×720 | 進大廳前 | life/scenes/gov_library.png |

## 建議（依省得多排序；都要改現有檔，未動手）

1. 漸層底板：直向線性漸層＋圓角改成窄貼圖加九宮格拉寬，預估可省掉大半的 100MB（未實作、未量）。斜向與放射漸層不適用。
2. 打開 ASTC（建置設定加壓縮預設並套到圖片 meta）：圖檔 182MB 在 ASTC 6×6 下約剩 20MB（按 3.56 bit/px 換算，未建置驗證）。
3. 大廳底圖只載當季、當前方向：省約 26MB（秋兩張 18.75＋另一方向的春 7.9～10.8，需確認轉向行為）。
4. 武將詳情底圖延到開詳情才載：省 8MB。

## 沒量到的

大街、戰場（新存檔要先打贏首戰）、學府、虎符卡面（沒有虎符可裝）、寶物大圖。沒跑戰鬥。
