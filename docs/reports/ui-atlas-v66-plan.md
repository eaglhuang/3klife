# UI 圖集 v66 盤點方案（工具產出）

由 `node tools_node/ui-atlas-plan.js --md docs/reports/ui-atlas-v66-plan.md` 產生。數字皆來自工具輸出。

## 一、三頁現況（大廳／大街／武將列表＋詳情）

| 頁 | TS 檔 | 納入散圖 | 合計像素 | RGBA8 估算 MB | ASTC6x6 估算 MB | 排除張 | 動態路徑 | 交錯檔 | 交錯切換次數（靜態） |
|---|---|---|---|---|---|---|---|---|---|
| 大廳 | 55 | 10 | 633088 | 2.42 | 0.27 | 2 | 0 | 3 | 10 |
| 大街 | 248 | 56 | 7543568 | 28.78 | 3.2 | 8 | 16 | 28 | 92 |
| 武將列表 | 4 | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 10 |
| 武將詳情 | 32 | 79 | 5846398 | 22.3 | 2.48 | 4 | 0 | 7 | 24 |

## 二、分組方案（同組＝同時出現，同張圖集）

| 組（出現的頁） | 圖數 | 落在圖集編號 |
|---|---|---|
| gen_detail | 72 | 1, 2 |
| gen_detail+lobby | 7 | 1 |
| lobby | 3 | 2 |
| street | 56 | 2, 3, 4, 5 |

## 三、圖集使用率（2048×2048，ASTC 6x6 每張約 1.78 MB）

| 圖集 | 圖數 | 像素使用率 % | 含哪些組 |
|---|---|---|---|
| #1 | 32 | 82.5 | gen_detail+lobby、gen_detail |
| #2 | 57 | 74.3 | gen_detail、lobby、street |
| #3 | 19 | 74.6 | street |
| #4 | 19 | 71.9 | street |
| #5 | 11 | 21.9 | street |

共 5 張，合計 ASTC 估算 8.89 MB。

## 四、放不下／排除

放不下：0 張

排除：14 張
- assets/resources/life/mkt/mkt_L1_left_seamfix.png：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/city_map_l.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/city_map_p.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/home_nursery.png：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/mkt_street.png：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/mkt_street_p.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/wedding_hall_landscape.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/life/scenes/wedding_hall_portrait.jpg：頭像／立繪（硬規則，不進圖集）
- assets/resources/sprites/generals/zhang_fei_portrait.png：頭像／立繪（硬規則，不進圖集）
- assets/resources/sprites/lobby/bg_shop.png：大背景（硬規則，不進圖集）
- assets/resources/sprites/ui_avatars/unknown_avatar_f.png：頭像／立繪（硬規則，不進圖集）
- assets/resources/sprites/ui_families/common/parchment/bg.png：大背景（硬規則，不進圖集）
- assets/resources/sprites/ui_families/general_detail/generated/general_detail_bg_v10_martial.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）
- assets/resources/sprites/ui_families/general_detail/generated/general_detail_bg_v5_civil.jpg：大圖（任一邊 >1024，視為大背景／立繪，不進圖集）

## 五、打斷合批點（靜態估計）

### 大廳（交錯檔 3）
- assets/scripts/ui/core/LobbyHallScreenBinder.ts：B 12 行／S 6 行，切換 4 次
- assets/scripts/ui/core/LobbyMaterialSkin.ts：B 4 行／S 5 行，切換 3 次
- assets/scripts/ui/core/LobbyPortraitHud.ts：B 8 行／S 6 行，切換 3 次

### 大街（交錯檔 28）
- assets/scripts/ui/life/cocos/BondCeremonyView.ts：B 11 行／S 4 行，切換 2 次
- assets/scripts/ui/life/cocos/BuildingSignsPanel.ts：B 3 行／S 1 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeChildBornPage.ts：B 2 行／S 3 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeCityMapPanel.ts：B 11 行／S 8 行，切換 4 次
- assets/scripts/ui/life/cocos/LifeCityQHeadLayer.ts：B 21 行／S 8 行，切換 6 次
- assets/scripts/ui/life/cocos/LifeDailyActIcons.ts：B 3 行／S 4 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeDuo100Player.ts：B 1 行／S 3 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeFindPage.ts：B 2 行／S 4 行，切換 2 次
- assets/scripts/ui/life/cocos/LifeLayerUi.ts：B 16 行／S 4 行，切換 2 次
- assets/scripts/ui/life/cocos/LifeMarketMapView.ts：B 10 行／S 7 行，切換 5 次
- assets/scripts/ui/life/cocos/LifeMarriagePage.ts：B 5 行／S 12 行，切換 2 次
- assets/scripts/ui/life/cocos/LifePageBase.ts：B 6 行／S 4 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeProfilePage.ts：B 15 行／S 13 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeProtoScene.ts：B 32 行／S 10 行，切換 11 次
- assets/scripts/ui/life/cocos/LifeSkillPlayView.ts：B 15 行／S 15 行，切換 5 次
- assets/scripts/ui/life/cocos/LifeSkillPracticePanel.ts：B 50 行／S 7 行，切換 4 次
- assets/scripts/ui/life/cocos/LifeStoryHost.ts：B 28 行／S 10 行，切換 6 次
- assets/scripts/ui/life/cocos/LifeStreetBigHead.ts：B 6 行／S 1 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeStreetCivilianLayer.ts：B 9 行／S 1 行，切換 2 次
- assets/scripts/ui/life/cocos/LifeStreetEntry.ts：B 1 行／S 4 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeStreetLongArt.ts：B 5 行／S 6 行，切換 5 次
- assets/scripts/ui/life/cocos/LifeTalkPage.ts：B 3 行／S 4 行，切換 2 次
- assets/scripts/ui/life/cocos/LifeUiKit.ts：B 9 行／S 9 行，切換 3 次
- assets/scripts/ui/life/cocos/LifeVenueCardHost.ts：B 5 行／S 5 行，切換 1 次
- assets/scripts/ui/life/cocos/LifeVenueFigureLayer.ts：B 36 行／S 10 行，切換 7 次
- assets/scripts/ui/life/cocos/LifeVenueRosterRailView.ts：B 3 行／S 6 行，切換 3 次
- assets/scripts/ui/life/cocos/StreetDogView.ts：B 1 行／S 5 行，切換 2 次
- assets/scripts/ui/life/cocos/StreetQHeadProto.ts：B 22 行／S 12 行，切換 10 次

