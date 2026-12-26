# 直接載入資源的搬移清單（資源管理器正式版）

只列清單，沒有改任何一個檔。接口與寫法對照見 `assets/scripts/core/systems/ResourceScope.ts`；每搬一頁前先跑 `node tools_node/find-resource-users.js <路徑>`。

- 掃描方式：`tools_node/check-resource-bypass.js` 的規則（分支起點 4912c05cc3），再逐一讀呼叫處。
- 結果：87 檔，其中 `ResourceHubCore.ts` 是管理器本體，待搬 86 檔。另有 64 檔只走 ResourceManager 舊接口，列在最後。
- 判斷來自讀碼，沒有進 Cocos、沒有量記憶體。「不歸還」指找不到對應的 decRef。
- 掃描認字面寫法；路徑由資料或變數組出來的，同組名單可能不完整。

風險：**高**＝搬錯會放掉別人正在畫的圖，或檔案大、多組在改；**中**＝要連同別的檔一起搬，或持有方式要改寫；**低**＝單檔、改完就好。

## 先處理：現有程式就有的疑點

這幾處不是搬移造成的，建議先確認，沒有實機重現過。

| 位置 | 問題 | 建議 |
|---|---|---|
| `ui/general-detail/GeneralDetailScreen.ts:113-118` | 清圖時對 `spriteFrame.texture` 呼叫 decRef。這張 frame 沒設 `packable = false`，引擎若把它併進大圖，這裡扣到的是引擎的大圖，原貼圖則沒還 | 改成記住載入時的 texture，或搬到 scope |
| `battle/views/WeatherFxLayer.ts:230`、`battle/views/MoveDustEmitter.ts:230` | 銷毀時同樣從 `frame.texture` 取貼圖來 destroy，也沒設 packable。貼圖是自建的，會不會被併圖要在引擎裡看 | 建立時另存 texture，或設 `packable = false` |
| `ui/life/cocos/LifeProfilePage.ts:313,333,527`、`ui/life/cocos/LifeStoryHost.ts:714` | 畫面在用貼圖但沒有 addRef；別的生活頁用同一張並歸零時，這頁的圖會被放掉 | 和同路徑的生活頁一起搬（第 3 批） |
| `ui/life/cocos/LifeFestivalDecor.ts:64` | 貼圖型裝飾只對自建的 frame 記帳，貼圖本身沒有人持有，情況同上 | 第 3 批，跟 ArtRefKeeper 一起 |
| `ui/components/GeneralListComposite.ts:1487`、`ui/components/GeneralPortraitPanel.ts:111` | 同上，沒有 addRef | 第 4 批 |
| `ui/components/HallStageCrowd.ts:395-400` | 骨架載完時畫面已換輪就直接丟下，不 addRef 也不放，會留在引擎快取 | 搬到 scope 後自動處理 |

## 同一份資源、要一起搬的組

| 資源 | 使用者（＊＝只走舊接口） |
|---|---|
| `data/generals` | AttackVfxPlayer、BattleSceneLoader、DataPageLoader、LoadingScene、LobbyScene、SeasonCycleMount、ComboDeployHintView＊、LifeStreetEntry＊、QaBattleEntryRunner＊ |
| `data/world-geo.v1` | WorldMapEntry、SeasonShowEntry、SeasonCycleMount |
| `data/world-city-owner.v1` | WorldMapEntry、SeasonCycleMount |
| `data/hall-map/hall-map-events` | WorldMapEntry、SeasonCycleMount、LobbyScene |
| `data/season-show-tuning` | SeasonShowEntry、SeasonCycleMount |
| `data/generals-index` | DataCatalog、LifeDevOpen、BattleUIBridge＊、GeneralAvatarLoader＊ |
| `data/master/generals-base` | DataPageLoader、GeneralDataDebugPanel |
| `effects/vfx-buff-quad` | BattleShaderWarmup、BuffGainEffectPool |
| 分包 `audio` 的音效 | AudioSystem、AcademyStageHost、LobbySeasonPanels、BattleSceneLoader |
| 分包 `vfx_core` | BoardRenderer、ArrowShotView、SlashShotView、BuffGainEffectPool、BattleSceneLoader、VfxComposerTool |
| Q 版全身圖／頭像（路徑由函式組出） | LifeProtoScene、LifeStreetCivilianLayer、CivilianStreetLayer、WorldMapQFaces、LifeProfilePage、LifeLayerUi 等生活頁 |

