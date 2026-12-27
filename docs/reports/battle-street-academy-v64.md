# 戰場／大街／學府 真瀏覽器量測（公開版 v64，改前基準）

軟體繪圖 Chromium、直屏 390×844、亂數固定。貼圖量＝WebGL 貼圖估算（寬×高×4），非整機記憶體；時間不代表手機。
入口：戰場 `?qaBattle=1&qaPlayer=zhang-fei`（代打打完、「再來一場」三輪）；大街、學府從新存檔進大廳後點入（大街帶 `?streetQa=1`），各三輪進出。

## 總表
| 頁面／時點 | 貼圖 MB | draw call | 備註 |
|---|---|---|---|
| 戰場 第1場開場 | 230.6 | 169 | |
| 戰場 第1場自動對打中最大 | — | 285 | 超過上限 200 |
| 戰場 第1場結算 | 292.8 | 236 | 超過上限 200 |
| 戰場 第2場開場／結算 | 292.2／332.2 | 170／249（對打中最大 298） | |
| 戰場 第3場開場／結算 | 332.1／349.1（峰值 363.2） | 171／262（對打中最大 313） | |
| 大廳（進大街前） | 300.7 | 136 | |
| 大街 三次 | 382.4／382.7／382.5 | 247／240／240 | 超過 200 |
| 離開大街後大廳 三次 | 352.8／353.7／353.6 | 137 | 第一次多留約 52MB，之後不再加 |
| 學府入學 三次 | 373.3／372.9／372.9 | 284 | 超過 200 |
| 離開學府後大廳 三次 | 373.3／372.9／372.9 | 137 | 比進學府前（355）多留約 18MB，之後不再加 |

## 發現
1. **戰場每打一場，下一場開場就多約 40～60MB**（230.6→292.2→332.1）。多出來的主要是 2048² 合圖（開場 5 張 70MB → 兩場後 8 張 118MB）和程式生成像素貼圖。v64 沒有合圖張數上限；較新的 ImageMemoryPolicy 設 maxAtlasCount=1，v65 要用同一腳本對照。第 3 場結算後停在 349MB，只打三場，是否到頂沒有驗證。
2. 大街、學府三輪沒有逐輪累加，但離開後不放（大街約 52MB、學府約 18MB）。
3. 直屏下大廳同時留著春、秋的橫版與直版底圖共四張約 37MB。
4. **放戰法那一下沒有單獨量到**：v64 帶 `qaUltimate` 開場仍是 SP 0；三場代打過程的 draw call 最大值有涵蓋，但沒有確認戰法有施放。

## 前 10 大貼圖

### 戰場第1場開場
| MB | 尺寸 | 來源 |
|---|---|---|
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg |
| 6 | 1024×1536 | sprites/generals/guan_yu_portrait.png |
| 6 | 1536×1024 | 動態圖集 |
| 5.37 | 1376×768 | textures/bg_normal_night.png |
| 5.33 | 1024×1024 | bundles/vfx_core/prefabs/bossAnger/angerLight03.png |
| 4.03 | 1376×768 | textures/bg_normal_day.png |

### 戰場第3場結算
| MB | 尺寸 | 來源 |
|---|---|---|
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | 動態圖集 |
| 16 | 2048×2048 | (文字等畫布) |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg |
| 6 | 1024×1536 | sprites/generals/guan_yu_portrait.png |

### 大街
| MB | 尺寸 | 來源 |
|---|---|---|
| 16 | 2048×2048 | 動態圖集 |
| 12 | 2048×1536 | life/mkt/mkt_L1_right_seamfix.png |
| 12 | 2048×1536 | life/mkt/mkt_L1_left_seamfix.png |
| 10.84 | 1920×1480 | sprites/ui_bg/lobby_hall_autumn_bg.jpg |
| 10.84 | 1920×1480 | sprites/ui_bg/lobby_hall_spring_bg.jpg |
| 7.97 | 1935×1080 | sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg |
| 6 | 1024×1536 | sprites/generals/zhang_he_portrait.png |
| 6 | 1024×1536 | sprites/generals/wei_yan_portrait.png |

### 學府
| MB | 尺寸 | 來源 |
|---|---|---|
| 16 | 2048×2048 | 動態圖集 |
| 10.84 | 1920×1480 | sprites/ui_bg/lobby_hall_autumn_bg.jpg |
| 10.84 | 1920×1480 | sprites/ui_bg/lobby_hall_spring_bg.jpg |
| 7.97 | 1935×1080 | sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_autumn_bg_portrait.jpg |
| 7.91 | 1080×1920 | sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg |
| 6 | 1024×1536 | sprites/generals/zhang_he_portrait.png |
| 6 | 1024×1536 | sprites/generals/wei_yan_portrait.png |
| 6 | 1024×1536 | sprites/generals/xiahou_dun_portrait.png |
| 6 | 1024×1536 | sprites/generals/sun_ce_portrait.png |
