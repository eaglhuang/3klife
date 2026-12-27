# 直接呼叫 resources.load 的盤點（第二版，可達性查到方法層級）

對象：cloud/stack-1228-b a7d55c6cc，唯讀靜態分析、沒有實跑。本版取代先前的盤點。路徑相對 `assets/scripts`。MB＝寬×高×4，用 PIL 量 `assets/resources` 實檔。
行號是 a7d55c6cc 實際行號；與 第一版清單 不同時寫成「實際行（清單行）」。

## 方法與限制
- 根：LoadingScene／LoginScene／LobbyScene／BattleScene 掛的腳本，加上 3 個 fx prefab。
- 用 TypeScript 型別檢查器追方法參照（含 addComponent、new、介面覆寫），依名稱猜到的假鏈再人工改正。
- 靜態判斷。條件分支只查了下面有寫出來的那些；沒寫條件的不代表一定沒有。
- a7d55c6cc 只有 118 個呼叫點；第一版清單 有 4 個在 a7d55c6cc 不是直接載入（見第 2 節）。

## 共用呼叫鏈代號
- **LOB** = `ui/scenes/LobbyScene.ts:1172 start`（LobbyScene.scene 掛載）
- **BS** = `battle/views/BattleScene.ts:267 start`（BattleScene.scene 掛載）
- **ST**（正式玩家進大街）= LOB → `LifeStreetEntryButton.install`（LobbyScene.ts:1483）→ 點鈕 → `ui/life/cocos/LifeStreetEntry.ts openStreet` → `:387 addComponent(LifeProtoScene)` → `LifeProtoScene.update:6321`。開放條件（LifeStreetEntry.ts:79）：首戰打完或舊制存檔（`?streetQa=1` 可放寬）
- **UNI** = LOB → `_mountLobbyHall:1254` → `new LobbyHallScreenBinder`（LobbyScene.ts:6858）
- **UR** = BS → `BattleUIInitializer.ensureUnitRenderer:240` → `UnitRenderer.initialize:552`／`lateUpdate:1708`

## (1) 走得到的

