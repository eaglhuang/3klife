# 大廳首頁貼圖稽核（e490c2534f，唯讀靜態分析）

## 先講結論與可信度
- 靜態可追到的貼圖：**橫式 48 張／67.8MB、直式 34 張／73.7MB**（非秋季，以春季底圖代表；含 12MB 標題殘留）。秋季橫式的春季底圖換成秋季，和命鏡底圖是同一張，少 10.84MB（57MB）。
- 總PM的數字是 131MB／77 張（mailbox/to-cloud/20261227-2200）。信裡沒寫量法、直橫、走過哪些頁，我在查過的 mailbox 與 docs 裡沒找到清單。**約 57～63MB、29～43 張我對不上**。
- 可能來源（全部不確定，未實測）：
  1. Spine 走動武將的頁圖。`assets/resources/spine/generals/` 在 .gitignore（只在私有倉庫），這裡量不到。hall-wander.json 有趙雲、張飛、關羽、呂布四套，2048 頁一張就 16MB。
  2. 程式借的頭像（選主將卡、官職 HUD、卡組、毛遂自薦者等，每張 256×256＝0.25MB）與走動小人 Q 版圖。張數依存檔而定。
  3. 載入畫面的主視覺（直式 autumn portrait 7.91MB＋立繪最多約 6MB）。LoadingScene.ts:1799 有 releaseByTag，但預設只減計數，是否真的釋放不確定。
  4. 量之前開過別的頁：UI 圖進 ResourceManager 快取後不會自己放。
- 量法建議（第一步）：實機或模擬器開 `?leftoverQa=1`，停在首頁，主控台打 `__textureTop()`（LeftoverCheckCc.ts:49）。它只印前 20 張，要把 LeftoverCheck.ts:47 的 `count = 20` 暫改 200 才拿得到全部 77 張。
- MB＝寬×高×4（PIL 量 assets/resources 實檔）。與遊戲內 `textureBytes`（ResourceIdleCache.ts:62）未壓縮時算法相同。
- 動態合圖、Label 字圖快取、引擎內建小圖不在表內。合圖不是 `assetManager.assets` 裡的 Texture2D，推定不在 77 張內（不確定）。

## 為什麼點都沒點就載這麼多
LobbyScene.start()（:1175）掛阻擋畫面（:1246）後，再在背景把約 60 個彈窗／子頁全部掛起來（:1274，LobbyMountScheduler 閒置就建，最久等 1.2 秒一定建）。
每個畫面 showScreen → `UIPreviewBuilder.buildScreen` → `preloadSlots(全部 skin 槽)`（UIPreviewBuilder.ts:146），**宿主 inactive 也照載**。只有季節底圖有成對歸還（1228-b），其他 UI 圖沒有人放。

表中「由誰載」的 skin 列共用同一條鏈：`UISkinResolver.ts:125 ← UIPreviewBuilder.ts:146 ← UIScreenPreviewHost.ts:263 ← LobbyScene.ts:10204 _mountPreviewScreenHost ← start() 的 mounts／_deferredMounts`。「顯示大小」是看版面估的，沒實機量。