json 解析後是純資料，資產被放掉也不會破圖，所以 json 組的「一起搬」是為了省重複載入，不是安全問題。貼圖、特效、骨架、聲音才是。

## 建議順序與逐檔清單

「現況」欄：載入處數量與引用處理。

### 第 1 批：大地圖與屬性頁（使用者看得到、記憶體收益大）

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `ui/general-detail/GeneralDetailScreen.ts` | 載 2 處；外框圖每個實例 addRef、不歸還；另見上方疑點 | 高 | load texture＋defer 銷毀自建 frame；須基於含 a6bf345463 的版本 |
| `ui/general-detail/GearPageDs3Skin.ts` | 載 1 處；模組層快取，不歸還 | 中 | 改掛頁面範圍，或明確 pin |
| `ui/world/WorldMapPanel.ts` | 載 2 處；事件貼圖快取沒有歸還 | 高 | 頁面範圍；多組在改，先約時間 |
| `ui/world/anim/WorldMapQFaces.ts` | ImageAsset 自己記帳，成對 | 中 | load image；自建貼圖用 defer |
| `ui/world/WorldMapEntry.ts` | json 4 處 | 低 | 與下兩檔一起 |
| `ui/world/SeasonShowEntry.ts` | json 2 處 | 低 | 同上 |
| `ui/world/SeasonCycleMount.ts` | json 1 處（載 8 份，含大檔 generals） | 中 | 同上；用完就 release |

### 第 2 批：大廳與共用元件

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `ui/components/HallStageCrowd.ts` | 骨架自己記帳 | 高 | load spine，換人時 release |
| `ui/components/PremiumSheen.ts` | 材質與遮罩 addRef 後常駐 | 低 | pin |
| `ui/components/PremiumKit.ts` | json＋sprite，不記帳、模組層共用 | 中 | pin |
| `ui/coreux/UxPainter.ts` | 字型直載；大圖走 BigImageCache | 中 | 字型 pin；大圖 handle 用 defer |
| `ui/core/LobbyHallThemeNodeView.ts` | sprite 1 處，有模組快取 | 中 | 範圍或 pin |
| `ui/components/portrait/PortraitSoftMask.ts` | effect 1 處，模組層共用 | 低 | pin |
| `ui/components/GeneralListComposite.ts` | 圖示貼圖不 addRef | 中 | load texture＋defer |
| `ui/components/GeneralPortraitPanel.ts` | 貼圖不 addRef | 中 | 同上 |
| `ui/components/DomesticOutcomeView.ts` | sprite 不 addRef | 低 | load sprite |
| `ui/core/AcademyStagePanel.ts` | 換圖時 addRef／decRef 成對 | 低 | 換圖改用 lease |
| `ui/core/AcademyStageHost.ts` | audio 分包 1 處 | 低 | 與 AudioSystem 一起，pin |
| `ui/civilian/CivilianStreetLayer.ts` | 節點銷毀時歸還，成對 | 中 | 與第 3 批的 Q 版全身圖一起 |
| `ui/scenes/lobby/LobbySeasonPanels.ts` | audio 分包 1 處 | 低 | 與 AudioSystem 一起 |

### 第 3 批：生活圈（多頁共用同一批圖，要整批排）