### 圖片與其他大型資產
| 檔案:行 | 載什麼 | 估 MB | 釋放 | 走到的依據 |
|---|---|---|---|---|
| battle/views/BoardRenderer.ts:751 | `textures/bg_water`（只在水攻） | 16.1 | **實際沒有**：只 `decRef(false)`（VfxAssetRefTracker.ts:37），全專案沒有回收呼叫 | BS → BoardRenderer.update:968 → renderState:1398 → tryEnsureFloodRippleMaterial:237（FloodAttack 才過）→ :277 |
| battle/views/BoardRenderer.ts:756 | 上一行失敗時的 ImageAsset 備援 | 圖存在時不會走到 | 無追蹤 | 同上（只在 Texture2D 載入失敗） |
| ui/general-detail/GeneralDetailScreen.ts:932 | 詳情頁皮膚 40 張 | 12.2 | 無（addRef 後沒有 decRef） | LOB → 名冊選人 → `_openGeneralDetailDirect:11642` → `:11664` 強制 ds3 → GeneralDetailComposite.ts:170 → PortraitWire.ts:68 `new GeneralDetailScreen` → ctor:244 `_loadSkin` |
| ui/general-detail/GeneralDetailScreen.ts:113 | 技能小圖 life/skill-art/popups | 1.0／張 | 有（`SkillIcon.clear` decRef） | 同上，GeneralDetailScreen 的 `_icons`（ctor:246） |
| ui/general-detail/GearPageDs3Skin.ts:27 | 橫式裝備頁皮膚 | 多出約 0.4（bg 5.6、edge 與詳情頁同一張） | 無（模組層 `frames` 常駐） | 詳情面板（ds3）→ GeneralDetailComposite.ts:341 → syncGearPageSkin:120；只在橫式＋裝備分頁 |
| ui/life/cocos/LifeProfilePage.ts:336 | 人物頁場景圖 life/scenes | 3.5／張（直式大街 8.6） | 本頁無 addRef/decRef | ST → openFind:2401／openLifeProfile → openProfile:2240 → `LifeProfilePage.open:2255` → renderScene:263 |
| ui/life/cocos/LifeProfilePage.ts:316 | 人物全身 Q 圖 chibi | 0.3～0.9／張 | 本頁無 | 同上 → renderScene:286（有 figure 才載） |
| ui/life/cocos/LifeProfilePage.ts:532 | 剪影 Q 頭 | 0.25～1.0／張 | 本頁無 | 同上 → renderBond:500 |
| ui/life/cocos/LifeFindPage.ts:319 | city_map_p 或 city_map_l | 4.6／4.9 | 本頁無 | ST → 「地圖找人」(LifeProtoScene.ts:2366)／openFindPerson:2225 → openFind:2401 → LifeFindPage.renderMap:102 |
| ui/components/PremiumKit.ts:64 | 材質 atlas 與圖示 | porcelain_atlas 2.0＋panel_atlas 0.5＋小圖示 | 無（靜態 `_icons` 常駐，屬共用套件） | LOB → `_seasonWrap:808`／UiButton → MaterialPlate.refresh:82 → materialFrame:83；戰鬥 BattleButtonStyle.ts:356 |
| ui/components/PremiumSheen.ts:54 | ui/premium/rim_main | 0.05 | 無（常駐） | LOB → `_mountLobbyRankingBoard:3817` → PortraitPopupSkin → PremiumFrame → PremiumKit.sheen:120 |
| core/bigimage/BigImageLoaderCc.ts:19,22 | 大廳底圖（BigImageCache） | 約 8～11／張 | 有（淘汰／離開大廳） | UNI → LobbyHallThemeNodeView → loadHallBackground；LobbyBackdrop.ts:90 |
| ui/scenes/LoadingScene.ts:599,603 | textures/bg_normal_* | 4.0 | 有（切場景前 decRef，:1858） | LoadingScene.onLoad:391 → _buildUI → _loadBackground:591（603 是備援） |
| ui/components/HallStageCrowd.ts:412 | 大廳 Q 版 Spine | 估不到（spine 素材在私有庫，不在此 checkout） | 有（decRef） | LOB → _registerOwnedUi:1260 → UIManager → HallStageCrowd.show:196 → _spawnSpine |
| battle/views/SpineSharedAtlas.ts:45,46,49 | 戰鬥單位 Spine | 估不到（同上） | 預載那份有 decRef（SpineGeneralOverlay） | BS → prewarmTroopSpines（BattleScene.ts:616）→ SpineUnitOverlay.preload:273 |
| shared/presentation/anim/cocos/WalkSheetView.ts:40 | 走路格圖 2 張 | 6.0 | 有（離開大街） | ST → syncStreetFigures:3530 → applyActorFigure |
| ui/civilian/CivilianStreetLayer.ts:264(167) | 路人頭像 | 0.25／張 | 有 | ST → init → buildAll → LifeProtoScene.ts:1096（STREET_PASSERBY_READY=true） |
| ui/life/cocos/LifeProtoScene.ts:1485(1429) | 練習熱區圖示 | 約 1／張以下 | 有（streetArt scope，onDestroy:7576） | ST → init → buildDebugBar:1462（熱區不受除錯旗標限制；PRACTICE_SPOT_ICON=true） |
| ui/life/cocos/LifeProtoScene.ts:3614(3371) | 街上武將全身圖 | 0.5～1.0／張 | 有 | ST → syncStreetFigures → applyFullBodyFigure |
| ui/life/cocos/LifeProtoScene.ts:7490(6957) | 場景底圖 | 3.5～8.6 | 有（addRef/decRef） | ST → applySceneArt:7483 |
| ui/life/cocos/LifeTalkPage.ts:131 | 對話立繪 | 0.25～6 | 有（close） | ST → 街頭奇遇 openEncounter:6108 → LifeStreetEncounter.openPage:176 |
| ui/life/cocos/LifeSkillPracticePanel.ts:560 | 技能插圖 | 1.0 | 有 | ST → 熱區點擊:1498 → openSpot:4668 → LifeSkillPracticePanel.open:5422 |
| ui/life/cocos/LifeSkillPlayView.ts:211,281,303 | 小遊戲圖 | 0.25／張 | 有 | 同上 → startPlay:755 → new LifeSkillPlayView:772 |
| ui/life/cocos/LifeVenueFigureLayer.ts:166,199,417 | 場所人物與互動圖 | 0.25～1.0／張 | 有 | ST → update → refreshVenueFigures:4918 |
| ui/life/cocos/LifeVenueCardHost.ts:280 | 場所卡頭像 | 0.25～1.0 | 有（clearCard；每卡只有一張） | 同上 → onVenueFigureTap:4958 → LifeVenueCardHost.open |
| ui/life/cocos/LifeVenueRosterRailView.ts:207(201) | 名冊列頭像 | 0.25～1.0／張 | 有 | ST → LifeProtoScene.ts:3846 `new LifeVenueRosterRailView` |
| ui/life/cocos/LifeStoryHost.ts:720(718) | 劇情人物圖 | 0.25～1.0／張 | **有**（artScope，:1433 dispose；舊版寫「無」有誤） | ST → tickStory:268 → tickLord → buildLordPanel |
| ui/life/cocos/LifeDailyActIcons.ts:25(19) | 行動小圖示 | 約 0.25／張 | **有**（res scope，clear；舊版寫「無」有誤） | ST → LifeProtoScene.ts:6668 sync |
| ui/life/cocos/LifeFestivalDecor.ts:61,64 | 節慶裝飾 | 整組 9.2 | 有（LifeProtoScene.ts:7567） | ST → syncFestivalDecor:2784（節慶期間才有） |
| ui/life/cocos/LifeMarriagePage.ts:111,130,159 | 婚禮背景 7.9、立繪、賓客 | 0.25～7.9 | 有 | ST → openRing:3082 → pickRing → openProposal:3332 |
| ui/life/cocos/LifeCityMapPanel.ts:652 | 城市地圖 | 約 5～10 | 有（artRefs.releaseAll） | ST → 地圖鈕:2723 → openCityMap:2730 |
| ui/life/cocos/LifeCityQHeadLayer.ts:295 | 地圖 Q 頭 | 0.25～1.0／張 | 有 | 同上 → LifeMarketMapView → LifeCityQHeadLayer.mount |
| ui/life/cocos/LifePageBase.ts:117 | 分頁頭像 | 0.25～1.0／張 | 有（destroyPage） | ST 的人生分頁；大廳 `_openInstructorAlbum` 亦可 |
| ui/life/cocos/LifeLayerUi.ts:99 | 圓頭像 | 0.25～1.0／張 | 有 | LOB 各面板 applyFlowView（NurtureFlowViewApplier.ts:55）、城市地圖 |
| ui/world/anim/WorldMapQFaces.ts:96 | 地圖 Q 頭 | 1.0／張 | 有 | UNI → 地圖鈕 LobbyHallScreenBinder.ts:478 → WorldMapPanel.onLoad |
| battle/views/effects/BuffGainEffectPool.ts:696 | Buff prefab（不帶貼圖） | <0.1 | 無 | UR → setupAllEffectPools:2074 |