## 逐張清單（由大到小；橫／直＝哪個版面會有）
| # | 路徑（assets/resources/） | 寬×高 | MB | 版面 | 由誰載 | 首頁實際顯示（估） | 能否縮 | 能否晚載 | 離開就放／目前 |
|---|---|---|---|---|---|---|---|---|---|
| 1 | sprites/ui_bg/lobby_hall_autumn_bg.jpg | 1920×1480 | 10.84 | 橫直 | skin 槽 `bml.bg.full`：bloodline-mirror-ascension-screen 等4畫面 | 隱藏（命鏡頁打開才全螢幕） | 可：1440×1110（省4.8）需看畫質 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 2 | sprites/ui_bg/lobby_hall_spring_bg.jpg | 1920×1480 | 10.84 | 橫直 | LobbyHallThemeNodeView.ts:26 resources.load <- LobbyScene.ts:6354 _mountLobbyBackdrop（直式也載橫圖）／橫式殿內 LobbyHallScreenBinder <- LobbyScene.ts:7180 _openLobbyHall | 橫式全螢幕；直式被殿內圖蓋住＝看不到 | 可：1440×1110（省4.8）需看畫質 | 橫式否；直式可以不載 | 有（1228-b：releaseLobbyBackgrounds，離開大廳放） |
| 3 | sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg | 1935×1080 | 7.97 | 橫直 | UIPreviewBuilder.ts:938 _applyScreenBackdrop <- showScreen(character-ds3-main) <- LobbyScene.ts:10220 | 隱藏（武將詳情全螢幕） | 可：1280×714（省4.5） | 可：打開武將詳情才載 | 可；目前沒放（ResourceManager 快取） |
| 4 | sprites/ui_bg/lobby_hall_spring_bg_portrait.jpg | 1080×1920 | 7.91 | 直 | LobbyHallThemeNodeView.ts（殿內直式圖）<- LobbyHallScreenBinder.ts:630 <- LobbyScene.ts:7180 _openLobbyHall | 直式全螢幕 | 可：900×1600（省2.4）需看畫質 | 否（首頁底圖） | 有（1228-b：releaseLobbyBackgrounds，離開大廳放） |
| 5 | sprites/generals/liu_bei_portrait.png | 1024×1536 | 6.00 | 橫直 | 標題殘留：LoginScene.ts:124 showScreen(title-screen) 借出後不歸還（不是大廳載的） | 0（大廳看不到） | 可：512×768（省4.5），與其他立繪一致 | 不需要載 | 可；目前沒放 |
| 6 | sprites/generals/sun_quan_portrait.png | 1024×1536 | 6.00 | 橫直 | 標題殘留：LoginScene.ts:124 showScreen(title-screen) 借出後不歸還（不是大廳載的） | 0（大廳看不到） | 可：512×768（省4.5），與其他立繪一致 | 不需要載 | 可；目前沒放 |
| 7 | life/scenes/edu_academy.png | 1280×720 | 3.52 | 橫直 | skin 槽 `academy.event.illust.season`：academy-event-screen | 隱藏（事件卡內約 75%×46%） | 可：960×540（省1.5） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 8 | life/scenes/out_bamboo.png | 1280×720 | 3.52 | 橫直 | skin 槽 `academy.event.illust.school`：academy-event-screen | 隱藏（事件卡內約 75%×46%） | 可：960×540（省1.5） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 9 | sprites/ui_bg/domestic_bg.jpg | 1280×720 | 3.52 | 橫直 | skin 槽 `domestic.backdrop`：domestic-screen | 隱藏（內政頁 1920×1080） | 可：960×540（省1.5） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 10 | sprites/ui_bg/recruit_bg.jpg | 1280×720 | 3.52 | 橫直 | skin 槽 `auto.gacha-ds3.gachads3_body_background`：gacha-ds3 | 隱藏（抽卡頁全螢幕） | 可：960×540（省1.5） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 11 | sprites/ui_families/general_detail/detail_content_bg.png | 720×760 | 2.09 | 橫直 | skin 槽 `std.bg.full`：spirit-tally-detail-screen | 隱藏（虎符詳情全螢幕） | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 12 | sprites/generals/zhang_fei_portrait.png | 512×768 | 1.50 | 橫直 | skin 槽 `auto.character-ds3-main.portraitimage`：character-ds3-main | 隱藏（595×1058；開啟時換成該武將立繪） | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 13 | ui/mission-icons/mission_icon_sheet.png | 480×384 | 0.70 | 橫直 | LobbyMaterialSkin.ts:121（大廳頂欄資源圖示）（呼叫鏈未逐行追，不確定） | 小圖示約 30～40 | 不值得 | 否（首頁可見） | 可；目前沒放（ResourceManager 快取） |
| 14 | sprites/lobby/bg_shop.png | 512×288 | 0.56 | 橫 | skin 槽 `shop.bg`：shop-main-screen | 隱藏（商店頁全螢幕） | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 15 | sprites/generals/chibi/guan_yu_chibi.png | 292×501 | 0.56 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_2`：lobby-hall-screen | 版面樣本，上場時被關掉（LobbyHallScreenBinder.ts:931）＝0；走動小人若剛好同一位才看得到 | 不建議（走動小人共用） | 可：不載版面樣本 | 可；目前沒放（ResourceManager 快取） |
| 16 | sprites/generals/chibi/zhang_fei_chibi.png | 279×467 | 0.50 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_4`：lobby-hall-screen | 版面樣本，上場時被關掉（LobbyHallScreenBinder.ts:931）＝0；走動小人若剛好同一位才看得到 | 不建議（走動小人共用） | 可：不載版面樣本 | 可；目前沒放（ResourceManager 快取） |
| 17 | sprites/generals/chibi/huang_zhong_chibi.png | 268×427 | 0.44 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_6`：lobby-hall-screen | 版面樣本，上場時被關掉（LobbyHallScreenBinder.ts:931）＝0；走動小人若剛好同一位才看得到 | 不建議（走動小人共用） | 可：不載版面樣本 | 可；目前沒放（ResourceManager 快取） |
| 18 | life/market_map/inn.png | 300×300 | 0.34 | 橫直 | LifeStreetEntry.ts:242 <- LobbyScene start() LifeStreetEntryButton.install | 約 60×60 | 不值得 | 否（首頁可見） | 可；目前沒放（ResourceManager 快取） |
| 19 | sprites/generals/chibi/liu_bei_chibi.png | 204×433 | 0.34 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_3`：lobby-hall-screen | 版面樣本，上場時被關掉（LobbyHallScreenBinder.ts:931）＝0；走動小人若剛好同一位才看得到 | 不建議（走動小人共用） | 可：不載版面樣本 | 可；目前沒放（ResourceManager 快取） |
| 20 | sprites/ui_families/general_detail/detail_header_fill.png | 442×196 | 0.33 | 橫直 | skin 槽 `widget.header.plaque.fill`：spirit-tally-detail-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 21 | sprites/ui_families/common/commerce/btn_primary_disabled.png | 512×160 | 0.31 | 橫 | skin 槽 `shop.button.primary`：shop-main-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 22 | sprites/ui_families/common/commerce/btn_primary_normal.png | 512×160 | 0.31 | 橫 | skin 槽 `ui-common-metal.commerce.primary`：shop-main-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 23 | sprites/ui_families/common/commerce/btn_primary_pressed.png | 512×160 | 0.31 | 橫 | skin 槽 `shop.button.primary`：shop-main-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 24 | sprites/ui_families/common/equipment/btn_primary_disabled.png | 512×160 | 0.31 | 橫直 | skin 槽 `bml.button.primary`：bloodline-mirror-ascension-screen 等4畫面 | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 25 | sprites/ui_families/common/equipment/btn_primary_normal.png | 512×160 | 0.31 | 橫直 | skin 槽 `bml.button.primary`：bloodline-mirror-ascension-screen 等4畫面 | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 26 | sprites/ui_families/common/equipment/btn_primary_pressed.png | 512×160 | 0.31 | 橫直 | skin 槽 `bml.button.primary`：bloodline-mirror-ascension-screen 等4畫面 | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 27 | sprites/ui_families/common/paper_utility/btn_primary_disabled.png | 512×160 | 0.31 | 橫直 | skin 槽 `season.chronicle.button.bg`：season-chronicle-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 28 | sprites/ui_families/common/paper_utility/btn_primary_normal.png | 512×160 | 0.31 | 橫直 | skin 槽 `season.chronicle.button.bg`：season-chronicle-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 29 | sprites/ui_families/common/paper_utility/btn_primary_pressed.png | 512×160 | 0.31 | 橫直 | skin 槽 `season.chronicle.button.bg`：season-chronicle-screen | 隱藏（按鈕約 240×68） | 可：256×80（省0.23）需看九宮格 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 30 | sprites/generals/chibi/zhuge_liang_chibi.png | 163×424 | 0.26 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_5`：lobby-hall-screen | 版面樣本，上場時被關掉（LobbyHallScreenBinder.ts:931）＝0；走動小人若剛好同一位才看得到 | 不建議（走動小人共用） | 可：不載版面樣本 | 可；目前沒放（ResourceManager 快取） |
| 31 | sprites/generals/avatars/zhang_fei_avatar.png | 256×256 | 0.25 | 橫直 | skin 槽 `auto.lobby-hall-screen.lobbyhallscreen_img_1`：lobby-hall-screen | 名牌頭像約 72×72 | 可：128×128（省0.19） | 否（首頁可見） | 可；目前沒放（ResourceManager 快取） |
| 32 | sprites/ui_avatars/unknown_avatar_f.png | 256×256 | 0.25 | 橫直 | skin 槽 `hub.avatar`：bonding-setup-screen 等6畫面 | 約 64～96（多在隱藏窗） | 可：128×128（省0.19） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 33 | sprites/ui_avatars/unknown_avatar_m.png | 256×256 | 0.25 | 橫直 | skin 槽 `bonding.avatar`：bonding-setup-screen | 約 64～96（多在隱藏窗） | 可：128×128（省0.19） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 34 | sprites/ui_families/common/noise/paper_noise_256.png | 256×256 | 0.25 | 橫 | skin 槽 `parchment.bg.noise`：shop-main-screen | 隱藏或小裝飾 | 可：128×128（省0.19） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 35 | sprites/ui_families/common/shadow/shadow_01.png | 256×256 | 0.25 | 橫直 | skin 槽 `parchment.bg.shadow`：network-status-screen 等2畫面 | 隱藏或小裝飾 | 可：128×128（省0.19） | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 36 | sprites/ui_families/common/bleed/bleed_dark.png | 128×128 | 0.06 | 橫 | skin 槽 `item.cell.bleed`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 37 | sprites/ui_families/common/bleed/bleed_parchment.png | 128×128 | 0.06 | 橫 | skin 槽 `parchment.bg.bleed`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 38 | sprites/ui_families/general_detail/formal/header_band_formal.png | 128×128 | 0.06 | 橫直 | skin 槽 `widget.header.plaque.band`：spirit-tally-detail-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 39 | sprites/ui_families/common/parchment/frame.png | 80×80 | 0.02 | 橫直 | skin 槽 `parchment.bg.frame`：season-chronicle-screen 等2畫面 | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 40 | sprites/ui_families/common/item_cell/bg.png | 64×64 | 0.02 | 橫 | skin 槽 `item.cell.bg`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 41 | sprites/ui_families/common/item_cell/border_artifact.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.artifact.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 42 | sprites/ui_families/common/item_cell/border_common.png | 64×64 | 0.02 | 橫 | skin 槽 `item.cell.frame`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 43 | sprites/ui_families/common/item_cell/border_epic.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.epic.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 44 | sprites/ui_families/common/item_cell/border_legendary.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.legendary.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 45 | sprites/ui_families/common/item_cell/border_rare.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.rare.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 46 | sprites/ui_families/common/item_cell/border_special.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.special.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 47 | sprites/ui_families/common/item_cell/border_uncommon.png | 64×64 | 0.02 | 橫 | skin 槽 `rarity.uncommon.border`：shop-main-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 48 | sprites/ui_families/common/parchment/fill.png | 64×64 | 0.02 | 橫直 | skin 槽 `season.chronicle.row.bg`：season-chronicle-screen 等2畫面 | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |
| 49 | sprites/common/icon_network.png | 28×28 | 0.00 | 橫直 | skin 槽 `netstat.icon.sprite`：network-status-screen | 隱藏或小裝飾 | 不值得 | 可：打開該頁才載 | 可；目前沒放（ResourceManager 快取） |

## 合計
| | 橫式 | 直式 |
|---|---|---|
| skin 槽預載 | 42 張／35.9MB | 27 張／33.9MB |
| 加程式直接載與標題殘留 | 48 張／67.8MB | 34 張／73.7MB |
| 對 131MB／77 張的差 | 63MB／29 張 | 57MB／43 張 |

直橫差異：直式商店掛 shop-choose（橫式 shop-main 的十幾張小圖不載），但直式同時載「直式殿內圖 7.91」和「橫式背景圖 10.84」兩張底圖。

## 低風險可直接做
省量為靜態估計，都還沒實測。

| 順序 | 做什麼 | 改哪裡 | 橫／直省 | 風險 |
|---|---|---|---|---|
| 1 | 直式的主背景改用直式底圖（和殿內同一張）。現在橫圖在直式下被蓋住 | LobbyScene.ts `_refreshLobbyBackdrop`（:6368 附近）給 resolveHallSceneTheme 傳 `portrait` | 0／10.8 | 低。要看「進子頁收起大廳」時露出的背景、轉向 |
| 2 | 標題的孫權、劉備立繪，離開標題時歸還 | LoginScene.ts 的 onDestroy：先把 sprite 脫鉤，再 `releaseAsset(path, {autoReleaseTexture:true})`（兩張） | 12／12 | 低到中。要確認真的降下來、回標題會重載、沒有別處借同一張 |
| 2b | （可疊加）兩張 1024×1536 縮成 512×768 | sprites/generals/sun_quan_portrait.png、liu_bei_portrait.png（武將詳情也用） | 單做省 9／9 | 低。美術看一下；與 2 同做時首頁不再多省 |
| 3 | 拿掉大廳版面樣本 Q 版圖 img_2～6。樣本節點在人群上場時本來就關掉（LobbyHallScreenBinder.ts:931） | skins/lobby-hall-screen.skin.json；layouts/lobby-hall-screen.json、.layout.json、.layout.portrait.json 的 skinLayers | 最多 2.2／2.2（走動小人是同一位時省較少） | 低。版面由 HTML 轉出，重轉可能加回來 |
| 4 | 武將詳情全螢幕背景改成宿主啟用時才載 | UIPreviewBuilder.ts `_applyScreenBackdrop`（:924 附近） | 8／8 | 中低。第一次打開可能晚一拍出背景 |

1～3 合計：橫約 14MB、直約 25MB。加上 4：橫約 22MB、直約 33MB。

## 中風險（要過 80MB 主要靠這些）
| 做什麼 | 改哪裡 | 省 | 風險 |
|---|---|---|---|
| 隱藏中的宿主不預載 skin 圖，第一次啟用才載（畫面結構照舊預建） | UIPreviewBuilder.ts:146 加延後選項；LobbyScene `_mountPreviewScreenHost` 傳入 | 約 25～30（和下兩列重疊） | 中。首次開頁閃一下；有程式在掛載後直接讀 spriteFrame 的要查 |
| 只做命鏡五個宿主改成點到才掛（含 SpiritFamilyOverview） | LobbyScene.ts:10044～10063 與控制器註冊（:10745 附近） | 底圖 10.8（秋季橫式 0）＋按鈕 0.9 | 中低。UIManager 註冊要跟著改 |
| 抽卡、內政、學府事件（兩張 1280×720）、虎符詳情、商店的宿主改成點到才掛 | _mountSecondaryMainHubs、_deferredMounts | 約 18～20 | 中。各頁有轉向重建與返回重用 |
| 子頁關閉後歸還該頁大圖 | UIScreenPreviewHost 加借還；UISkinResolver 目前只借不還 | 首頁不省；走過子頁後才不會一直長 | 中。共用圖要引用計數（參考 PROG-2-12481 凍結事故） |
| 四季大廳橫圖 1920×1480→1440×1110、直圖→900×1600 | sprites/ui_bg/lobby_hall_* | 橫 4.8／直 2.4（直式若未做第 1 項再加 4.8） | 中。首頁主畫面，要美術看；載入畫面與命鏡共用 |

## 到 80MB 的路線（從實機 131 起算，需省 51 以上）
| 步驟 | 橫式累計省 | 直式累計省 | 橫式約剩 | 直式約剩 |
|---|---|---|---|---|
| 0. 先抓 77 張完整清單 | 0 | 0 | 131 | 131 |
| 1～3 低風險 | 14 | 25 | 117 | 106 |
| 4 詳情背景晚載 | 22 | 33 | 109 | 98 |
| 隱藏宿主不預載 skin（含命鏡、抽卡、內政、學府、虎符、商店；含版面樣本以外的小圖，約再省 30） | 52 | 63 | 79 | 68 |
| 大廳底圖縮小（要美術過） | 57 | 65 | 74 | 66 |

前提：實機 131 裡真的包含上面這些（靜態看應該有）。橫式只剩很小餘裕，第 0 步抓到的另外 60MB 若主要是 Spine，下一個目標是 Spine 頁圖依記憶體規格限 1024（私有倉庫，另案）。秋季橫式命鏡底圖本來就和大廳共用，該步少省 10.8，橫式會停在 85～90，需要靠 Spine 或底圖再補。

## 不確定事項
- 沒跑遊戲、沒跑測試；「載入」與「不釋放」都是讀碼推定。
- skin 模擬用自寫腳本（未提交），條件掛載（新手開場、初始展示、轉向重載）未逐一分支。
- 季節事件窗、任務頂欄圖示等少數呼叫鏈沒有逐行追到。
- skin 槽 `lobby_hall_spring_bg_lite` 指向不存在的檔，載入失敗、不佔記憶體（只會有警告）。