先搬底座 `LifeUiKit`、`LifePageBase`、`ArtRefKeeper`，再搬各頁。

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `ui/life/cocos/LifeUiKit.ts` | `holdTexture`／`dropUnusedTexture` 被 5 個頁面使用 | 高 | 內部改用 hold；簽名不動可一次帶到各頁 |
| `ui/life/ArtRefKeeper.ts` | sprite 記帳，成對；城市地圖、節慶裝飾在用 | 中 | 改收 lease |
| `ui/life/cocos/LifePageBase.ts` | 頁面底座，成對 | 中 | 底座開範圍，子頁共用 |
| `ui/life/cocos/LifeProtoScene.ts` | 載 6 處、6000 多行，成對 | 高 | 最後搬；分街景、人物、台詞三段 |
| `ui/life/cocos/StreetQHeadProto.ts` | 載 2 處，成對 | 中 | 街景組一起 |
| `ui/life/cocos/LifeStreetCivilianLayer.ts` | 節點銷毀時歸還，成對 | 中 | 街景組一起 |
| `ui/life/cocos/LifeStreetLongArt.ts` | 成對 | 低 | 長圖用子範圍 |
| `shared/presentation/anim/cocos/WalkSheetView.ts` | 走路格圖成對；街景與場館人物在用 | 中 | 街景組一起 |
| `ui/life/cocos/LifeCityQHeadLayer.ts` | 成對 | 中 | 街景組一起 |
| `ui/life/cocos/LifeCityMapPanel.ts` | 走 ArtRefKeeper | 中 | 跟底座 |
| `ui/life/cocos/LifeFestivalDecor.ts` | sprite 走 ArtRefKeeper；貼圖型只持有自建的 frame，沒有持有貼圖 | 高 | 跟底座 |
| `ui/life/cocos/LifeMarketMapView.ts` | 成對 | 低 | 頁面範圍 |
| `ui/life/cocos/LifeMarriagePage.ts` | 載 3 處，holdTexture 與自記帳混用 | 中 | 頁面範圍 |
| `ui/life/cocos/LifeProfilePage.ts` | 載 3 處，都不 addRef | 高 | 頁面範圍，先於同路徑的頁 |
| `ui/life/cocos/LifeStoryHost.ts` | 貼圖不 addRef | 高 | 同上 |
| `ui/life/cocos/LifeSkillPlayView.ts` | 載 3 處，用 holdTexture | 中 | 跟底座 |
| `ui/life/cocos/LifeSkillPracticePanel.ts` | 成對 | 低 | 換圖改用 lease |
| `ui/life/cocos/LifeTalkPage.ts` | 成對 | 低 | 頁面範圍 |
| `ui/life/cocos/LifeVenueCardHost.ts` | 成對 | 低 | 換圖改用 lease |
| `ui/life/cocos/LifeVenueFigureLayer.ts` | 載 3 處，成對 | 中 | 場館組一起 |
| `ui/life/cocos/LifeVenueRosterRailView.ts` | 成對 | 低 | 場館組一起 |
| `ui/life/cocos/LifeLayerUi.ts` | 用 holdTexture | 低 | 跟底座 |
| `ui/life/cocos/LifeChildBornPage.ts` | 用 holdTexture | 低 | 跟底座 |
| `ui/life/cocos/LifeFindPage.ts` | sprite 不 addRef | 中 | 頁面範圍 |
| `ui/life/cocos/LifeDailyActIcons.ts` | sprite 不 addRef | 低 | 由呼叫頁傳入範圍 |
| `core/dialogue/LifeSkillLineLoader.ts` | json 成對 | 低 | load json |