### JSON／shader／字型（各 <0.1 MB，除註明外都沒有釋放）
| 檔案:行 | 走到的依據 |
|---|---|
| ui/scenes/LoadingScene.ts:239,249 | onLoad:391／start:431 |
| core/systems/I18nSystem.ts:254,267,276（276 是字型，換語系有 decRef） | LoginScene._warmUpLobby:144 → ensureLoaded:113 |
| ui/scenes/LobbyScene.ts:3488(3487),3502(3501) | LOB → :1197／:1375 |
| ui/scenes/LobbyScene.ts:6345(6327),6359(6341),6379(6361),6423(6405),6441(6423),6467(6449) | LOB → :1245 底板、:1249 官職 HUD、:1257 廳堂看板 |
| ui/scenes/LobbyScene.ts:12433(12408) | LOB → 商城 `_shop:900` |
| ui/components/PremiumKit.ts:42、PremiumSheen.ts:47（常駐） | 同上表 PremiumKit／Sheen |
| ui/components/portrait/PortraitSoftMask.ts:42 | 詳情面板（ds3）→ GeneralDetailChromePresenter.loadPortrait |
| ui/coreux/UxPainter.ts:301(299)（TTF 字型，MB 估不到） | LOB → AcademyReplacePage 等 coreux 頁 render |
| ui/outing/OutingFlow.ts:74 | LOB → `_openOuting:2900` → new OutingFlow:2910 |
| ui/world/SeasonCycleMount.ts:98 | UNI → mountSeasonAutoShow |
| ui/world/WorldMapEntry.ts:364,380,390(322,338,348) | UNI → 開天下地圖 |
| core/dialogue/LifeSkillLineLoader.ts:14（有 decRef） | LobbyScene 欄位 `_academyLines`:738 |
| core/systems/MaterialSystem.ts:215,237（有 decRef） | BS → warmupCritical（BattleScene.ts:366） |
| ui/life/cocos/LifeProtoScene.ts:2332(2264),4103(3722),4111(3730) | ST → 人物頁台詞、路人台詞 |
| ui/components/BattleButtonStyle.ts:79 | BS → BattleScenePanel.onLoad → 操作說明鈕 |
| ui/components/BattleHUDComposite.ts:803,822 | BattleHUDComposite.onLoad（場景掛載） |
| ui/components/BattleSupportRowComposite.ts:169(163) | BS → BattlePhoneHud.mount（直式手機 HUD） |
| ui/core/BattleTouchEnlargeApplier.ts:65 | BattleLogComposite.onLoad（場景掛載） |
| battle/views/effects/BuffGainEffectPool.ts:801,830 | UR → setupAllEffectPools |
| battle/views/UnitRenderer.ts:2562,3558,3574 | UR |
| battle/views/BattleShaderWarmup.ts:136 | BS:835 |
| battle/views/BattleSceneSetup.ts:135 | BS:724 |
| battle/views/BoardRenderer.ts:220（有 decRef(false)） | BoardRenderer.onLoad:167 |
| battle/views/WeatherFxLayer.ts:247、MoveDustEmitter.ts:27 | UR（setWeather、UnitRenderer.ts:882 moveDust.emit） |
| battle/views/TileBuffStepFx.ts:53、TileBuffVfx.ts:59 | UR → TileBuffMarkers／UnitBuffPickupVfx |
| battle/views/SpineGeneralOverlay.ts:140,152,184 | UR → new SpineUnitOverlay／preload |
| battle/views/AttackVfxPlayer.ts:122,155 | UR；BattleUIBridge._onUnitDamaged |

