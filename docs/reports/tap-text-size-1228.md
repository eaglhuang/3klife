# 手機上的字與按鈕大小（1228-a 頭 c74d116841）

門檻：字 12 CSS px、可點區 44 CSS px；直 390×844、橫 844×390（兩者 1 設計單位＝0.361 CSS px）。
量法：不是實機量測。(甲) 版面函式頁：跑測試時用同一份資料在兩個尺寸重排後計算（安全區當 0）；(乙) 手刻面板：讀原始碼裡寫死的字級；(丙) 資料檔畫面：讀版面與外觀 JSON。
沒涵蓋：測試沒呼叫到的版面函式、程式執行時才算的字級（只能實機看）。學府、戰場只列不改。

## 本次補丁（10 頁）

城卡、城池名單（橫拿改用手機尺寸排）、圖鑑卡片小字（橫）、出售、掛單看板、玩家上架、雜貨鋪、偶遇、街頭事件、店面小玩法（寫死字級提到 34 設計單位≈12.3px；框太小時引擎仍會縮字，請實拍）。

## 甲、版面函式頁（修改前）

| 檔案 | 版面 | 方向 | 種類 | 處數 | 最小 px | 節點（最小幾個） | 建議 |
|---|---|---|---|---|---|---|---|
| coreux/AcademyReplaceLayout.ts | academyReplaceScreen | 直 | 字 | 7 | 5.8 | 點一張手牌換掉它，或放棄新牌 5.8、換掉哪一張 5.8、新牌：名NEW　1★ 辯力  6.1、AcademyReplace 6.1 | 只列（學府／戰場組） |
| coreux/AcademyReplaceLayout.ts | academyReplaceScreen | 橫 | 字 | 7 | 5.8 | 點一張手牌換掉它，或放棄新牌 5.8、換掉哪一張 5.8、新牌：名NEW　1★ 辯力  6.1、AcademyReplace 6.1 | 只列（學府／戰場組） |
| coreux/CityCardLayout.ts | cityCardScreen | 橫 | 字 | 10 | 6.2 | 紀錄 6.2、第 2 年 春季：被曹操攻下 7.2、第 1 年 春季：這一年發生 7.2、持有 7.6 | 本次已修 |
| coreux/AcademyMobileLayout.ts | academyMobileScreen | 橫 | 字 | 59 | 6.7 | 121→140 6.7、失敗率12% 6.7、開始 6.7、先清談 6.7 | 只列（學府／戰場組） |
| coreux/AcademyEnrollMobileLayout.ts | academyEnrollMobileScreen | 橫 | 字 | 58 | 7.2 | 教官（點頭像更換） 7.2、教官（点头像更换） 7.2、教官（タップで交代） 7.2、Instructors (t 7.2 | 只列（學府／戰場組） |
| coreux/CityListLayout.ts | cityListScreen | 橫 | 字 | 3 | 7.2 | 這州還沒有城池 7.2、— 9.6、BtnCityList_c# 11.5 | 本次已修 |
| coreux/AcademyMobilePanels.ts | academyMobilePanelScreen | 橫 | 字 | 32 | 7.6 | MobileBack 標籤 7.6、說明內文 7.6、MobileShopTab# 8.1、春 8.1 | 只列（學府／戰場組） |
| coreux/AcademyEventPageLayout.ts | academyEventPageScreen | 橫 | 字 | 6 | 7.6 | 季事件 7.6、請選一個選項 7.6、EventOptA 標籤 9.6、EventOptB 標籤 9.6 | 只列（學府／戰場組） |
| coreux/AcademyFestivalLayout.ts | academyFestivalScreen | 橫 | 字 | 84 | 7.6 | 張飛 7.6、劉備 7.6、諸葛亮 7.6、典韋 7.6 | 只列（學府／戰場組） |
| coreux/AcademyFormationMobileLayout.ts | academyFormationMobileScreen | 橫 | 字 | 3 | 7.6 | 甲 7.6、空位 7.6、未借用 7.6 | 只列（學府／戰場組） |
| coreux/AcademyGradMobileLayout.ts | academyGradMobileScreen | 橫 | 字 | 32 | 7.6 | 學府・結業（第 36 回合） 7.6、GradBack 標籤 7.6、大喬 7.6、結業評級分 596（B） 7.6 | 只列（學府／戰場組） |
| coreux/AcademyGradSeqLayout.ts | academyGradSeqScreen | 橫 | 字 | 30 | 7.6 | GradSeqSkip 標籤 7.6、大喬 7.6、評級 C ・ 五維合計 84 7.6、武力 7.6 | 只列（學府／戰場組） |
| coreux/AcademyRivalLayout.ts | academyRivalScreen | 橫 | 字 | 10 | 7.6 | 荀小書 7.6、你比荀小書多了 30 分 8.1、荀小書比你多 30 分 8.1、你和荀小書只差 1 分 8.1 | 只列（學府／戰場組） |
| coreux/AcademySupportMobileLayout.ts | academySupportMobileScreen | 橫 | 字 | 15 | 8.1 | 師門 6 席；同一堂最多 5 8.1、SSR・槍法 · 教：智課 8.1、專長：奇策　能教：智課 8.1、SupportBack 標籤 8.6 | 只列（學府／戰場組） |
| coreux/AcademyShopMobileLayout.ts | academyShopMobileScreen | 橫 | 字 | 15 | 8.1 | MobileBack 標籤 8.1、MobileShopTab# 8.1、本季折扣 20%（學堂 2  8.1、MobileShopPrev 8.1 | 只列（學府／戰場組） |
| coreux/UxDraw.ts | uxPortraitColumn | 橫 | 字 | 64 | 8.7 | 張飛 8.7、劉備 8.7、諸葛亮 8.7、典韋 8.7 | 學府直式欄橫拿縮小：改橫式版面或放大欄寬（只列） |
| coreux/AcademySessionLayout.ts | academySessionScreen | 橫 | 字 | 7 | 9.1 | SessionEntry#  9.1、已完成 9.6、本週 9.6、未到 9.6 | 只列（學府／戰場組） |
| coreux/AcademyGradLayout.ts | academySupportScreen | 橫 | 字 | 8 | 9.6 | SSR・槍法 · 教：智課 9.6、第 1 席 9.6、專長：奇策　能教：智課 9.6、已選 9.6 | 只列（學府／戰場組） |
| coreux/BattleResultLayout.ts | battleResultScreen | 橫 | 字 | 1 | 9.6 | 拿三星還差：戰損不超過四成且 9.6 | 只列（學府／戰場組） |
| coreux/AcademySessionLayout.ts | academySessionScreen | 直 | 字 | 2 | 10.0 | SessionEntry#  10.0、SessionEntry#  10.0 | 只列（學府／戰場組） |
| coreux/AlbumLayout.ts | albumScreen | 橫 | 字 | 12 | 11.5 | 夜讀 11.5、草廬 11.5、單福 11.5、曲有誤 11.5 | 本次已修 |
| coreux/AcademyReplaceLayout.ts | academyReplaceScreen | 直 | 鈕 | 3 | 17.3 | AcademyReplace 17.3、AcademyReplace 17.3、AcademyReplace 17.3 | 只列（學府／戰場組） |
| coreux/AcademyReplaceLayout.ts | academyReplaceScreen | 橫 | 鈕 | 3 | 17.3 | AcademyReplace 17.3、AcademyReplace 17.3、AcademyReplace 17.3 | 只列（學府／戰場組） |
| coreux/AcademyGradLayout.ts | academySupportScreen | 橫 | 鈕 | 3 | 21.0 | SupportCandPre 21.0、SupportCandNex 21.0、SupportConfirm 27.7 | 只列（學府／戰場組） |
| coreux/CityListLayout.ts | cityListScreen | 橫 | 鈕 | 6 | 21.0 | BtnCityListPre 21.0、BtnCityListNex 21.0、BtnCityList_c# 22.9、BtnCityList_x 22.9 | 本次已修 |
| coreux/AcademySessionLayout.ts | academySessionScreen | 橫 | 鈕 | 8 | 26.8 | SessionHelp 26.8、SessionEntry# 33.5、SessionShopTab 33.5、SessionShopBuy 34.4 | 只列（學府／戰場組） |
| coreux/AcademyMobilePanels.ts | academyMobilePanelScreen | 橫 | 鈕 | 9 | 28.7 | MobileBack 28.7、MobileShopTab# 28.7、MobileShopPrev 28.7、MobileShopNext 28.7 | 只列（學府／戰場組） |
| coreux/AcademyGradSeqLayout.ts | academyGradSeqScreen | 橫 | 鈕 | 2 | 28.7 | GradSeqSkip 28.7、GradSeqNext 30.6 | 只列（學府／戰場組） |
| coreux/AcademySupportMobileLayout.ts | academySupportMobileScreen | 橫 | 鈕 | 4 | 28.7 | SupportBack 28.7、SupportCandPre 28.7、SupportCandNex 28.7、SupportConfirm 30.6 | 只列（學府／戰場組） |
| coreux/AcademyShopMobileLayout.ts | academyShopMobileScreen | 橫 | 鈕 | 6 | 28.7 | MobileBack 28.7、MobileShopTab# 28.7、MobileShopPrev 28.7、MobileShopNext 28.7 | 只列（學府／戰場組） |
| coreux/AcademySessionLayout.ts | academySessionScreen | 直 | 鈕 | 7 | 30.0 | SessionHelp 30.0、SessionShopTab 34.0、SessionShopPre 36.0、SessionShopNex 36.0 | 只列（學府／戰場組） |
| coreux/AcademyMobileLayout.ts | academyMobileScreen | 橫 | 鈕 | 10 | 32.5 | MobileHelp 32.5、MobileBack 32.5、MobileMenu 32.5、MobileShop 32.5 | 只列（學府／戰場組） |
| coreux/AcademyEnrollMobileLayout.ts | academyEnrollMobileScreen | 橫 | 鈕 | 11 | 32.5 | EnrollBack 32.5、EnrollPrev 32.5、EnrollNext 32.5、EnrollMentor# 32.5 | 只列（學府／戰場組） |
| coreux/UxDraw.ts | uxPortraitColumn | 橫 | 鈕 | 4 | 32.5 | GradSeqSkip 32.5、GradSeqNext 34.7、FestivalNext 37.9、FestivalSkip 39.0 | 學府直式欄橫拿縮小：改橫式版面或放大欄寬（只列） |
| coreux/AcademyFormationMobileLayout.ts | academyFormationMobileScreen | 橫 | 鈕 | 4 | 32.5 | FormationBack 32.5、FormationConfi 32.5、Formation_supp 41.2、Formation_supp 41.2 | 只列（學府／戰場組） |
| coreux/AcademyGradMobileLayout.ts | academyGradMobileScreen | 橫 | 鈕 | 9 | 32.5 | GradBack 32.5、GradRecap 32.5、GradShop 32.5、GradDetail 32.5 | 只列（學府／戰場組） |
| coreux/AcademyFestivalLayout.ts | academyFestivalScreen | 橫 | 鈕 | 2 | 33.5 | FestivalNext 33.5、FestivalSkip 34.4 | 只列（學府／戰場組） |
| coreux/AcademyEventPageLayout.ts | academyEventPageScreen | 橫 | 鈕 | 3 | 34.4 | EventConfirm 34.4、EventOptA 42.1、EventOptB 42.1 | 只列（學府／戰場組） |
| coreux/AcademyRivalLayout.ts | academyRivalScreen | 橫 | 鈕 | 1 | 34.4 | RivalNext 34.4 | 只列（學府／戰場組） |
| coreux/AcademyGradWideLayout.ts | academyGradWideScreen | 橫 | 鈕 | 1 | 37.4 | GradMore 37.4 | 只列（學府／戰場組） |
| coreux/AcademyGradLayout.ts | academyGradScreen | 橫 | 鈕 | 1 | 37.4 | GradMore 37.4 | 只列（學府／戰場組） |

## 乙、手刻面板寫死的字級（本次未改的；px＝設計字級×0.361；執行時另行覆寫者可能是假陽性）

| 檔案 | 行:字級（px） | 建議 |
|---|---|---|
| ui/life/cocos/BuildingSignsPanel.ts | 71:13（4.7）、67:26（9.4） | 提到 ≥34 |
| ui/life/cocos/StreetNeedPanelView.ts | 45:14（5.1）、46:14（5.1）、47:14（5.1）、42:24（8.7） | 提到 ≥34 |
| ui/life/cocos/LifeSlotSkipView.ts | 102:14（5.1） | 提到 ≥34 |
| ui/scenes/LoadingScene.ts | 178:14（5.1） | 提到 ≥34 |
| ui/components/character-ds3/CharacterDs3StatsChild.ts | 448:14（5.1） | 提到 ≥34 |
| ui/components/TigerTallyComposite.ts | 505:14（5.1）、650:15（5.4）、1019:16（5.8）、578:18（6.5）、601:18（6.5）、397:22（7.9） | 提到 ≥34 |
| ui/components/BattleHUDComposite.ts | 560:14（5.1）、927:20（7.2） | 只列（戰場／學府） |
| ui/components/LobbyMissionDetailDialogComposite.ts | 730:14（5.1）、872:18（6.5）、596:26（9.4） | 提到 ≥34 |
| ui/life/cocos/StreetPairMenuView.ts | 39:16（5.8）、41:28（10.1） | 提到 ≥34 |
| ui/components/TreasuryStatusWidget.ts | 87:16（5.8）、78:20（7.2） | 提到 ≥34 |
| ui/components/character-ds3/CharacterDs3OverviewChild.ts | 195:16（5.8） | 提到 ≥34 |
| ui/components/GeneralListComposite.ts | 1269:17（6.1）、1295:17（6.1）、1319:17（6.1）、809:18（6.5） | 提到 ≥34 |
| battle/views/UnitRenderer.ts | 3374:17（6.1） | 提到 ≥34 |
| ui/components/SavePausedHint.ts | 35:18（6.5） | 提到 ≥34 |
| ui/components/BattleResourceBar.ts | 181:18（6.5）、185:20（7.2）、187:20（7.2）、207:20（7.2）、193:22（7.9）、186:32（11.6） | 只列（戰場／學府） |
| ui/platform/cocos/CocosCompositeRenderer.ts | 519:18（6.5） | 提到 ≥34 |
| ui/life/cocos/LifeFirstGuideView.ts | 53:20（7.2）、49:24（8.7） | 提到 ≥34 |
| ui/components/lineage/LineageFamilyArtView.ts | 62:20（7.2） | 提到 ≥34 |
| ui/components/character-ds3/GearPickPanelView.ts | 105:20（7.2） | 提到 ≥34 |
| ui/life/cocos/LifeVenueRosterRailView.ts | 110:20（7.2）、108:28（10.1）、124:30（10.8） | 提到 ≥34 |
| ui/components/HallMissionReportStack.ts | 144:20（7.2）、155:20（7.2）、154:22（7.9）、156:22（7.9）、180:22（7.9）、161:24（8.7）…共 7 處 | 提到 ≥34 |
| ui/life/cocos/LifePanelView.ts | 170:20（7.2）、171:20（7.2）、112:22（7.9）、113:22（7.9）、132:22（7.9）、99:24（8.7）…共 11 處 | 提到 ≥34 |
| tools/SceneAutoBuilder.ts | 233:20（7.2） | 提到 ≥34 |
| battle/views/BattleSceneSetup.ts | 283:20（7.2） | 只列（戰場／學府） |
| ui/components/DeployPanel.ts | 998:20（7.2）、1029:20（7.2）、562:24（8.7）、916:24（8.7） | 提到 ≥34 |
| ui/life/cocos/LifeProtoScene.ts | 1439:20（7.2）、1423:22（7.9）、1404:24（8.7）、4252:24（8.7）、1390:26（9.4）、2141:26（9.4）…共 14 處 | 提到 ≥34 |
| ui/core/GachaScreenExtras.ts | 43:22（7.9） | 提到 ≥34 |
| ui/life/cocos/LifeFirstVisitHintView.ts | 46:22（7.9）、40:26（9.4） | 提到 ≥34 |
| ui/world/WorldMapAnimLayer.ts | 50:22（7.9） | 提到 ≥34 |
| ui/life/cocos/LifeProtoEntry.ts | 92:22（7.9） | 提到 ≥34 |
| ui/core/PlayerOriginPanel.ts | 112:22（7.9）、127:22（7.9） | 提到 ≥34 |
| battle/views/PortraitBattlePan.ts | 154:22（7.9） | 只列（戰場／學府） |
| ui/fun/FunStageView.ts | 185:22（7.9）、184:24（8.7）、158:26（9.4）、183:26（9.4）、181:30（10.8）、195:30（10.8）…共 7 處 | 提到 ≥34 |
| ui/life/cocos/LifeCityMapPanel.ts | 619:22（7.9） | 提到 ≥34 |
| ui/scenes/LobbyScene.ts | 10414:22（7.9）、10470:22（7.9）、11661:22（7.9）、11912:30（10.8） | 提到 ≥34 |
| battle/views/ComboDeployHintView.ts | 73:24（8.7） | 提到 ≥34 |
| ui/world/anim/WorldDisasterPlayback.ts | 117:24（8.7） | 提到 ≥34 |
| ui/life/cocos/LifeSkillPlayView.ts | 120:24（8.7）、175:24（8.7）、179:24（8.7）、140:26（9.4） | 提到 ≥34 |
| ui/life/cocos/LifeSkillPracticePanel.ts | 371:24（8.7）、337:28（10.1）、397:28（10.1）、467:28（10.1） | 提到 ≥34 |
| ui/core/LobbyHallScreenBinder.ts | 396:24（8.7）、994:24（8.7） | 提到 ≥34 |
| ui/life/cocos/StreetQHeadProto.ts | 422:24（8.7）、1105:26（9.4）、408:30（10.8） | 提到 ≥34 |
| ui/components/DeployComposite.ts | 566:24（8.7） | 提到 ≥34 |
| ui/life/cocos/StreetFirstVisitHud.ts | 44:26（9.4）、46:30（10.8） | 提到 ≥34 |
| ui/life/cocos/LifeStreetTopBar.ts | 45:26（9.4） | 提到 ≥34 |
| battle/views/DuelSkipButton.ts | 53:26（9.4） | 只列（戰場／學府） |
| shared/presentation/duel/cocos/DuelStageView.ts | 275:26（9.4） | 只列（戰場／學府） |
| ui/life/cocos/LifeHowToCard.ts | 92:28（10.1）、103:30（10.8） | 提到 ≥34 |
| ui/scenes/LoginScene.ts | 97:28（10.1） | 提到 ≥34 |
| ui/core/LobbyPortraitMissionList.ts | 107:28（10.1）、116:28（10.1）、91:32（11.6）、95:32（11.6） | 提到 ≥34 |
| ui/components/ToastMessage.ts | 137:28（10.1） | 提到 ≥34 |
| ui/core/LobbyPortraitHud.ts | 164:28（10.1） | 提到 ≥34 |
| ui/life/cocos/LifeCookingShopPanel.ts | 225:28（10.1） | 提到 ≥34 |
| battle/views/UnitStatusIconBar.ts | 359:28（10.1） | 提到 ≥34 |
| ui/core/RotateToLandscapeOverlay.ts | 60:30（10.8） | 提到 ≥34 |
| ui/core/LobbyPortraitMenu.ts | 171:30（10.8）、164:32（11.6） | 提到 ≥34 |
| ui/components/ResultPopupComposite.ts | 685:30（10.8） | 提到 ≥34 |
| ui/components/HallStageCrowd.ts | 697:30（10.8） | 提到 ≥34 |
| battle/views/BattleScene.ts | 807:32（11.6） | 只列（戰場／學府） |
| ui/components/ActionCommandComposite.ts | 817:32（11.6） | 提到 ≥34 |

## 丙、資料檔畫面（以橫式 844×390 計；直拿整頁縮放者更小）

字級 <33、按鈕短邊 <122 設計單位的數量。建議：字提到 ≥34、按鈕 ≥122（或加大點擊區）。本次未改。

| 畫面 | 小字數 | 最小字 px（節點） | 小鈕數 | 最小鈕 px（節點） |
|---|---|---|---|---|
| academy-session-screen | 173 | 10.8（AcBias_cha） | 2 | 13.7（AcGuideOk） |
| nurture-flow-screen | 80 | 6.5（DeckHint） | 38 | 17.3（BtnAbandon） |
| bonding-setup-screen | 99 | 5.8（FatherTree0） | 18 | 13.0（BtnCycleProbeStat） |
| general-detail-screen | 78 | 3.2（BadgeLabel） | 12 | 20.2（BtnCompare） |
| battle-hud-screen | 65 | 3.6（BattleHudScreen_div_132） | 2 | 24.5（BattleHudScreen_button_1） |
| general-version-gallery-screen | 48 | 6.5（DiffPortrait） | 9 | 17.3（BtnCloseGallery） |
| gacha-pull-result | 54 | 5.1（GachaPullResult_card_0_stars） | 0 | — |
| mercenary-panel-screen | 35 | 7.2（MercAffection） | 11 | 17.3（BtnClose） |
| lobby-mission-detail-dialog-screen | 40 | 4.7（IntelPercentUnit） | 6 | 11.6（BtnClose） |
| sandtable-territory-screen | 32 | 7.2（HintLabel） | 14 | 20.2（BtnClose） |
| lobby-hall-screen | 43 | 5.4（LobbyHallScreen_div_10） | 0 | — |
| oath-hall-screen | 32 | 7.2（OathWineStock） | 11 | 17.3（BtnClose） |
| relation-graph-screen | 26 | 6.5（RelationNodeName0） | 17 | 17.3（BtnClose） |
| prison-cell-screen | 32 | 7.9（ClosePrisonLabel） | 9 | 14.4（BtnPrisonVisit0） |
| academy-enroll-screen | 25 | 6.5（AcEnrollHint） | 16 | 17.3（BtnAcEnrollBack） |
| journal-hub-screen | 28 | 7.9（DispatchEmptyLabel） | 12 | 17.3（DispatchRow0） |
| elite-troop-codex-screen | 37 | 5.1（CardMeta） | 3 | 23.1（BtnClose） |
| domestic-screen | 26 | 10.1（AutoDesc） | 10 | 36.1（BtnRaiseNo） |
| tiger-tally-screen | 36 | 7.6（CostBadge1） | 0 | — |
| academy-support-formation-screen | 35 | 8.7（SupportPickBorrowReason0） | 0 | — |
| rival-diplomacy-screen | 19 | 7.2（GoldLabel） | 15 | 17.3（BtnClose） |
| lobby-city-hub-screen | 27 | 6.5（CityRivals） | 6 | 14.4（BtnCitySwitch） |
| result-popup-victory-screen | 32 | 9.4（ExpLv0） | 0 | — |
| shop-main-screen | 20 | 5.8（BtnCloseLabel） | 11 | 18.8（BtnClose） |
| sortie-setup-screen | 27 | 7.2（DeputyEffect） | 1 | 0.4（BtnRecommend） |
| duplicate-pull-popup-screen | 24 | 6.5（DupInfusionDeltaK） | 4 | 23.1（BtnDupBatchDefault） |
| sage-oracle-screen | 20 | 6.5（CostLabel） | 7 | 17.3（BtnCloseOracle） |
| bloodline-mirror-awakening-screen | 26 | 5.1（StoryBody） | 1 | 17.3（PrimaryActionButton） |
| bloodline-mirror-unowned-screen | 26 | 5.1（StoryBody） | 1 | 17.3（PrimaryActionButton） |
| bloodline-mirror-ascension-screen | 26 | 5.1（StoryBody） | 1 | 17.3（PrimaryActionButton） |
| bloodline-mirror-loading-screen | 26 | 5.1（StoryBody） | 1 | 17.3（PrimaryActionButton） |
| wish-altar-screen | 16 | 7.9（WaResultLabel） | 10 | 17.3（WaSlot0） |
| lobby-leaderboard-screen | 21 | 7.2（EmptyHintLabel） | 4 | 20.2（BtnClose） |
| mentor-borrow-screen | 16 | 7.2（BorrowRow0ButtonLabel） | 9 | 14.4（MentorBorrowRecordButton） |
| general-list-screen | 24 | 7.2（Age） | 0 | — |
| general-detail-unified-screen | 16 | 4.0（BackLabel） | 8 | 31.8（TopCloseBtn） |
| red-face-showcase-screen | 20 | 7.2（EmptyLabel） | 3 | 20.2（BtnClose） |
| job-change-screen | 16 | 6.5（GeneralInfo） | 7 | 17.3（BtnCloseJob） |
| gacha-ds3 | 22 | 3.6（GachaDs3_div_25） | 0 | — |
| kaimeng-screen | 13 | 6.5（KaimengNote） | 9 | 17.3（KaimengPolicyOdd） |
| character-ds3-main | 18 | 3.2（CharacterDs3Main_span_4） | 3 | 31.8（CharacterDs3Main_button_3） |
| destiny-opening-screen | 18 | 7.2（DestinyMessage） | 3 | 20.2（BtnDestinyConfirm） |
| mentor-card-detail-screen | 17 | 7.2（RowLabel0） | 4 | 17.3（BtnCloseMentorCard） |
| initial-showcase-screen | 20 | 7.2（ShowcaseTitle0） | 1 | 23.1（BtnShowcaseNext） |
| clan-shrine-screen | 14 | 7.2（ClanShrineBenefitsLabel） | 6 | 14.4（ClanShrineChildNextButton） |
| tournament-screen | 15 | 7.9（TrnResultLabel） | 4 | 23.1（BtnClaim） |
| shop-choose-screen | 11 | 10.1（ShopTilePrice0） | 8 | 20.2（BtnShopTab0） |
| academy-graduation-result-screen | 13 | 7.2（AcademyGraduationCareerMarkLabel） | 5 | 14.4（AcademyGraduationBuyButton0） |
| spirit-codex-screen | 11 | 7.9（CloseSpiritCodexLabel） | 7 | 15.9（BtnSpiritDetail0） |
| scout-panel-screen | 18 | 8.7（ScoutAutofillNote） | 0 | — |
| season-pass-screen | 11 | 7.2（SeasonPassClaimLabel） | 6 | 15.9（SeasonPassClaim） |
| daughter-route-screen | 11 | 7.9（BtnCloseDrLabel） | 6 | 14.4（BtnNextDr） |
| academy-event-screen | 16 | 10.8（AcademyEventAgeChipLabel） | 0 | — |
| general-journal-screen | 13 | 7.9（JournalLine0） | 3 | 23.1（BtnClose） |
| rank-unlock-popup-screen | 14 | 7.9（RankUnlockMentorHint） | 2 | 21.7（BtnRankUnlockMentor） |
| battle-review-screen | 13 | 7.9（ReviewChainLabel） | 3 | 23.1（BtnClose） |
| season-chronicle-screen | 11 | 6.5（SeasonChronicleEncounterNote） | 5 | 17.3（SeasonChronicleClose） |
| title-screen | 15 | 5.1（TitleScreen_div_26） | 0 | — |
| battle-settings-screen | 8 | 7.9（Label） | 7 | 18.8（BtnAutoPause） |
| lobby-ranking-board-screen | 12 | 7.9（LrbEmpty） | 3 | 23.1（BtnClose） |
| destiny-shop-screen | 11 | 6.5（DshopRule） | 4 | 14.4（BtnNextDestiny） |
| bonding-proposal-screen | 10 | 8.7（BpBreakdown） | 5 | 23.1（BtnAge12） |
| general-quickview-screen | 13 | 4.7（GQBuff） | 1 | 10.1（GQCloseBtn） |
| general-portrait-screen | 13 | 7.2（StatsTitle） | 1 | 21.7（BtnClose） |
| academy-midterm-screen | 13 | 10.8（MidtermHint） | 0 | — |
| jealousy-popup-screen | 9 | 8.7（BtnJealousyCloseLabel） | 4 | 23.1（BtnJealousyClose） |
| honor-wall-panel-screen | 12 | 7.2（EmptyNotice） | 1 | 17.3（BtnCloseHonorWall） |
| lineage-milestone-screen | 8 | 6.5（LineageMilestoneNote） | 5 | 18.8（LineageGraspBamboo） |
| nurture-graduation-screen | 10 | 7.2（CloseGraduationLabel） | 3 | 15.9（CloseGraduationButton） |
| lobby-deck-select-screen | 7 | 7.2（BtnDeckCloseLabel） | 5 | 10.1（BtnDeckClose） |
| lobby-lead-select-screen | 6 | 7.2（LeadGeneralLabel0） | 5 | 13.7（LeadGeneralButton0） |
| youth-pick-screen | 6 | 7.9（YouthSubtitle） | 5 | 34.7（BtnYouthPick0） |
| battle-operation-guide-screen | 6 | 7.9（BattleGuideText） | 5 | 14.4（guideMinimize） |
| general-bloodline-vignette-screen | 10 | 6.5（VignetteProgressLabel） | 1 | 15.9（CloseVignetteButton） |
| extreme-task-screen | 8 | 8.7（BtnChallengeLabel） | 2 | 23.1（BtnChallenge） |
| spirit-tally-detail-screen | 5 | 5.8（TallyTitle） | 5 | 26.0（BtnCloseSpiritCardDetail） |
| prisoner-disposal-screen | 9 | 10.1（DispPager） | 0 | — |
| rank-progress-screen | 8 | 7.2（CloseRankProgressLabel） | 1 | 15.9（CloseRankProgressButton） |
| battle-log-screen | 2 | 8.7（LogLabel） | 7 | 26.0（BtnAuto） |
| retire-review-screen | 8 | 7.9（CloseRetireLabel） | 1 | 21.7（BtnCloseRetire） |
| year-end-ceremony-screen | 6 | 7.2（YcHint） | 2 | 18.8（BtnYcClose） |
| result-popup-screen | 4 | 10.8（NextStepLabel） | 4 | 18.8（BtnToggleDetail） |
| action-command-screen | 5 | 7.9（SpPctLabel） | 3 | 26.0（DuelBtn） |
| quick-sortie-screen | 7 | 6.5（QuickSortieDetail） | 0 | — |
| duel-challenge-screen | 5 | 5.1（HintLabel） | 2 | 18.8（BtnAccept） |
| opening-offer-screen | 5 | 7.2（OpeningOfferBuyLabel） | 2 | 17.3（OpeningOfferBuy） |
| factor-inherit-feedback-screen | 5 | 6.5（FactorFeedbackNote） | 1 | 18.8（FactorFeedbackClose） |
| lobby-season-hud-screen | 5 | 6.5（CountdownIconLabel） | 1 | 14.4（AdvanceSeasonButton） |
| onboarding-tutorial-screen | 5 | 6.5（TutorialStep） | 1 | 23.1（BtnNextTutorial） |
| lobby-officer-page-screen | 4 | 7.2（CloseOfficerPageLabel） | 2 | 15.9（CloseOfficerPageButton） |
| ultimate-codex-screen | 5 | 7.9（CloseSpiritCodexLabel） | 1 | 17.3（BtnCloseUltimateCodex） |
| lobby-officer-hud-screen | 4 | 6.5（OfficerExpLabel） | 1 | 11.6（OpenOfficerPageButton） |
| academy-factordraw-screen | 5 | 10.8（FactorCardInherit0） | 0 | — |
| unit-info-panel-screen | 3 | 7.2（BodyText） | 1 | 15.9（BtnClose） |
| year1-goals-screen | 3 | 7.9（BtnY1NextLabel） | 1 | 14.4（BtnY1Next） |
| academy-tactic-replace-screen | 4 | 10.8（TacticReplaceCurrentLabel） | 0 | — |
| child-growth-popup-screen | 2 | 10.8（CgHint） | 1 | 39.0（BtnGrowthClose） |
| strategist-hud-screen | 3 | 7.9（SummaryText） | 0 | — |
| opening-intro-screen | 2 | 7.9（BtnIntroNextLabel） | 1 | 23.1（BtnIntroNext） |
| academy-lineageentry-screen | 3 | 10.8（LineageFactorLine0） | 0 | — |
| deploy-panel-screen | 2 | 4.7（HintLabel） | 0 | — |
| academy-ceremony-screen | 1 | 10.8（CeremonyStepInfo） | 0 | — |
| academy-talentawaken-screen | 1 | 10.8（AwakenTimes） | 0 | — |
| toast-message-screen | 1 | 8.7（Message） | 0 | — |
| academy-interrupt-screen | 0 | — | 1 | 43.3（AcademyInterruptConfirm） |
| academy-reportcard-screen | 1 | 10.8（ReportSeasons） | 0 | — |
| enemy-thinking-screen | 1 | 10.8（ThinkingText） | 0 | — |
| need-deploy-hint-screen | 1 | 6.5（NeedDeployText） | 0 | — |