### 第 4 批：戰場（由戰場組排，重測成本高）

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `battle/shared/VfxAssetRefTracker.ts` | 歸還時 `decRef(false)`，只減數不釋放 | 高 | BoardRenderer 一起改 hold；行為會從「不放」變成「真的放」 |
| `battle/views/BoardRenderer.ts` | 載 7 處，貼圖走 VfxAssetRefTracker，備援貼圖自建 | 高 | 盤面範圍；自建貼圖用 defer |
| `battle/views/SpineGeneralOverlay.ts` | 載 3 處；骨架預載成對 | 高 | 與下一檔一起，戰場範圍 |
| `battle/views/SpineSharedAtlas.ts` | 骨架載 3 處，本身不記帳 | 高 | 同上；合併圖集是自建的，不屬於這裡 |
| `battle/views/effects/BuffGainEffectPool.ts` | 載 8 處，不歸還，自有節點池 | 高 | 特效範圍＋spawn／recycle |
| `battle/views/BattleShaderWarmup.ts` | effect 1 處 | 低 | 與上一檔一起，pin |
| `battle/views/SceneBackground.ts` | ImageAsset 不歸還；自建 Texture2D 有銷毀 | 中 | load image，換背景時 release |
| `battle/views/ArrowShotView.ts` | ImageAsset 不歸還 | 低 | 戰場範圍 |
| `battle/views/SlashShotView.ts` | ImageAsset 不歸還 | 低 | 戰場範圍 |
| `battle/views/BattleSceneLoader.ts` | 分包整目錄音效；舊接口 16 處 | 高 | loadDir；最後搬 |
| `battle/views/UnitRenderer.ts` | json 3 處，4000 多行 | 中 | 只換 json，不動其他 |
| `battle/views/AttackVfxPlayer.ts` | json 2 處（含大檔 generals） | 低 | 用完 release |
| `battle/views/BattleSceneSetup.ts` | json 1 處 | 低 | pin 或範圍 |
| `battle/views/MoveDustEmitter.ts` | json 1 處；另見上方疑點 | 低 | 同上 |
| `battle/views/TileBuffStepFx.ts` | json 1 處 | 低 | 同上 |
| `battle/views/TileBuffVfx.ts` | json 1 處 | 低 | 同上 |
| `battle/views/WeatherFxLayer.ts` | json 1 處；另見上方疑點 | 低 | 同上 |
| `ui/components/BattleButtonStyle.ts` | json 1 處 | 低 | 同上 |
| `ui/components/BattleHUDComposite.ts` | json 2 處 | 低 | 與下一檔同一份設定 |
| `ui/components/BattleSupportRowComposite.ts` | json 1 處 | 低 | 同上 |
| `ui/core/BattleTouchEnlargeApplier.ts` | json 1 處 | 低 | 同上 |
| `ui/components/DeployPanel.ts` | sprite 圖示不 addRef | 中 | 面板範圍 |

### 第 5 批：大場景與系統層（最後）

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `core/systems/AudioSystem.ts` | audio 分包 2 處，交給系統常駐 | 中 | pin；帶 AcademyStageHost、LobbySeasonPanels |
| `core/systems/I18nSystem.ts` | 語系字型成對；json 2 處 | 高 | 每個語系一個子範圍；全遊戲共用，單獨一次搬 |
| `core/systems/MaterialSystem.ts` | 材質 addRef 4 處、集中 decRef | 高 | 自建材質不屬於載入資源，只搬載入那兩處 |
| `core/bigimage/BigImageLoaderCc.ts` | 自有快取與預算，成對 | 中 | 不併；預算數字與正式版一起訂 |
| `core/storage/DataCatalog.ts` | json 1 處 | 低 | 常駐資料用 pin |
| `core/storage/DataPageLoader.ts` | json 1 處 | 低 | 用完 release |
| `ui/core/GeneralArt.ts` | 經 ResourceManager 借、releaseAsset 還 | 高 | 介面不改；多頁共用，內部最後才換 |
| `ui/core/UISpecLoader.ts` | 舊接口 15 處；換膚時 releaseAsset | 高 | 全 UI 共用，單獨一次搬 |
| `ui/scenes/LoadingScene.ts` | 載 4 處；底圖成對 | 中 | 場景範圍 |
| `ui/scenes/LobbyScene.ts` | json 9 處；舊接口 23 處，11000 多行 | 高 | 先只換 json；圖等檔案解凍 |
| `ui/outing/OutingFlow.ts` | json 1 處 | 低 | 用完 release |

### 不急：開發工具與預覽

不進正式流程，有空再搬，全部低風險。

| 檔案 | 現況 | 風險 | 搬法 |
|---|---|---|---|
| `shared/presentation/anim/cocos/QAnimDemo.ts` | json 2 處 | 低 | 範圍 |
| `shared/presentation/face/cocos/QFacePreview.ts` | json 2 處 | 低 | 範圍 |
| `shared/presentation/symbol/QSymbolPreview.ts` | json 1 處 | 低 | 範圍 |
| `tools/VfxComposerTool.ts` | vfx_core 分包 2 處 | 低 | 範圍 |
| `ui/dev/DevToolOverlay.ts` | json 1 處 | 低 | 範圍 |
| `ui/life/cocos/LifeDevOpen.ts` | json 1 處 | 低 | 範圍 |
| `ui/panels/GeneralDataDebugPanel.ts` | json 1 處 | 低 | 範圍 |