### 只有旗標／開發路徑才走（正式玩家不會載）
| 檔案:行 | 條件 |
|---|---|
| ui/life/cocos/StreetQHeadProto.ts:363（左右底圖 24 MB，有 decRef）、376 | 只有 `?lifeProto=street`（LifeProtoEntry.ts:25,103） |
| ui/life/cocos/LifeDevOpen.ts:74 | `?lifeProto` 開發面板 |
| ui/dev/DevToolOverlay.ts:175 | 測試工具開啟（`?dev=1` 或設定頁手動開） |
| ui/world/SeasonShowEntry.ts:40,48 | console `__seasonShowDemo()` 或預覽版 `?seasonShowDemo=1` |

## (2) 剔除的
| 檔案:行 | 理由 |
|---|---|
| ui/components/DomesticOutcomeView.ts:163 | `DOMESTIC_ART_PATHS` 五個全是空字串且 `Object.freeze`（ui/core/DomesticOutcomePlayback.ts:26）。`_applyArt` 在 `if (!art.path) return` 就返回。演出本身走得到，但一張圖都不載。5 張 1024×576 圖存在（meta 是 texture 型），沒有其他程式引用。之後填路徑時要注意：現行寫法載 SpriteFrame，對 texture 型 meta 會失敗 |
| ui/core/LobbyHallThemeNodeView.ts:24 | 底圖走 `loadHallBackground`；本函式只給 `decorPath` 用，資料檔沒有任何 `decorPath` |
| ui/components/DeployPanel.ts:467 | 類別沒掛場景、沒人 addComponent |
| ui/components/GeneralPortraitPanel.ts:112 | 同上 |
| ui/panels/GeneralDataDebugPanel.ts:196 | 同上（開發面板） |
| ui/life/cocos/LifeChildBornPage.ts:140 | 沒有可達的建立點 |
| ui/life/cocos/LifeStreetCivilianLayer.ts:172 | 同上 |
| core/storage/DataPageLoader.ts:163 | `loadPagedData` 沒有可達呼叫者 |
| core/storage/DataCatalog.ts:175 | 只有上一行與上述開發面板會用 |
| shared/presentation/face/cocos/QFacePreview.ts:53,54 | 預覽元件沒掛載 |
| shared/presentation/symbol/QSymbolPreview.ts:32 | 同上 |
| shared/presentation/anim/cocos/QAnimDemo.ts:43,44 | 同上 |
| ui/world/WorldMapPanel.ts:630（清單） | a7d55c6cc 已改走資源範圍（:728 `this._res.load`），不是直接載入 |
| ui/world/WorldMapPanel.ts:1465（清單） | a7d55c6cc 已改走資源範圍（:1616），關地圖歸還 |
| ui/world/WorldMapEntry.ts:311（清單） | a7d55c6cc 該處沒有直接載入 |
| ui/life/cocos/LifeStreetLongArt.ts:128（清單） | a7d55c6cc 已改走資源範圍（:93 `scope.load`，dispose 歸還） |

## (3) 走得到且未釋放，前五大（正式玩家）

