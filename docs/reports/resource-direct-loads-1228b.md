# 沒經過資源管理器的直接載入（依畫面）

併入資源管理器報告（resource-budget-1228b）：以下載入**不經過資源管理器**，所以不在分類上限與畫面用量統計裡。
行號對應 cloud/stack-1228-b 加上 hall-hide-on-subpage-1228b.patch。共 122 行（先前說的約 136 行含資源管理器自己的檔與註解，這次扣掉）。
小計＝各檔案代表值加總（取該項上限，同一批圖只算一次）；「／張」類的小頭像與估不到者不計，所以是量級參考，不是實測峰值。

## 更正（12/27 晚）：下列檔案沒有被場景或執行中的程式引用，表中估的 MB 實際不會發生
- `ui/components/DeployPanel.ts`（兵種圖約 20MB；戰鬥實際用 DeployComposite）
- `ui/components/GeneralPortraitPanel.ts`（立繪約 6MB）
- `ui/life/cocos/LifeChildBornPage.ts`、`ui/life/cocos/LifeStreetCivilianLayer.ts`
- `ui/panels/GeneralDataDebugPanel.ts`、`shared/presentation/` 下的三個預覽元件（開發用）

判斷方式：從場景掛著的腳本沿 import 走，沒走到的列在這裡（靜態判斷，沒實跑）。

## 大廳（13 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/components/HallStageCrowd.ts:412 | 大廳 Q 版武將 Spine 骨架（每位一份） | 估不到（resources 下無 spine 圖檔） | 有（decRef，拆節點／clear） |
| ui/components/DomesticOutcomeView.ts:163 | 內政結果插圖 ui/domestic 1024×576（5 張） | 2.25／張，全看過 11.2 | 無 |
| ui/world/SeasonCycleMount.ts:98 | 季循環資料 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:3487 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:3501 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6327 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6341 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6361 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6405 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6423 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:6449 | 限定池／支援卡／官職／名士／領地／lobby-hub 等 json | <0.1 | 無 |
| ui/scenes/LobbyScene.ts:12408 | 轉蛋配色變體 json | <0.1 | 無 |
| ui/core/LobbyHallThemeNodeView.ts:24 | 大廳主題節點 SpriteFrame（實際路徑由呼叫端給） | 估不到 | 無（本函式；底圖另走 BigImageCache） |

**小計：約 11.2 MB，其中沒釋放約 11.2 MB**