## 只走 ResourceManager 舊接口的 64 檔

這些不算繞過，守門也不擋。跟著同畫面的主檔一起換即可，不用另排。要先注意的是圖：`loadSpriteFrame` 每借一次要還一次，下列檔案載圖，搬之前要確認有還。

載圖（28 檔）：`battle/views/GeneralPortraitStandee.ts`、`battle/views/UltCutinDirector.ts`、`battle/views/UnitChibiPlaceholder.ts`、`ui/components/BattleHUD.ts`、`ui/components/EliteTroopCodexComposite.ts`、`ui/components/GeneralPortraitComposite.ts`、`ui/components/GeneralRingAvatar.ts`、`ui/components/SkillExplainCard.ts`、`ui/components/TallyDetailPortraitPage.ts`、`ui/components/TallyOverviewPortraitView.ts`、`ui/components/TigerTallyComposite.ts`、`ui/components/TigerTallyDetailComposite.ts`、`ui/components/character-ds3/Ds3NodeLookup.ts`、`ui/components/character-ds3/GeneralDetailChromePresenter.ts`、`ui/components/general-detail/GeneralDetailOverviewChild.ts`、`ui/core/BattleArtController.ts`、`ui/core/ChildGrowthPopupArt.ts`、`ui/core/GeneralAvatarLoader.ts`、`ui/core/LobbyMaterialSkin.ts`、`ui/core/PremiumSortieSkin.ts`、`ui/core/RewardScreen.ts`、`ui/core/UIBloodlineMirrorArt.ts`、`ui/core/UIPreviewBuilder.ts`、`ui/core/UISkinResolver.ts`、`ui/coreux/AcademyMobileLessonScene.ts`、`ui/mission/MissionScreenBase.ts`、`ui/outing/OutingPanel.ts`、`ui/shared/TroopTypeBadge.ts`

只載 json／prefab／字型（36 檔）：`battle/controllers/BattleController.ts`、`battle/shared/BattleAudio.ts`、`battle/shared/BattleEventSfx.ts`、`battle/shared/TroopAttackRuntime.ts`、`battle/shared/UltSfx.ts`、`battle/views/BattleFeatsDirector.ts`、`battle/views/BattleUIBridge.ts`、`battle/views/ComboDeployHintView.ts`、`battle/views/EnemyIntentView.ts`、`battle/views/KillSpFlyIn.ts`、`core/managers/ServiceLoader.ts`、`core/managers/UIManager.ts`、`ui/components/BattleScenePanel.ts`、`ui/components/BattleSettingsComposite.ts`、`ui/components/GeneralNameTag.ts`、`ui/components/LobbyMissionDetailDialogComposite.ts`、`ui/components/general-detail/SkillDefinitionCache.ts`、`ui/core/AvatarTalkBubble.ts`、`ui/core/GachaFlowCoordinator.ts`、`ui/core/GachaLines.ts`、`ui/core/HallPairTalkRunner.ts`、`ui/core/InstructorGachaController.ts`、`ui/core/OrientationRegionLoader.ts`、`ui/core/TreasuryStatusController.ts`、`ui/core/UIContentBinder.ts`、`ui/core/UIScreenRuntimeStateRegistry.ts`、`ui/core/UITemplateResolver.ts`、`ui/coreux/AcademyFormationPage.ts`、`ui/fun/FunLobbyDirector.ts`、`ui/fun/FunToddlerBarkView.ts`、`ui/life/cocos/LifeStreetEntry.ts`、`ui/life/cocos/LifeTreasuryBar.ts`、`ui/scenes/QaBattleEntryRunner.ts`、`ui/scenes/lobby/LobbyBagPanels.ts`、`ui/scenes/lobby/LobbySortieSetup.ts`、`ui/scenes/lobby/LobbyWishOfferPanels.ts`