### 1. 水攻戰場的水面圖 16.1 MB
- 玩家做什麼：打水攻戰（大廳城市功能的「出征→洪戰」，或 `battleTactic: flood-attack` 的關卡，例如 encounters.json 的「水淹七軍」）。「洪戰」鈕在目前大廳版面是否看得到沒有查。
- 量：`textures/bg_water.png` 2752×1536 一張。
- 為何沒放：BoardRenderer.onDestroy 有 `vfxRefs.close()`，但用的是 `decRef(false)`，只減計數不釋放；註解說交給 releaseUnusedAssets，全專案沒有任何呼叫，四個場景的 autoReleaseAssets 都是 false。第一次水攻後常駐到關掉遊戲。
- 鏈：BattleScene.start → BoardRenderer.update:968 → renderState:1395 → tryEnsureFloodRippleMaterial:237 → loadFloodRippleMaterial:277 → loadResourceTexture:749。

### 2. 武將詳情皮膚 12.2 MB
- 玩家做什麼：從名冊等入口開任一武將詳情（直、橫式都會建這個畫面）。
- 量：寶藍琉璃 26 張 10.4（其中 bg 824×1784＝5.6、stage 772×1028＝3.0）、ui/premium 8 張 0.3、五維與運氣圖示 6 張 1.5。整個 sapphire 資料夾 35 張 11.2，本處沒載 medal_0～4、dia_* 共 9 張。
- 別處也用：edge_titan、badge_ssr、badge_n（SeasonParadeEventShow.ts:63-65，走資源範圍借還）；bg、edge_titan（GearPageDs3Art.ts:14-15，同樣不放）；ui/premium（PremiumKit 等）；stat-icons（名冊 GeneralListComposite、出巡、學府圖示）。
- 為何沒放：`_loadSkin` 每建一個畫面就 addRef，畫面沒有覆寫 destroy 去 decRef；關閉時畫面留著重用（PortraitWire `idle`），換場景後丟掉重建會再加一次引用。
- 鏈：LobbyScene 名冊選人 → _openGeneralDetailDirect:11642 → _openCharacterFormalPanel（:11664 設 ds3）→ GeneralDetailComposite.show:170 → openGeneralDetailPortraitScreen → GeneralDetailScreen ctor:244 → _loadSkin:930。
- 注意：元件本身預設是 unified 版型，是大廳這行強制 ds3 才走到。

### 3. 人物頁場景圖與人物圖：每個 3.5 MB 起，會累積
- 玩家做什麼：大街上用「地圖找人」或關係人連結看不同人的人生檔案。
- 量：背景 3.5（直式大街 8.6）；另有全身圖每人 0.3～0.9、剪影頭 0.25～1.0。看 N 個不同地點就是約 3.5×N。
- 為何沒放：本頁三處 load 都沒 addRef/decRef。例外：同一張若之後被大街底圖（applySceneArt）、場所人物層等借過又還到 0，會一起被放掉。所以會留下的是「看過檔案但沒走進去／街上沒出現」的那些。實際累積量要實跑才知道。
- 鏈：LifeProtoScene.openFind:2401 → openProfile:2240 → LifeProfilePage.open → render:212 → renderScene:263 → sceneArt:331／fullBody:314；renderBond:500 → shadowHead:525。

### 4. 找人頁城市底圖 4.6～4.9 MB（直橫都看過約 9.5）
- 玩家做什麼：大街上開「找人」頁。
- 量：city_map_p 810×1500＝4.6；city_map_l 1600×800＝4.9。
- 為何沒放：mapArt 沒 addRef/decRef。之後若開過城市地圖再關（artRefs.releaseAll），同一張會被放掉。
- 鏈：ST → openFind:2401 → LifeFindPage.open → render → renderMap:102 → mapArt:315。

### 5. PremiumKit 材質 atlas 約 2.5 MB 以上
- 玩家做什麼：開到使用 porcelain 材質按鈕／底板的畫面（大廳與戰鬥皆有）。
- 量：porcelain_atlas 1024×512＝2.0、panel_atlas 512×256＝0.5，另有小圖示。
- 為何沒放：`PremiumKit._icons` 靜態快取，沒有清除路徑。這是共用 UI 套件，常駐可視為刻意設計。
- 鏈：LobbyScene._seasonWrap:808 → mountSeasonWrapPage → mountUiButton → MaterialPlate.refresh → PremiumKit.materialFrame:83 → loadIcon:60。

## 和上一版的主要差異
- 內政插圖 11.2 MB：實際是 0。
- DeployPanel 20.1 MB：實際是 0。
- bg_water 16.1 MB：上一版記「有釋放」，實際沒有回收。
- LifeStoryHost、LifeDailyActIcons：上一版記「無」，實際有釋放。
- LifeVenueCardHost「多張漏放」：查不到，每張卡只有一張臉。