## 戰鬥（29 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/components/BattleButtonStyle.ts:79 | 戰鬥按鈕主題 json | <0.1 | 無 |
| ui/components/BattleHUDComposite.ts:803 | 支援列／環境 chip 設定 json | <0.1 | 無 |
| ui/components/BattleHUDComposite.ts:822 | 支援列／環境 chip 設定 json | <0.1 | 無 |
| ui/components/BattleSupportRowComposite.ts:163 | 支援列設定 json | <0.1 | 無 |
| ui/components/DeployPanel.ts:467 | 兵種圖 icons/*（cavalry/infantry/archer… 約 1456×720） | 4.0／張，五種 20.1 | 無 |
| ui/core/BattleTouchEnlargeApplier.ts:65 | 觸控放大設定 json | <0.1 | 無 |
| battle/views/effects/BuffGainEffectPool.ts:696 | Buff 特效 prefab | 估不到 | 無 |
| battle/views/effects/BuffGainEffectPool.ts:801 | 粒子設定 json／quad effect | <0.1 | 無 |
| battle/views/effects/BuffGainEffectPool.ts:830 | 粒子設定 json／quad effect | <0.1 | 無 |
| battle/views/SpineSharedAtlas.ts:45 | 戰鬥單位 Spine 骨架（共用 atlas） | 估不到 | 本處無；SpineGeneralOverlay 預載有 decRef（行 656） |
| battle/views/SpineSharedAtlas.ts:46 | 戰鬥單位 Spine 骨架（共用 atlas） | 估不到 | 本處無；SpineGeneralOverlay 預載有 decRef（行 656） |
| battle/views/SpineSharedAtlas.ts:49 | 戰鬥單位 Spine 骨架（共用 atlas） | 估不到 | 本處無；SpineGeneralOverlay 預載有 decRef（行 656） |
| battle/views/BattleShaderWarmup.ts:136 | buff effect | <0.1 | 無 |
| battle/views/UnitRenderer.ts:2562 | 單挑場／騎術／坐騎表 json | <0.1 | 無 |
| battle/views/UnitRenderer.ts:3558 | 單挑場／騎術／坐騎表 json | <0.1 | 無 |
| battle/views/UnitRenderer.ts:3574 | 單挑場／騎術／坐騎表 json | <0.1 | 無 |
| battle/views/WeatherFxLayer.ts:247 | 天氣設定 json | <0.1 | 無 |
| battle/views/TileBuffStepFx.ts:53 | json | <0.1 | 無 |
| battle/views/BattleSceneSetup.ts:135 | 棋盤視角 json | <0.1 | 無 |
| battle/views/TileBuffVfx.ts:59 | json | <0.1 | 無 |
| battle/views/SpineGeneralOverlay.ts:140 | 受擊回饋／單位池 json | <0.1 | 無 |
| battle/views/SpineGeneralOverlay.ts:152 | 閃白 effect | <0.1 | 無 |
| battle/views/SpineGeneralOverlay.ts:184 | 受擊回饋／單位池 json | <0.1 | 無 |
| battle/views/AttackVfxPlayer.ts:122 | attack-vfx／generals json（文字） | <0.1 | 無 |
| battle/views/AttackVfxPlayer.ts:155 | attack-vfx／generals json（文字） | <0.1 | 無 |
| battle/views/BoardRenderer.ts:220 | 棋盤 shader | <0.1 | 有（vfxRefs） |
| battle/views/BoardRenderer.ts:751 | 棋盤貼圖（含 textures/bg_water 2752×1536） | bg_water 16.1 | 有（vfxRefs，onDestroy decRef） |
| battle/views/BoardRenderer.ts:756 | 同上的 ImageAsset 備援 | 同上（備援才用） | 無（此分支自建 Texture2D，未追蹤） |
| battle/views/MoveDustEmitter.ts:27 | 揚塵 json | <0.1 | 無 |

**小計：約 36.2 MB，其中沒釋放約 20.1 MB**

## 大街／人生場景（32 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| shared/presentation/anim/cocos/WalkSheetView.ts:40 | 走路格圖 life/walk（guan_yu 3.7、zhuge 2.3） | 6.0（兩張） | 有（releaseWalkSheetTextures，離開大街） |
| ui/civilian/CivilianStreetLayer.ts:167 | 路人頭像 256² | 0.25／張 | 有（節點銷毀 decRef） |
| ui/life/cocos/LifeTalkPage.ts:131 | 對話立繪（npc 256² 或武將圖） | 0.25～6.0 | 有（addRef/decRef） |
| ui/life/cocos/LifeStreetCivilianLayer.ts:172 | 市民 Q 頭 256～512² | 0.25～1.0／張 | 有（節點銷毀 decRef） |
| ui/life/cocos/LifeLayerUi.ts:99 | Q 版／頭像圖 | 0.25～1.0／張 | 有（holdTexture） |
| ui/life/cocos/LifeDailyActIcons.ts:19 | 行動小圖示 SpriteFrame | 估 0.25／張 | 無 |
| ui/life/cocos/LifeChildBornPage.ts:140 | 生子頁插圖／立繪 | 估不到（路徑由呼叫端給） | 有（holdTexture） |
| ui/life/cocos/LifeVenueFigureLayer.ts:166 | 場所全身 Q 圖（chibi 平均 0.5、最大 0.9） | 0.5～0.9／張 | 有（decRef） |
| ui/life/cocos/LifeVenueFigureLayer.ts:199 | 座位頭像 | 0.25～1.0／張 | 有（decRef） |
| ui/life/cocos/LifeVenueFigureLayer.ts:417 | 雙人互動小圖 | 估 0.25～1.0 | 有（decRef） |
| ui/life/cocos/LifeProtoScene.ts:1429 | 練習熱區圖示 SpriteFrame | 估 0.25／張 | 無 |
| ui/life/cocos/LifeProtoScene.ts:2264 | 武將台詞 json | <0.1 | 無 |
| ui/life/cocos/LifeProtoScene.ts:3371 | 街上武將全身／大頭圖（chibi 0.5、qhead 1.0） | 0.5～1.0／張 | 有（decRef，離開大街） |
| ui/life/cocos/LifeProtoScene.ts:3722 | 武將台詞 json | <0.1 | 無 |
| ui/life/cocos/LifeProtoScene.ts:3730 | 武將台詞 json | <0.1 | 無 |
| ui/life/cocos/LifeProtoScene.ts:6957 | 場景底圖 life/scenes（直式大街 8.6、其他約 3.5、婚堂 7.9） | 3.5～8.6 | 有（addRef/decRef） |
| ui/life/cocos/StreetQHeadProto.ts:363 | 大街左右底圖 mkt_L1_*_seamfix 2048×1536 ×2 | 24.0 | 有（onDestroy decRef） |
| ui/life/cocos/StreetQHeadProto.ts:376 | Q 頭 512² | 1.0／張 | 有（decRef） |
| ui/life/cocos/LifeCityQHeadLayer.ts:295 | 城市地圖 Q 頭 | 0.25～1.0／張 | 有（decRef） |
| ui/life/cocos/LifeFindPage.ts:319 | 尋人頁 city_map_p/l（810×1500／1600×800） | 4.6～4.9 | 無 |
| ui/life/cocos/LifeVenueRosterRailView.ts:201 | 名冊列頭像 | 0.25～1.0／張 | 有（decRef） |
| ui/life/cocos/LifeProfilePage.ts:316 | 人物全身圖（chibi 至立繪） | 0.5～6.0 | 無 |
| ui/life/cocos/LifeProfilePage.ts:336 | 人物頁場景圖 life/scenes | 3.5～8.6 | 無 |
| ui/life/cocos/LifeProfilePage.ts:532 | 剪影頭像 | 0.25～1.0 | 無 |
| ui/life/cocos/LifeMarriagePage.ts:111 | 婚禮背景 wedding_hall 1920×1080 | 7.9 | 有（holdTexture） |
| ui/life/cocos/LifeMarriagePage.ts:130 | 新人立繪 | 0.5～6.0 | 有（decRef） |
| ui/life/cocos/LifeMarriagePage.ts:159 | 賓客 Q 頭 256² | 0.25／張 | 有（holdTexture） |
| ui/life/cocos/LifeVenueCardHost.ts:280 | 場所卡頭像 | 0.25～1.0 | 有（decRef；只記最後一張 this.texture，多張時前面的疑似漏放） |
| ui/life/cocos/LifeStoryHost.ts:718 | 劇情人物圖 | 0.25～1.0／張 | 無 |
| ui/life/cocos/LifeStreetLongArt.ts:128 | 長街 mkt_L1_left/right_seamfix 2048×1536 ×2 | 24.0 | 有（dispose decRef） |
| ui/life/cocos/LifeCityMapPanel.ts:652 | 城市地圖 paper + city_map_p/l | 約 5～10 | 有（ArtRefKeeper releaseAll／discard） |
| ui/life/cocos/LifePageBase.ts:117 | 人生分頁共用頭像 | 0.25～1.0／張 | 有（decRef，頁面銷毀） |

**小計：約 92.5 MB，其中沒釋放約 22.0 MB**

## 世界地圖（7 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/world/WorldMapPanel.ts:630 | han13-labels json | <0.1 | 無 |
| ui/world/WorldMapPanel.ts:1465 | 季賽演出皮膚 Texture2D（general-detail-sapphire 小圖等） | 估 <1（每張 0.1；逐一見 SeasonParadeEventShow） | 無（_showFrames 快取） |
| ui/world/WorldMapEntry.ts:311 | 城主／勢力／geo／frontier json | <0.1 | 無 |
| ui/world/WorldMapEntry.ts:322 | 城主／勢力／geo／frontier json | <0.1 | 無 |
| ui/world/WorldMapEntry.ts:338 | 城主／勢力／geo／frontier json | <0.1 | 無 |
| ui/world/WorldMapEntry.ts:348 | 城主／勢力／geo／frontier json | <0.1 | 無 |
| ui/world/anim/WorldMapQFaces.ts:96 | sprites/generals/qhead 512² ImageAsset | 1.0／張（27 張上限 12.8） | 有（_releaseImage decRef） |

**小計：約 13.3 MB，其中沒釋放約 0.5 MB**

## 學府／技藝／節慶（8 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/outing/OutingFlow.ts:74 | 遠遊資料 json | <0.1 | 無 |
| ui/life/cocos/LifeSkillPracticePanel.ts:560 | 技能插圖 512² | 1.0 | 有（decRef／dropUnused） |
| ui/life/cocos/LifeFestivalDecor.ts:61 | 節慶裝飾 life/festival-stage（整組 9.2） | 最多約 9.2 | 有（keeper.releaseAll） |
| ui/life/cocos/LifeFestivalDecor.ts:64 | 節慶裝飾 life/festival-stage（整組 9.2） | 最多約 9.2 | 有（keeper.releaseAll） |
| ui/life/cocos/LifeSkillPlayView.ts:211 | 技藝小遊戲零件／主物件／背景（skill-art/play 256²） | 0.25／張 | 有（holdTexture／dropUnused） |
| ui/life/cocos/LifeSkillPlayView.ts:281 | 技藝小遊戲零件／主物件／背景（skill-art/play 256²） | 0.25／張 | 有（holdTexture／dropUnused） |
| ui/life/cocos/LifeSkillPlayView.ts:303 | 技藝小遊戲零件／主物件／背景（skill-art/play 256²） | 0.25／張 | 有（holdTexture／dropUnused） |
| core/dialogue/LifeSkillLineLoader.ts:14 | 技能台詞 json | <0.1 | 有（decRef） |

**小計：約 9.2 MB，其中沒釋放約 0.0 MB**

## 武將詳情／整備（4 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/components/GeneralPortraitPanel.ts:112 | 武將立繪 Texture2D（退回路徑；sprites/generals 平均 4.1、最大 6.0） | 4.1～6.0／張 | 無 |
| ui/general-detail/GearPageDs3Skin.ts:27 | 整備頁皮膚（sapphire bg 5.6 + premium 小圖） | 約 6 | 無（addRef 後 frames Map 常駐） |
| ui/general-detail/GeneralDetailScreen.ts:113 | 技能彈窗插圖 life/skill-art/popups 512² | 1.0／張 | 有（clear() decRef） |
| ui/general-detail/GeneralDetailScreen.ts:932 | 詳情頁整套皮膚 ui/general-detail-sapphire（資料夾合計 11.2） | 約 11（上限） | 無（addRef 後未 decRef） |

**小計：約 24.2 MB，其中沒釋放約 23.2 MB**

## 啟動／共用（19 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| ui/components/PremiumKit.ts:42 | premium-kit skin json | <0.1 | 無 |
| ui/components/PremiumKit.ts:64 | 圖示／atlas SpriteFrame（porcelain_atlas 2.0、ui/premium 合計 0.9） | 約 2.9 | 無（靜態 Map 常駐） |
| ui/components/portrait/PortraitSoftMask.ts:42 | portrait-soft-mask effect | <0.1 | 無 |
| ui/components/PremiumSheen.ts:47 | 流光材質 | <0.1 | 無（addRef 常駐） |
| ui/components/PremiumSheen.ts:54 | ui/premium/rim_main | 0.05 | 無（addRef 常駐） |
| ui/coreux/UxPainter.ts:299 | 字型 TTF（notosans_tc 檔案 1.1MB×2） | 估不到（非圖檔） | 無 |
| ui/scenes/LoadingScene.ts:239 | token／runtime-version json | <0.1 | 無 |
| ui/scenes/LoadingScene.ts:249 | token／runtime-version json | <0.1 | 無 |
| ui/scenes/LoadingScene.ts:599 | 載入背景 textures/bg_normal_* 1376×768（603 為備援） | 4.0 | 有（decRef，切場景前；行 1914） |
| ui/scenes/LoadingScene.ts:603 | 載入背景 textures/bg_normal_* 1376×768（603 為備援） | 4.0 | 有（decRef，切場景前；行 1914） |
| core/systems/I18nSystem.ts:254 | 語系 json（loadDir parts＋單檔） | <0.1 | 無 |
| core/systems/I18nSystem.ts:267 | 語系 json（loadDir parts＋單檔） | <0.1 | 無 |
| core/systems/I18nSystem.ts:276 | 語系字型 | 估不到（非圖檔） | 有（decRef，換語系） |
| core/systems/MaterialSystem.ts:215 | effect／material | <0.1 | 有（decRef） |
| core/systems/MaterialSystem.ts:237 | effect／material | <0.1 | 有（decRef） |
| core/storage/DataPageLoader.ts:163 | 資料表 json | <0.1 | 無 |
| core/storage/DataCatalog.ts:175 | 資料表 json | <0.1 | 無 |
| core/bigimage/BigImageLoaderCc.ts:19 | 大圖快取（大廳底圖 ui_bg 1920×1480＝10.8、直式 7.9；立繪等） | 7.9～10.8／張 | 有（decRef，淘汰時） |
| core/bigimage/BigImageLoaderCc.ts:22 | 大圖快取（大廳底圖 ui_bg 1920×1480＝10.8、直式 7.9；立繪等） | 7.9～10.8／張 | 有（decRef，淘汰時） |

**小計：約 17.8 MB，其中沒釋放約 2.9 MB**

## 預覽／開發工具（10 行）

| 檔案:行 | 載什麼 | 估 MB | 釋放 |
|---|---|---|---|
| shared/presentation/face/cocos/QFacePreview.ts:53 | data/q-face-* json | <0.1 | 無 |
| shared/presentation/face/cocos/QFacePreview.ts:54 | data/q-face-* json | <0.1 | 無 |
| shared/presentation/symbol/QSymbolPreview.ts:32 | data/q-symbol-groups json | <0.1 | 無 |
| shared/presentation/anim/cocos/QAnimDemo.ts:43 | data/q-motion-clips、q-anim-budget json | <0.1 | 無 |
| shared/presentation/anim/cocos/QAnimDemo.ts:44 | data/q-motion-clips、q-anim-budget json | <0.1 | 無 |
| ui/world/SeasonShowEntry.ts:40 | world-geo / season-show-tuning json（示範入口） | <0.1 | 無 |
| ui/world/SeasonShowEntry.ts:48 | world-geo / season-show-tuning json（示範入口） | <0.1 | 無 |
| ui/dev/DevToolOverlay.ts:175 | 測試面板設定 json | <0.1 | 無 |
| ui/panels/GeneralDataDebugPanel.ts:196 | data/master/generals-base json | <0.1 | 無 |
| ui/life/cocos/LifeDevOpen.ts:74 | data/generals-index json | <0.1 | 無 |

**小計：約 0.0 MB，其中沒釋放約 0.0 MB**

## 估計最大且沒釋放的前 10 項

| # | 檔案:行 | 載什麼 | 估 MB（上限） |
|---|---|---|---|
| 1 | ui/components/DeployPanel.ts:467 | 兵種圖 icons/*（cavalry/infantry/archer… 約 1456×720） | 20.1 |
| 2 | ui/components/DomesticOutcomeView.ts:163 | 內政結果插圖 ui/domestic 1024×576（5 張） | 11.2 |
| 3 | ui/general-detail/GeneralDetailScreen.ts:932 | 詳情頁整套皮膚 ui/general-detail-sapphire（資料夾合計 11.2） | 11.2 |
| 4 | ui/life/cocos/LifeProfilePage.ts:336 | 人物頁場景圖 life/scenes | 8.6 |
| 5 | ui/components/GeneralPortraitPanel.ts:112 | 武將立繪 Texture2D（退回路徑；sprites/generals 平均 4.1、最大 6.0） | 6 |
| 6 | ui/general-detail/GearPageDs3Skin.ts:27 | 整備頁皮膚（sapphire bg 5.6 + premium 小圖） | 6 |
| 7 | ui/life/cocos/LifeProfilePage.ts:316 | 人物全身圖（chibi 至立繪） | 6 |
| 8 | ui/life/cocos/LifeFindPage.ts:319 | 尋人頁 city_map_p/l（810×1500／1600×800） | 4.9 |
| 9 | ui/components/PremiumKit.ts:64 | 圖示／atlas SpriteFrame（porcelain_atlas 2.0、ui/premium 合計 0.9） | 2.9 |
| 10 | ui/life/cocos/LifeProfilePage.ts:532 | 剪影頭像 | 1 |