### 武將列表（交錯檔 2）
- assets/scripts/ui/components/GeneralArtView.ts：B 10 行／S 10 行，切換 7 次
- assets/scripts/ui/components/GeneralListComposite.ts：B 44 行／S 10 行，切換 3 次

### 武將詳情（交錯檔 7）
- assets/scripts/ui/components/GeneralArtView.ts：B 10 行／S 10 行，切換 7 次
- assets/scripts/ui/components/character-ds3/GeneralDetailChromePresenter.ts：B 3 行／S 19 行，切換 3 次
- assets/scripts/ui/components/general-detail/GeneralDetailBasicsChild.ts：B 24 行／S 1 行，切換 1 次
- assets/scripts/ui/components/general-detail/GeneralDetailOverviewVisuals.ts：B 2 行／S 12 行，切換 2 次
- assets/scripts/ui/components/general-detail/GeneralDetailStatsChild.ts：B 19 行／S 1 行，切換 2 次
- assets/scripts/ui/general-detail/GearPageDs3Skin.ts：B 2 行／S 17 行，切換 3 次
- assets/scripts/ui/general-detail/GeneralDetailScreen.ts：B 23 行／S 30 行，切換 6 次

## 六、動態路徑（無法靜態解析，未計入）

- [大街] assets/scripts/ui/life/LifeActorHead.ts：`sprites/generals/qhead/${file}_qhead/texture`
- [大街] assets/scripts/ui/life/LifeActorHead.ts：`sprites/generals/avatars/${file}_avatar/texture`
- [大街] assets/scripts/ui/life/LifeActorHead.ts：`sprites/generals/chibi/${file}_chibi/texture`
- [大街] assets/scripts/ui/life/LifeShiftView.ts：`life/skill-art/${skillId}`
- [大街] assets/scripts/ui/life/StreetResidents.ts：`life/street/npc_qheads/${OWN_QHEAD_BY_ID[id]}/texture`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`life/scenes/${venueId}`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`life/scenes/${venueId}`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`sprites/generals/${file}_portrait/texture`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`sprites/generals/avatars/${file}_avatar/texture`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`life/wedding/guest_qheads/${n}/texture`
- [大街] assets/scripts/ui/life/cocos/LifeProtoScene.ts：`life/scenes/${venueId}`
- [大街] assets/scripts/ui/life/cocos/LifeStoryHost.ts：`life/street/${LORD_ART[lord]}`
- [大街] assets/scripts/ui/life/cocos/LifeStreetCivilianLayer.ts：`sprites/generals/qhead/${id}_qhead/texture`
- [大街] assets/scripts/ui/life/cocos/LifeStreetEncounter.ts：`life/street/encounter_npcs/${NPC_SPRITES.get(def.id)}/texture`
- [大街] assets/scripts/ui/life/cocos/LifeWeekEntry.ts：`data/life-weeks/${id}`
- [大街] assets/scripts/ui/life/cocos/PracticeSpotIcon.ts：`life/skill-art/${skillId}/spriteFrame`

## 七、限制

- 只掃 TS 字串字面量與場景 `__uuid__`；組字串（`${…}`）的路徑解析不到，列在第六節。
- 「一起出現」以「同一頁的 TS 檔或場景引用到」判定，不是實際執行順序；同頁不等於同一畫面狀態。
- 頭像／立繪／大背景以檔名規則與 >1024 尺寸排除，檔名沒有特徵的立繪可能漏判。
- Graphics／Mask／Label 與 Sprite 的交錯只看檔內行序，節點 sibling 順序與執行期插入無法判斷。
- 記憶體為估算（RGBA8 與 ASTC 6x6 位元率），未實機量測；drawCalls 需 v65 驗完後用瀏覽器量測，不在本階段。
- 只量檔頭寬高；jpg 用 SOF 解析，webp 讀不到尺寸，列為排除。
